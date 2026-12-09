// Thông báo / cảnh báo
// Dùng FlatList (ảo hóa danh sách): chỉ render các thông báo đang hiện trên màn hình + một ít phía trên/dưới,
// thay vì ScrollView + .map() render cả 100 thẻ cùng lúc -> tiết kiệm RAM, cuộn mượt trên máy yếu.
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, Chip, Empty, Icon, IconButton, Screen, useBottomSpace } from '../../components/ui';
import { useOffice } from '../../context/OfficeContext';
import { colors } from '../../theme';
import { confirmAction } from '../../utils/helpers';
import { relTime } from '../../utils/time';

const TYPE = {
  warning: { icon: 'alert-outline', color: colors.warning, label: 'Cảnh báo' },
  danger: { icon: 'alert-octagon-outline', color: colors.danger, label: 'Nguy hiểm' },
  info: { icon: 'information-outline', color: colors.info, label: 'Thông tin' },
  success: { icon: 'check-circle-outline', color: colors.success, label: 'Thành công' },
};

// memo: thông báo không đổi thì không render lại khi danh sách cập nhật
const NotificationRow = memo(function NotificationRow({ item: n, onPress }) {
  const t = TYPE[n.type] || TYPE.info;
  return (
    <Pressable onPress={() => onPress(n.id)}>
      <Card style={[styles.item, !n.read && { borderLeftWidth: 4, borderLeftColor: t.color }]}>
        <View style={[styles.icon, { backgroundColor: t.color + '1A' }]}><Icon name={t.icon} size={22} color={t.color} /></View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[styles.title, !n.read && { fontWeight: '800' }]}>{n.title}</Text>
            <Text style={styles.time}>{n.ts ? relTime(n.ts) : n.time}</Text>
          </View>
          <Text style={styles.msg}>{n.message}</Text>
        </View>
      </Card>
    </Pressable>
  );
});

export default function Notifications() {
  const { notifications, markAllRead, markRead, clearNotifications, stats, can } = useOffice();
  const [filter, setFilter] = useState('all');
  const bottom = useBottomSpace();
  const list = useMemo(
    () => notifications.filter((n) => (filter === 'all' ? true : filter === 'unread' ? !n.read : n.type === filter)),
    [notifications, filter],
  );
  // Khách chỉ xem: không được xóa sạch cảnh báo an ninh (OfficeContext cũng chặn lại lần nữa)
  const canClear = can('notification.clear');

  const renderItem = useCallback(({ item }) => <NotificationRow item={item} onPress={markRead} />, [markRead]);

  const header = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
      <Chip label="Tất cả" active={filter === 'all'} onPress={() => setFilter('all')} />
      <Chip label="Chưa đọc" active={filter === 'unread'} onPress={() => setFilter('unread')} />
      {Object.entries(TYPE).map(([k, t]) => (
        <Chip key={k} label={t.label} icon={t.icon} color={t.color} active={filter === k} onPress={() => setFilter(k)} />
      ))}
    </View>
  );

  return (
    <Screen title="Thông báo" subtitle={`${stats.unread} chưa đọc`} back={false} scroll={false} contentStyle={styles.screen}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton icon="check-all" onPress={markAllRead} />
          {canClear ? (
            <IconButton icon="delete-sweep-outline" color={colors.danger} onPress={() => confirmAction('Xóa tất cả thông báo?', clearNotifications)} />
          ) : null}
        </View>
      }>
      <FlatList
        data={list}
        keyExtractor={(n) => n.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={<Empty icon="bell-sleep-outline" text="Không có thông báo nào" />}
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        windowSize={7}
        removeClippedSubviews
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 0, paddingBottom: 0 },
  content: { padding: 20 },
  item: { flexDirection: 'row', marginBottom: 10, padding: 14 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text, flex: 1 },
  time: { fontSize: 11, color: colors.muted },
  msg: { fontSize: 13, color: colors.muted, marginTop: 4, lineHeight: 18 },
});
