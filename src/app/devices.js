// Tất cả thiết bị: tìm kiếm, lọc theo loại, xóa
// FlatList ảo hóa: văn phòng có hàng trăm thiết bị vẫn cuộn mượt vì chỉ render các thẻ đang hiện.
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { deviceStatusText, editDeviceRoute, isActive, openDevice } from '../components/DeviceTile';
import { Card, Chip, Empty, Icon, IconButton, Input, Screen, useBottomSpace } from '../components/ui';
import { useOffice, useTemp } from '../context/OfficeContext';
import { colors, DEVICE_META } from '../theme';
import { confirmAction } from '../utils/helpers';

const DeviceRow = memo(function DeviceRow({ d, roomName, unit, admin, onToggle, onRemove }) {
  const m = DEVICE_META[d.type];
  return (
    <Pressable onPress={() => openDevice(d)} onLongPress={admin ? () => confirmAction(`Xóa thiết bị "${d.name}"?`, () => onRemove(d.id)) : undefined}>
      <Card style={styles.item}>
        <View style={[styles.icon, { backgroundColor: m.color + '1A' }]}><Icon name={m.icon} size={24} color={m.color} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{d.name}</Text>
          <Text style={styles.sub}>{roomName} · {deviceStatusText(d, unit)}</Text>
        </View>
        {admin ? <IconButton icon="pencil-outline" size={18} onPress={() => editDeviceRoute(d)} /> : null}
        <View style={{ width: 8 }} />
        <Switch value={isActive(d)} onValueChange={() => onToggle(d.id)} trackColor={{ true: m.color }} thumbColor="#fff" activeThumbColor="#fff" />
      </Card>
    </Pressable>
  );
});

export default function Devices() {
  const { devices, rooms, toggleDevice, removeDevice, can } = useOffice();
  const { unit } = useTemp();
  const admin = can('device.manage');
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const bottom = useBottomSpace(20);

  const list = useMemo(() => devices.filter((d) =>
    (type === 'all' || d.type === type) && d.name.toLowerCase().includes(q.trim().toLowerCase())), [devices, q, type]);
  const roomName = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, r.name])), [rooms]);

  const renderItem = useCallback(({ item }) => (
    <DeviceRow d={item} roomName={roomName[item.roomId]} unit={unit} admin={admin} onToggle={toggleDevice} onRemove={removeDevice} />
  ), [roomName, unit, admin, toggleDevice, removeDevice]);

  return (
    <Screen title="Quản lý thiết bị" subtitle={`${devices.length} thiết bị`} scroll={false} contentStyle={styles.screen}
      right={admin ? <IconButton icon="plus" color="#fff" bg={colors.primary} onPress={() => router.push('/add-device')} /> : null}>
      {/* Ô tìm kiếm nằm ngoài FlatList để bàn phím không bị đóng khi danh sách lọc lại */}
      <View style={styles.top}>
        <Input icon="magnify" placeholder="Tìm thiết bị..." value={q} onChangeText={setQ} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }} keyboardShouldPersistTaps="handled">
          <Chip label="Tất cả" active={type === 'all'} onPress={() => setType('all')} />
          {Object.entries(DEVICE_META).map(([k, m]) => (
            <Chip key={k} label={m.label} icon={m.icon} color={m.color} active={type === k} onPress={() => setType(k)} />
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={list}
        keyExtractor={(d) => d.id}
        renderItem={renderItem}
        ListEmptyComponent={<Empty icon="magnify-close" text="Không tìm thấy thiết bị" />}
        ListFooterComponent={<Text style={styles.hint}>{admin ? 'Bút chì: sửa tên/phòng/GPIO · nhấn giữ để xóa' : 'Chỉ Quản trị viên được thêm, sửa, xóa thiết bị'}</Text>}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        removeClippedSubviews
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 0, paddingBottom: 0 },
  top: { paddingHorizontal: 20, paddingTop: 12 },
  item: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, padding: 14 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.muted, marginTop: 3 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 8 },
});
