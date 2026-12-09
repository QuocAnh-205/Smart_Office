// Quên mật khẩu - bước 3: đặt mật khẩu mới.
// Chỉ vào được sau khi nhập đúng OTP (AuthContext cấp "vé" resetTicket); mở thẳng /reset-password sẽ bị đẩy về bước 1.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import AuthHero from '../../components/AuthHero';
import { Button, Card, Icon, Input, KeyboardScroll } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { colors } from '../../theme';

export default function ResetPassword() {
  const { resetTicket, resetPassword } = useAuth();
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [done, setDone] = useState(false);

  const submit = async () => {
    const e = {};
    if (pass.length < 6) e.pass = 'Mật khẩu tối thiểu 6 ký tự';
    if (confirm !== pass) e.confirm = 'Mật khẩu nhập lại không khớp';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await resetPassword(pass);
      setDone(true);
    } catch (err) {
      setErrors({ confirm: err.message });
    }
  };

  if (done) {
    return (
      <View style={styles.success}>
        <View style={styles.check}><Icon name="check-bold" size={60} color="#fff" /></View>
        <Text style={styles.title}>Đổi mật khẩu thành công!</Text>
        <Text style={styles.sub}>Bạn có thể đăng nhập bằng mật khẩu mới.</Text>
        <Button title="Về trang đăng nhập" icon="login" onPress={() => router.replace('/login')} style={{ alignSelf: 'stretch', marginTop: 30 }} />
      </View>
    );
  }

  if (!resetTicket) return <Redirect href="/forgot-password" />;

  return (
    <KeyboardScroll>
      <AuthHero icon="lock-reset" title="Mật khẩu mới" subtitle={`Tạo mật khẩu mới cho ${resetTicket.email}`} />
      <Card style={styles.form}>
        <Input label="Mật khẩu mới" icon="lock-outline" secure value={pass} onChangeText={setPass} error={errors.pass} placeholder="Tối thiểu 6 ký tự" />
        <Input label="Nhập lại mật khẩu" icon="lock-check-outline" secure value={confirm} onChangeText={setConfirm} error={errors.confirm} placeholder="Nhập lại" />
        <Button title="Cập nhật mật khẩu" icon="content-save-outline" onPress={submit} />
      </Card>
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  form: { marginHorizontal: 20, marginTop: -30, padding: 20 },
  success: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  check: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 24 },
  sub: { color: colors.muted, marginTop: 8 },
});
