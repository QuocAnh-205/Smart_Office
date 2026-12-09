import { useCallback, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Icon } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useOffice } from '../../context/OfficeContext';
import { colors } from '../../theme';

// Icon tab: khi được chọn sẽ nằm trong một "viên thuốc" màu nhạt
const tab = (title, icon, iconActive) => ({
  title,
  tabBarIcon: ({ color, focused }) => (
    <View
      style={{
        width: 48,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.primaryLight : 'transparent',
      }}
    >
      <Icon name={focused ? iconActive : icon} size={22} color={color} />
    </View>
  ),
});

/**
 * Nút Back cứng của Android ở các tab chính: nhấn 1 lần hiện nhắc, nhấn lần 2 trong 2 giây mới thoát app
 * (tránh lỡ tay thoát khi đang điều khiển thiết bị). Chỉ chạy khi nhóm tab đang được hiển thị.
 */
function useDoubleBackToExit() {
  const last = useRef(0);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const now = Date.now();
      if (now - last.current < 2000) return false; // để hệ thống thoát app
      last.current = now;
      ToastAndroid.show('Nhấn Back lần nữa để thoát', ToastAndroid.SHORT);
      return true; // đã xử lý, không thoát
    });
    return () => sub.remove();
  }, []));
}

export default function TabsLayout() {
  const { user, ready } = useAuth();
  const { stats } = useOffice();
  // Thanh điều hướng cử chỉ (iPhone có Face ID, Android 10+): đẩy thanh tab nổi lên trên nó
  const insets = useSafeAreaInsets();
  useDoubleBackToExit();
  if (ready && !user) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: '#94A3B8',
        tabBarStyle: {
          position: 'absolute',
          left: 14,
          right: 14,
          bottom: 14 + insets.bottom,
          height: 76,
          paddingTop: 8,
          paddingBottom: 14,
          borderRadius: 26,
          borderTopWidth: 0,
          backgroundColor: 'rgba(255,255,255,0.97)',
          boxShadow: '0px 12px 32px rgba(15, 23, 42, 0.12)',
        },
        tabBarItemStyle: { paddingTop: 2 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', marginTop: 4, lineHeight: 16, overflow: 'visible' },
        tabBarBadgeStyle: { backgroundColor: colors.danger, fontSize: 10, fontWeight: '800' },
      }}
    >
      <Tabs.Screen name="index" options={tab('Trang chủ', 'home-variant-outline', 'home-variant')} />
      <Tabs.Screen name="rooms" options={tab('Phòng', 'view-grid-outline', 'view-grid')} />
      <Tabs.Screen name="automation" options={tab('Tự động', 'robot-outline', 'robot')} />
      <Tabs.Screen
        name="notifications"
        options={{ ...tab('Thông báo', 'bell-outline', 'bell'), tabBarBadge: stats.unread || undefined }}
      />
      <Tabs.Screen name="profile" options={tab('Cá nhân', 'account-circle-outline', 'account-circle')} />
    </Tabs>
  );
}
