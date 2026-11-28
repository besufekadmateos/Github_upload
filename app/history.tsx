import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { CircleAlert, CircleCheck, ExternalLink, Trash2 } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { Empty } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { usePrefsStore } from '../src/store/prefsStore';

export default function UploadHistory() {
  const history = usePrefsStore((s) => s.history);
  const clearHistory = usePrefsStore((s) => s.clearHistory);

  const confirmClear = () => Alert.alert('Clear upload history?', 'Only the list on this device is removed. Your commits on GitHub are not affected.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: clearHistory }
  ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Upload history', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <View style={styles.head}>
        <View style={{ flex: 1 }}><SectionTitle title="Upload history" subtitle="The last 50 uploads made from this device." /></View>
        {history.length ? <Pressable onPress={confirmClear} style={styles.clear}><Trash2 color={colors.danger} size={16} /></Pressable> : null}
      </View>
      {history.length === 0 ? <Empty text="No uploads yet. Your finished uploads will appear here." /> : null}
      {history.map((item) => (
        <Pressable key={item.id} onPress={() => Linking.openURL(item.commitUrl || item.repositoryUrl)} style={styles.card}>
          {item.failed ? <CircleAlert color={colors.warning} size={18} /> : <CircleCheck color={colors.success} size={18} />}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title} numberOfLines={1}>{item.repo} · {item.branch}</Text>
            <Text style={styles.msg} numberOfLines={2}>{item.message}</Text>
            <Text style={styles.meta}>{item.uploaded} uploaded{item.failed ? ` · ${item.failed} failed` : ''} · {new Date(item.at).toLocaleString()}</Text>
          </View>
          <ExternalLink color={colors.subtle} size={15} />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clear: { width: 40, height: 40, borderRadius: 13, borderWidth: 1, borderColor: '#663443', backgroundColor: '#351F2A', alignItems: 'center', justifyContent: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  msg: { color: colors.muted, fontSize: 10 },
  meta: { color: colors.subtle, fontSize: 9 }
});
