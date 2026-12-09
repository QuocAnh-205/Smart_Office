import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { check, ROLES } from '../utils/permissions';
import { useCloudBlob } from '../services/cloud';
import { clearBiometricAccount, getBiometricAccount, getBiometricStatus, saveBiometricAccount, scanBiometric } from '../services/biometric';

const AuthContext = createContext(null);

const USERS_KEY = '@so_users';
const SESSION_KEY = '@so_session';
const ONBOARD_KEY = '@so_onboarded';
export const DEFAULT_PASSWORD = '123456';
const OTP_TTL_MS = 5 * 60000;          // mã OTP quên mật khẩu hết hạn sau 5 phút
const RESET_TTL_MS = 10 * 60000;       // đã qua OTP: có 10 phút để đặt mật khẩu mới

// Tài khoản demo có sẵn, mỗi vai trò một tài khoản để thử phân quyền.
// card = UID thẻ RFID dùng để chấm công / mở cửa (trùng với firmware).
const DEFAULT_USERS = [
  { id: 'u1', name: 'Quản trị viên', email: 'admin@office.vn', phone: '0900000000', password: DEFAULT_PASSWORD, role: ROLES.ADMIN, department: 'Phòng IT', card: '3A:7F:22:91' },
  { id: 'u2', name: 'Nguyễn Quốc Anh', email: 'nhanvien@office.vn', phone: '0900000001', password: DEFAULT_PASSWORD, role: ROLES.STAFF, department: 'Kế toán', card: '9C:12:AB:04' },
  { id: 'u3', name: 'Lê Hoàng Cường', email: 'cuong.le@office.vn', phone: '0900000002', password: DEFAULT_PASSWORD, role: ROLES.STAFF, department: 'Kinh doanh', card: '51:EE:30:7D' },
  { id: 'u4', name: 'Phạm Minh Dũng', email: 'khach@office.vn', phone: '0900000003', password: DEFAULT_PASSWORD, role: ROLES.GUEST, department: 'Đối tác', card: '06:4B:C9:18' },
];

const sameEmail = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Gộp tài khoản đã lưu với tài khoản demo (bổ sung tài khoản/trường mới khi nâng cấp app) */
function mergeUsers(saved) {
  const list = saved.map((u) => {
    const def = DEFAULT_USERS.find((d) => d.id === u.id);
    return def ? { ...def, ...u, card: u.card ?? def.card } : u;
  });
  DEFAULT_USERS.forEach((d) => {
    if (!list.some((u) => u.id === d.id || sameEmail(u.email, d.email))) list.push(d);
  });
  return list;
}

export function AuthProvider({ children }) {
  const [users, setUsersState] = useState(DEFAULT_USERS);
  const usersRef = useRef(DEFAULT_USERS);
  const setUsers = useCallback((l) => { usersRef.current = l; setUsersState(l); }, []);
  const [user, setUserState] = useState(null);
  // Luôn giữ người dùng mới nhất: hàm gọi ngay sau login() vẫn thấy tài khoản vừa đăng nhập
  // (state React chỉ cập nhật ở lần render sau)
  const userRef = useRef(null);
  const setUser = useCallback((u) => { userRef.current = u; setUserState(u); }, []);
  const [onboarded, setOnboarded] = useState(false);
  const [ready, setReady] = useState(false);
  // false = không "Ghi nhớ đăng nhập": phiên chỉ giữ trong lần mở app này, không ghi xuống bộ nhớ
  const persistRef = useRef(true);
  // Tài khoản gắn với vân tay trên máy này ({ id, email, name, pw }) hoặc null
  const [bioAccount, setBioAccount] = useState(null);
  // Quên mật khẩu: mã OTP đang chờ và "vé" đặt lại mật khẩu sau khi nhập đúng OTP.
  // Chỉ giữ trong bộ nhớ, KHÔNG nhận qua tham số URL -> không thể mở thẳng /verify-otp?code=... hay /reset-password
  const [otp, setOtp] = useState(null);           // { email, code, exp }
  const [resetTicket, setResetTicket] = useState(null); // { email, exp }

  useEffect(() => {
    (async () => {
      try {
        setBioAccount(await getBiometricAccount());
        const [u, s, o] = await AsyncStorage.multiGet([USERS_KEY, SESSION_KEY, ONBOARD_KEY]);
        const list = u[1] ? mergeUsers(JSON.parse(u[1])) : DEFAULT_USERS;
        setUsers(list);
        if (s[1]) {
          // Lấy bản mới nhất trong danh sách (vai trò có thể đã bị Quản trị viên đổi)
          const sess = JSON.parse(s[1]);
          setUser(list.find((x) => x.id === sess.id) || null);
        }
        setOnboarded(o[1] === '1');
      } catch (e) {
        console.warn('Không đọc được dữ liệu đăng nhập', e);
      } finally {
        setReady(true);
      }
    })();
  }, [setUser, setUsers]);

  /** Cập nhật danh sách tài khoản trong bộ nhớ + phiên hiện tại (không ghi AsyncStorage) */
  const adoptUsers = useCallback((list) => {
    setUsers(list);
    const cur = userRef.current;
    if (!cur) return;
    const me = list.find((x) => x.id === cur.id);
    // Tài khoản của mình bị xóa trên máy khác -> đăng xuất
    if (!me) { setUser(null); AsyncStorage.removeItem(SESSION_KEY).catch(() => {}); return; }
    setUser(me);
  }, [setUser, setUsers]);

  const saveUsers = useCallback(async (list) => {
    adoptUsers(list);
    await AsyncStorage.setItem(USERS_KEY, JSON.stringify(list));
    const me = userRef.current;
    if (me && persistRef.current) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ id: me.id }));
  }, [adoptUsers]);

  // Đồng bộ tài khoản giữa các máy qua Firestore (thêm thành viên, đổi vai trò, gán thẻ RFID...)
  useCloudBlob('users', users, (list) => {
    const merged = mergeUsers(list);
    adoptUsers(merged);
    AsyncStorage.setItem(USERS_KEY, JSON.stringify(merged)).catch(() => {});
  }, ready);

  const saveSession = useCallback(async (u, persist = true) => {
    persistRef.current = persist;
    setUser(u);
    if (u && persist) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ id: u.id }));
    else await AsyncStorage.removeItem(SESSION_KEY);
  }, [setUser]);

  const finishOnboarding = useCallback(async () => {
    setOnboarded(true);
    await AsyncStorage.setItem(ONBOARD_KEY, '1');
  }, []);

  const login = useCallback(async (email, password, remember = true) => {
    const found = usersRef.current.find((u) => sameEmail(u.email, email));
    if (!found) throw new Error('Email chưa được đăng ký');
    if (found.password !== password) throw new Error('Mật khẩu không đúng');
    await saveSession(found, remember);
    return found;
  }, [saveSession]);

  const register = useCallback(async ({ name, email, phone, password, department }) => {
    if (usersRef.current.some((u) => sameEmail(u.email, email))) throw new Error('Email này đã được sử dụng');
    const newUser = {
      id: 'u' + Date.now(),
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      password,
      department: department?.trim() || 'Chưa cập nhật',
      role: ROLES.STAFF,
      card: null,
    };
    await saveUsers([...usersRef.current, newUser]);
    await saveSession(newUser);
    return newUser;
  }, [saveUsers, saveSession]);

  const logout = useCallback(() => saveSession(null), [saveSession]);

  const updateProfile = useCallback(async (patch) => {
    // Người dùng tự sửa hồ sơ: không được tự đổi vai trò / thẻ
    const { role: _r, card: _c, ...safe } = patch;
    const me = userRef.current;
    if (!me) throw new Error('Bạn cần đăng nhập trước');
    const updated = { ...me, ...safe };
    await saveUsers(usersRef.current.map((u) => (u.id === me.id ? updated : u)));
  }, [saveUsers]);

  const changePassword = useCallback(async (oldPass, newPass) => {
    const me = userRef.current;
    if (!me) throw new Error('Bạn cần đăng nhập trước');
    if (me.password !== oldPass) throw new Error('Mật khẩu hiện tại không đúng');
    await updateProfile({ password: newPass });
    // Chính chủ đổi mật khẩu (đã chứng minh biết mật khẩu cũ) thì giữ vân tay, cập nhật dấu mật khẩu
    const acc = await getBiometricAccount();
    if (acc?.id === me.id) {
      const next = { ...me, password: newPass };
      await saveBiometricAccount(next);
      setBioAccount(await getBiometricAccount());
    }
  }, [updateProfile]);

  // ---- Đăng nhập bằng vân tay ----
  const disableBiometric = useCallback(async () => {
    await clearBiometricAccount();
    setBioAccount(null);
  }, []);

  /** Bật vân tay cho tài khoản đang đăng nhập: phải quét đúng vân tay đã đăng ký trên máy */
  const enableBiometric = useCallback(async (account) => {
    const me = account || userRef.current;
    if (!me) throw new Error('Bạn cần đăng nhập trước');
    const st = await getBiometricStatus();
    if (!st.available) throw new Error(st.reason);
    const r = await scanBiometric(`Quét ${st.label.toLowerCase()} để bật đăng nhập nhanh`);
    if (!r.ok) {
      if (r.error) throw new Error(r.error);
      return false; // người dùng hủy
    }
    // Lấy bản mới nhất (có mật khẩu hiện tại) để làm dấu mật khẩu
    await saveBiometricAccount(usersRef.current.find((u) => u.id === me.id) || me);
    setBioAccount(await getBiometricAccount());
    return true;
  }, []);

  /**
   * Đăng nhập bằng vân tay. Trả về user, hoặc null nếu người dùng hủy hộp thoại.
   * Từ chối nếu tài khoản đã bị xóa hoặc mật khẩu đã bị đổi/đặt lại kể từ lúc bật vân tay.
   */
  const loginWithBiometric = useCallback(async (remember = true) => {
    const st = await getBiometricStatus();
    if (!st.available) throw new Error(st.reason);
    const acc = await getBiometricAccount();
    if (!acc) throw new Error(`Chưa bật đăng nhập bằng ${st.label.toLowerCase()} trên máy này. Hãy đăng nhập bằng mật khẩu, rồi bật trong Cài đặt → Bảo mật.`);
    const r = await scanBiometric(`Đăng nhập ${acc.email}`);
    if (!r.ok) {
      if (r.error) throw new Error(r.error);
      return null;
    }
    const found = usersRef.current.find((u) => u.id === acc.id);
    if (!found || found.password !== acc.pw) {
      await disableBiometric();
      throw new Error(found
        ? 'Mật khẩu tài khoản đã thay đổi nên vân tay hết hiệu lực. Hãy đăng nhập bằng mật khẩu mới rồi bật lại.'
        : 'Tài khoản gắn với vân tay không còn tồn tại.');
    }
    await saveSession(found, remember);
    return found;
  }, [disableBiometric, saveSession]);

  const emailExists = useCallback((email) => usersRef.current.some((u) => sameEmail(u.email, email)), []);

  // ---- Quên mật khẩu: email -> OTP -> mật khẩu mới ----
  /** Bước 1: tạo mã OTP 6 số cho email (bản demo hiển thị mã trên màn hình thay cho gửi email) */
  const requestOtp = useCallback((email) => {
    if (!usersRef.current.some((u) => sameEmail(u.email, email))) throw new Error('Không tìm thấy tài khoản với email này');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setOtp({ email: email.trim(), code, exp: Date.now() + OTP_TTL_MS });
    setResetTicket(null);
    return code;
  }, []);

  /** Bước 2: kiểm tra OTP. Đúng thì cấp "vé" đặt lại mật khẩu cho đúng email đó */
  const verifyOtp = useCallback((code) => {
    if (!otp) throw new Error('Phiên xác thực không tồn tại, hãy yêu cầu mã mới');
    if (Date.now() > otp.exp) throw new Error('Mã xác thực đã hết hạn, hãy gửi lại mã');
    if (code !== otp.code) throw new Error('Mã xác thực không đúng');
    setResetTicket({ email: otp.email, exp: Date.now() + RESET_TTL_MS });
    setOtp(null);
    return otp.email;
  }, [otp]);

  /** Bước 3: chỉ đổi được khi có vé hợp lệ (đã qua OTP), dùng xong vé hết hiệu lực */
  const resetPassword = useCallback(async (newPass) => {
    if (!resetTicket || Date.now() > resetTicket.exp) throw new Error('Phiên đặt lại mật khẩu đã hết hạn, hãy làm lại từ bước nhập email');
    const { email } = resetTicket;
    await saveUsers(usersRef.current.map((u) => (sameEmail(u.email, email) ? { ...u, password: newPass } : u)));
    setResetTicket(null);
  }, [resetTicket, saveUsers]);

  // ---- Quản lý thành viên (chỉ Quản trị viên) ----
  const requireAdmin = () => {
    const r = check(userRef.current, 'member.manage');
    if (!r.ok) throw new Error(r.reason);
  };

  const addMember = useCallback(async ({ name, email, role, card, department }) => {
    requireAdmin();
    const users0 = usersRef.current;
    if (users0.some((u) => sameEmail(u.email, email))) throw new Error('Email này đã có trong hệ thống');
    const uid = normCard(card);
    if (uid && users0.some((u) => u.card === uid)) throw new Error('Mã thẻ RFID đã được gán cho người khác');
    const m = {
      id: 'u' + Date.now(),
      name: name.trim(),
      email: email.trim(),
      phone: '',
      password: DEFAULT_PASSWORD,
      role,
      department: department?.trim() || 'Chưa cập nhật',
      card: uid,
    };
    await saveUsers([...users0, m]);
    return m;
  }, [saveUsers]);

  const updateMember = useCallback(async (id, patch) => {
    requireAdmin();
    const me = userRef.current;
    const users0 = usersRef.current;
    if (id === me.id && patch.role && patch.role !== me.role) throw new Error('Không thể tự đổi vai trò của chính mình');
    const next = { ...patch };
    if ('card' in next) {
      next.card = normCard(next.card);
      if (next.card && users0.some((u) => u.id !== id && u.card === next.card)) throw new Error('Mã thẻ RFID đã được gán cho người khác');
    }
    await saveUsers(users0.map((u) => (u.id === id ? { ...u, ...next } : u)));
  }, [saveUsers]);

  const removeMember = useCallback(async (id) => {
    requireAdmin();
    const users0 = usersRef.current;
    if (id === userRef.current.id) throw new Error('Không thể xóa tài khoản đang đăng nhập');
    const target = users0.find((u) => u.id === id);
    if (target?.role === ROLES.ADMIN && users0.filter((u) => u.role === ROLES.ADMIN).length <= 1) {
      throw new Error('Hệ thống phải còn ít nhất một Quản trị viên');
    }
    await saveUsers(users0.filter((u) => u.id !== id));
  }, [saveUsers]);

  // useMemo: chỉ tạo object mới khi dữ liệu thật sự đổi -> các màn hình dùng useAuth() không render lại thừa
  const value = useMemo(() => ({
    user, users, ready, onboarded, finishOnboarding, login, register, logout, updateProfile, changePassword, emailExists,
    otp, resetTicket, requestOtp, verifyOtp, resetPassword,
    addMember, updateMember, removeMember,
    bioAccount, biometricStatus: getBiometricStatus, enableBiometric, disableBiometric, loginWithBiometric,
  }), [user, users, ready, onboarded, finishOnboarding, login, register, logout, updateProfile, changePassword, emailExists,
    otp, resetTicket, requestOtp, verifyOtp, resetPassword, addMember, updateMember, removeMember,
    bioAccount, enableBiometric, disableBiometric, loginWithBiometric]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const normCard = (c) => (c ? c.trim().toUpperCase() : null);

export const useAuth = () => useContext(AuthContext);
