// Push từ máy chủ qua Firebase Cloud Messaging (FCM).
//
// Luồng: app lấy FCM token -> gửi token lên MQTT (retain) -> push-server (Node) đọc token,
// nghe cảm biến của mạch ESP32 và gửi cảnh báo qua FCM khi app KHÔNG còn chạy.
// Chi tiết: docs/FIREBASE.md
//
// Chỉ chạy trên APK Android (development build / EAS build) đã có google-services.json.
// Expo Go trên Android không nhận được push từ máy chủ, web và iOS (cần APNs) thì bỏ qua.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const INSTALL_KEY = '@so_install_id';

/** Máy này có nhận được push FCM không */
export function remotePushSupported() {
  if (Platform.OS !== 'android') return false;
  // Expo Go = 'storeClient'
  return Constants.executionEnvironment !== 'storeClient';
}

/** Mã ngẫu nhiên cố định cho mỗi lần cài app, dùng làm tên topic đăng ký token */
export async function getInstallId() {
  try {
    let id = await AsyncStorage.getItem(INSTALL_KEY);
    if (!id) {
      id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      await AsyncStorage.setItem(INSTALL_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** FCM token của máy, hoặc null nếu không lấy được (chưa cấp quyền, thiếu google-services.json...) */
export async function getFcmToken() {
  if (!remotePushSupported()) return null;
  try {
    const N = require('expo-notifications');
    const perm = await N.getPermissionsAsync();
    if (!perm.granted) return null;
    const t = await N.getDevicePushTokenAsync();
    return t?.type === 'android' && typeof t.data === 'string' ? t.data : null;
  } catch (e) {
    console.warn('Không lấy được FCM token', e?.message || e);
    return null;
  }
}
