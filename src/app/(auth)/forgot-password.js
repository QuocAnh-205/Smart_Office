// Quên mật khẩu - bước 1: nhập email
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import AuthHero from '../../components/AuthHero';
import { Button, Card, Input, KeyboardScroll } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { colors } from '../../theme';
import { isEmail } from '../../utils/validate';
import { goBack } from '../../utils/helpers';

export default function ForgotPassword() {
  const { requestOtp } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = () => {
    if (!isEmail(email)) return setError('Email không hợp lệ');
    try {
      // Mã OTP chỉ lưu trong AuthContext, không truyền qua URL (tránh mở thẳng /verify-otp?code=...)
      requestOtp(email);
    } catch (e) {
      return setError(e.message);
    }
    setError('');
    setLoading(true);
    // Mô phỏng thời gian gửi email
    setTimeout(() => {
      setLoading(false);
      router.push('/verify-otp');
    }, 800);
    return undefined;
  };

  return (
    <KeyboardScroll>
      <AuthHero icon="lock-question" title="Quên mật khẩu?" subtitle="Nhập email đã đăng ký, chúng tôi sẽ gửi mã xác thực gồm 6 chữ số." />
      <Card style={styles.form}>
        <Input label="Email" icon="email-outline" placeholder="ban@congty.vn" keyboardType="email-address" value={email} onChangeText={setEmail} error={error} />
        <Button title="Gửi mã xác thực" icon="send-outline" onPress={submit} loading={loading} />
        <Text style={styles.back} onPress={() => goBack('/login')}>← Quay lại đăng nhập</Text>
      </Card>
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  form: { marginHorizontal: 20, marginTop: -30, padding: 20 },
  back: { textAlign: 'center', color: colors.primary, fontWeight: '600', marginTop: 18 },
});
