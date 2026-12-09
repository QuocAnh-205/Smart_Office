// Lịch sử hoạt động (tối đa 200 sự kiện)
// FlatList ảo hóa: chỉ giữ trong bộ nhớ các dòng đang hiển thị thay vì render cả 200 dòng một lúc.
import { memo, useCallback } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Empty, Icon, IconButton, Screen, useBottomSpace } from '../components/ui';
import { useOffice } from '../context/OfficeContext';
import { colors } from '../theme';
import { confirmAction } from '../utils/helpers';

const HistoryRow = memo(function HistoryRow({ item: h, last }) {
  return (
    <View style={styles.row}>
      <View style={styles.rail}>
        <View style={styles.dot}>
          <Icon name={h.icon || 'information-outline'} size={18} color={colors.primary} />
        </View>
        {!last ? <View style={styles.line} /> : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.text}>{h.text}</Text>
        <Text style={styles.meta}>{h.time} · {h.date}{h.by ? ` · ${h.by}` : ''}</Text>
      </View>
    </View>
  );
});

export default function History() {
  const { history, clearHistory, can } = useOffice();
  const bottom = useBottomSpace(20); // màn hình không có thanh tab: chỉ chừa thanh điều hướng của máy
  const renderItem = useCallback(({ item, index }) => <HistoryRow item={item} last={index === history.length - 1} />, [history.length]);

  // Chỉ Quản trị viên thấy nút xóa lịch sử (OfficeContext cũng kiểm tra quyền history.clear)
  return (
    <Screen title="Lịch sử hoạt động" subtitle={`${history.length} sự kiện`} scroll={false} contentStyle={styles.screen}
      right={can('history.clear') ? <IconButton icon="delete-sweep-outline" color={colors.danger} onPress={() => confirmAction('Xóa toàn bộ lịch sử?', clearHistory)} /> : null}>
      <FlatList
        data={history}
        keyExtractor={(h) => String(h.id)}
        renderItem={renderItem}
        ListEmptyComponent={<Empty icon="history" text="Chưa có hoạt động nào. Hãy thử điều khiển một thiết bị!" />}
        contentContainerStyle={history.length ? styles.card : null}
        style={[styles.list, { marginBottom: bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={15}
        windowSize={9}
        removeClippedSubviews
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 0, paddingBottom: 0 },
  list: { flex: 1, marginHorizontal: 20, marginTop: 8 },
  card: { backgroundColor: colors.card, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: '#EEF1F7' },
  row: { flexDirection: 'row' },
  rail: { alignItems: 'center', marginRight: 12 },
  dot: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, flex: 1, backgroundColor: colors.border, minHeight: 16 },
  body: { flex: 1, paddingBottom: 16 },
  text: { fontWeight: '600', color: colors.text },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
