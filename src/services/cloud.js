// Đồng bộ đa máy qua Cloud Firestore (kiến trúc Hybrid).
//
//   AsyncStorage  = bộ nhớ đệm cục bộ: app mở được, điều khiển được kể cả khi mất mạng
//   Firestore     = nguồn dữ liệu chung: máy Admin và máy Nhân viên thấy cùng lịch họp,
//                   chấm công, lịch sử, thiết bị... gần như tức thì (onSnapshot realtime)
//
// Chỉ bật khi đã điền cấu hình Firebase Web trong file .env (xem docs/FIREBASE.md, mục Firestore).
// Không có cấu hình thì mọi hàm ở đây không làm gì, app chạy như trước (chỉ lưu trên máy).
//
// Cấu trúc dữ liệu (OFFICE_ID = mã văn phòng, các máy cùng mã sẽ thấy dữ liệu của nhau):
//   offices/{OFFICE_ID}/data/{key}          một tài liệu cho cả danh sách nhỏ: users, rooms, devices,
//                                           scenes, automations, schedules, config
//   offices/{OFFICE_ID}/{collection}/{id}   mỗi phần tử một tài liệu: bookings, attendance, history
//                                           (2 máy cùng thêm phần tử không ghi đè lẫn nhau)
// Giá trị lưu dạng chuỗi JSON (trường `json`) vì Firestore không nhận `undefined`.
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { getApps, initializeApp } from 'firebase/app';
import {
  collection, deleteDoc, doc, initializeFirestore, limit, onSnapshot, orderBy, query, setDoc, writeBatch,
} from 'firebase/firestore';

// EXPO_PUBLIC_*: Expo nhúng giá trị lúc build. Cấu hình Web của Firebase không phải khóa bí mật.
const CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const OFFICE_ID = process.env.EXPO_PUBLIC_OFFICE_ID || 'so-8f3k2q';

/** Mã ngẫu nhiên của lần mở app này: ghi kèm mỗi lần lưu để biết ai vừa sửa */
export const CLIENT_ID = Math.random().toString(36).slice(2, 10);

export const cloudEnabled = () => !!(CONFIG.apiKey && CONFIG.projectId && CONFIG.appId);

let db = null;
function getDb() {
  if (!cloudEnabled()) return null;
  if (!db) {
    const app = getApps()[0] || initializeApp(CONFIG);
    // React Native không có WebChannel ổn định -> dùng long polling (khuyến nghị của Firebase cho RN)
    db = initializeFirestore(app, Platform.OS === 'web' ? {} : { experimentalForceLongPolling: true });
  }
  return db;
}

// ---- Trạng thái kết nối (hiện trong Cài đặt) ----
let status = cloudEnabled() ? 'connecting' : 'off';
const listeners = new Set();
function setStatus(s) {
  if (s === status) return;
  status = s;
  listeners.forEach((l) => l(s));
}
export const getCloudStatus = () => status;
export function onCloudStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const onErr = (what) => (e) => {
  console.warn(`Firestore (${what}):`, e?.code || e?.message || e);
  setStatus('error');
};

// ---- Tài liệu đơn (blob) ----
function watchBlob(key, cb) {
  const d = getDb();
  if (!d) return () => {};
  return onSnapshot(doc(d, 'offices', OFFICE_ID, 'data', key), (snap) => {
    if (!snap.metadata.fromCache) setStatus('online');
    if (!snap.exists()) { cb(null); return; }
    try { cb(JSON.parse(snap.data().json)); } catch { /* tài liệu hỏng: bỏ qua */ }
  }, onErr(key));
}

function saveBlob(key, value) {
  const d = getDb();
  if (!d) return Promise.resolve();
  return setDoc(doc(d, 'offices', OFFICE_ID, 'data', key), { json: JSON.stringify(value), by: CLIENT_ID, ts: Date.now() })
    .catch(onErr(key));
}

// ---- Bộ sưu tập (mỗi phần tử một tài liệu) ----
function watchList(name, cb, max) {
  const d = getDb();
  if (!d) return () => {};
  const col = collection(d, 'offices', OFFICE_ID, name);
  const q = max ? query(col, orderBy('ts', 'desc'), limit(max)) : col;
  return onSnapshot(q, (snap) => {
    if (!snap.metadata.fromCache) setStatus('online');
    const items = [];
    snap.docs.forEach((x) => { try { items.push(JSON.parse(x.data().json)); } catch { /* bỏ qua */ } });
    cb(items);
  }, onErr(name));
}

async function saveItems(name, upserts, deletes) {
  const d = getDb();
  if (!d) return;
  const ops = [
    ...upserts.map((it) => (b) => b.set(doc(d, 'offices', OFFICE_ID, name, String(it.id)), { json: JSON.stringify(it), ts: it.ts || 0, by: CLIENT_ID })),
    ...deletes.map((id) => (b) => b.delete(doc(d, 'offices', OFFICE_ID, name, String(id)))),
  ];
  try {
    if (ops.length === 1 && deletes.length === 1) { await deleteDoc(doc(d, 'offices', OFFICE_ID, name, String(deletes[0]))); return; }
    // Một batch tối đa 500 thao tác
    for (let i = 0; i < ops.length; i += 450) {
      const b = writeBatch(d);
      ops.slice(i, i + 450).forEach((op) => op(b));
      await b.commit();
    }
  } catch (e) {
    onErr(name)(e);
  }
}

/**
 * Đồng bộ 2 chiều một giá trị (cả danh sách lưu trong 1 tài liệu).
 *  - Máy khác sửa -> onSnapshot -> apply(giá trị mới) cập nhật state của máy này
 *  - Máy này sửa -> sau 300 ms ghi lên Firestore
 *  - Lần đầu, Firestore còn trống -> đẩy dữ liệu đang có trên máy lên
 * So sánh chuỗi JSON để không ghi ngược lại đúng dữ liệu vừa nhận (tránh vòng lặp).
 */
export function useCloudBlob(key, value, apply, active) {
  const last = useRef(undefined);
  const hydrated = useRef(false);
  const valueRef = useRef(value);
  const applyRef = useRef(apply);
  useEffect(() => { valueRef.current = value; applyRef.current = apply; });

  useEffect(() => {
    if (!active || !cloudEnabled()) return undefined;
    hydrated.current = false;
    return watchBlob(key, (remote) => {
      hydrated.current = true;
      if (remote == null) {
        last.current = JSON.stringify(valueRef.current);
        saveBlob(key, valueRef.current);
        return;
      }
      const json = JSON.stringify(remote);
      if (json === last.current) return;
      last.current = json;
      applyRef.current(remote);
    });
  }, [key, active]);

  useEffect(() => {
    if (!active || !cloudEnabled() || !hydrated.current) return undefined;
    const json = JSON.stringify(value);
    if (json === last.current) return undefined;
    const t = setTimeout(() => {
      last.current = json;
      saveBlob(key, value);
    }, 300);
    return () => clearTimeout(t);
  }, [key, value, active]);
}

/**
 * Đồng bộ 2 chiều một danh sách có `id`, mỗi phần tử là một tài liệu Firestore.
 * Chỉ ghi phần tử thêm / sửa / xóa nên 2 máy cùng đặt phòng họp không mất lịch của nhau.
 * max: chỉ lấy `max` phần tử mới nhất (theo trường ts), dùng cho lịch sử.
 */
export function useCloudList(name, list, apply, active, max) {
  const synced = useRef(null); // Map id -> JSON đã có trên Firestore
  const listRef = useRef(list);
  const applyRef = useRef(apply);
  useEffect(() => { listRef.current = list; applyRef.current = apply; });

  useEffect(() => {
    if (!active || !cloudEnabled()) return undefined;
    synced.current = null;
    return watchList(name, (items) => {
      if (synced.current === null && items.length === 0) {
        const cur = listRef.current;
        synced.current = new Map(cur.map((x) => [String(x.id), JSON.stringify(x)]));
        if (cur.length) saveItems(name, cur, []);
        return;
      }
      synced.current = new Map(items.map((x) => [String(x.id), JSON.stringify(x)]));
      applyRef.current(items);
    }, max);
  }, [name, active, max]);

  useEffect(() => {
    if (!active || !cloudEnabled() || !synced.current) return;
    const prev = synced.current;
    const cur = new Map(list.map((x) => [String(x.id), JSON.stringify(x)]));
    const up = list.filter((x) => prev.get(String(x.id)) !== cur.get(String(x.id)));
    const del = [...prev.keys()].filter((id) => !cur.has(id));
    if (!up.length && !del.length) return;
    synced.current = cur;
    saveItems(name, up, del);
  }, [name, list, active]);
}
