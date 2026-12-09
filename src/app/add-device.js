// Thêm thiết bị mới / sửa thiết bị (?id=<deviceId>): loại, tên, phòng, công suất, chân GPIO
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button, Card, Chip, Empty, Icon, Input, Screen, SectionTitle } from '../components/ui';
import { useOffice } from '../context/OfficeContext';
import { pingServer } from '../services/api';
import { colors, DEVICE_META } from '../theme';
import { confirmAction, goBack } from '../utils/helpers';

const GPIO = ['2', '4', '5', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '25', '26', '27', '32', '33'];

export default function AddDevice() {
  const { roomId, id } = useLocalSearchParams();
  const { rooms, devices, addDevice, editDevice, removeDevice, can, settings, connected, boardInfo } = useOffice();
  const editing = id ? devices.find((d) => d.id === id) : null;
  const [type, setType] = useState(editing?.type || 'light');
  const [name, setName] = useState(editing?.name || '');
  const [room, setRoom] = useState(editing?.roomId || roomId || rooms[0]?.id);
  const [pin, setPin] = useState(editing?.pin ? String(editing.pin) : '2');
  const [power, setPower] = useState(editing?.power ? String(editing.power) : '');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState(null);

  // Kiểm tra mạch ESP32 THẬT theo cấu hình kết nối (không sinh IP ngẫu nhiên):
  //  - Wi-Fi LAN (HTTP): gọi GET <địa chỉ>/api/status, mạch phải trả lời trong 4 giây
  //  - MQTT (Wokwi): mạch đang online trên broker (đã nhận status/cảm biến)
  //  - Chế độ mô phỏng: nói rõ là mô phỏng, không giả vờ đã tìm thấy mạch
  const scan = async () => {
    setScanning(true);
    setFound(null);
    try {
      if (settings.mockMode) {
        setFound({ ok: false, text: 'Đang bật Chế độ mô phỏng nên không có mạch thật để quét. Tắt mô phỏng trong Cá nhân → Kết nối ESP32.' });
      } else if (settings.transport === 'http') {
        const t0 = Date.now();
        const s = await pingServer(settings.serverUrl);
        const host = settings.serverUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        setFound({ ok: true, text: `Tìm thấy ${s.name || 'ESP32'} tại ${host} · ${s.devices?.length ?? 0} thiết bị · ${Date.now() - t0} ms` });
      } else if (connected) {
        setFound({ ok: true, text: `${boardInfo || 'ESP32'} đang online qua MQTT (${settings.mqttTopic})` });
      } else {
        setFound({ ok: false, text: `Chưa thấy mạch trên MQTT (${settings.mqttTopic}). Kiểm tra mô phỏng Wokwi đã chạy chưa.` });
      }
    } catch (e) {
      setFound({ ok: false, text: `Không có ESP32 trả lời tại ${settings.serverUrl} (${e.name === 'AbortError' ? 'quá 4 giây' : e.message}).` });
    } finally {
      setScanning(false);
    }
  };

  if (!can('device.manage')) {
    return <Screen title={editing ? 'Sửa thiết bị' : 'Thêm thiết bị'}><Empty icon="shield-lock-outline" text="Chỉ Quản trị viên được thêm, sửa hoặc xóa thiết bị." /></Screen>;
  }
  if (id && !editing) return <Screen title="Sửa thiết bị"><Empty text="Thiết bị không tồn tại" /></Screen>;

  const save = () => {
    if (name.trim().length < 2) return setError('Vui lòng nhập tên thiết bị');
    if (power && (Number.isNaN(Number(power)) || Number(power) < 0)) return setError('Công suất phải là số dương');
    const extra = power ? { power: Number(power) } : {};
    const data = { name: name.trim(), roomId: room, pin: Number(pin), ...extra };
    const ok = editing ? editDevice(editing.id, data) : addDevice({ type, ...data });
    if (ok) goBack('/devices');
    return undefined;
  };

  const remove = () => confirmAction(`Xóa thiết bị "${editing.name}"? Lịch hẹn giờ của thiết bị cũng bị xóa.`, () => {
    if (removeDevice(editing.id)) goBack('/devices');
  });

  return (
    <Screen title={editing ? 'Sửa thiết bị' : 'Thêm thiết bị'} subtitle={editing ? `${DEVICE_META[editing.type].label} · ${editing.id}` : 'Kết nối thiết bị mới vào hệ thống'}>
      {editing ? null : (
      <Card style={styles.scan}>
        {scanning ? <ActivityIndicator size="large" color={colors.primary} />
          : <Icon name={found ? (found.ok ? 'check-network-outline' : 'close-network-outline') : 'wifi-sync'} size={40} color={found && !found.ok ? colors.danger : colors.primary} />}
        <Text style={[styles.scanText, found && !found.ok && { color: colors.danger }]}>
          {scanning ? 'Đang kiểm tra kết nối tới ESP32...' : found ? found.text : 'Kiểm tra module ESP32 theo cấu hình kết nối hiện tại'}
        </Text>
        <Button variant="outline" title={found ? 'Kiểm tra lại' : 'Kiểm tra kết nối'} icon="radar" onPress={scan} disabled={scanning} style={{ alignSelf: 'stretch', marginTop: 12 }} />
      </Card>
      )}

      {editing ? null : <SectionTitle title="Loại thiết bị" />}
      {editing ? null : (
      <View style={styles.types}>
        {Object.entries(DEVICE_META).map(([k, m]) => (
          <Pressable key={k} onPress={() => setType(k)} style={[styles.type, type === k && { borderColor: m.color, backgroundColor: m.color + '12' }]}>
            <Icon name={m.icon} size={28} color={m.color} />
            <Text style={styles.typeLabel}>{m.label}</Text>
          </Pressable>
        ))}
      </View>
      )}

      <SectionTitle title="Thông tin" />
      <Input label="Tên thiết bị" icon="tag-outline" placeholder={`VD: ${DEVICE_META[type].label} phòng họp`} value={name} onChangeText={(v) => { setName(v); setError(''); }} error={error} autoCapitalize="sentences" />
      <Input label="Công suất (W)" icon="lightning-bolt-outline" placeholder="VD: 40" keyboardType="numeric" value={power} onChangeText={setPower} />

      <Text style={styles.label}>Phòng</Text>
      <View style={styles.wrap}>
        {rooms.map((r) => <Chip key={r.id} label={r.name} active={room === r.id} onPress={() => setRoom(r.id)} />)}
      </View>

      <Text style={[styles.label, { marginTop: 8 }]}>Chân GPIO trên ESP32</Text>
      <View style={styles.wrap}>
        {GPIO.map((g) => <Chip key={g} label={`GPIO${g}`} active={pin === g} onPress={() => setPin(g)} />)}
      </View>

      <Button title={editing ? 'Lưu thay đổi' : 'Lưu thiết bị'} icon="content-save-outline" onPress={save} style={{ marginTop: 16 }} />
      {editing ? <Button title="Xóa thiết bị" variant="danger" icon="delete-outline" onPress={remove} style={{ marginTop: 12 }} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  scan: { alignItems: 'center', paddingVertical: 20 },
  scanText: { marginTop: 10, color: colors.text, fontWeight: '600', textAlign: 'center' },
  types: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  type: { width: '31%', alignItems: 'center', paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, marginBottom: 10 },
  typeLabel: { fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
