import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ban, CircleCheck, CircleX, ExternalLink, RotateCcw } from 'lucide-react-native';
import { colors } from '../theme/colors';
import type { UploadProgress as Progress, UploadResult } from '../services/githubService';

const PHASE_LABEL: Record<Progress['phase'], string> = {
  preparing: 'Checking repository and branch…',
  uploading: 'Uploading files…',
  committing: 'Creating commit…',
  done: 'Finished'
};

export function UploadProgress({ progress, onCancel, cancelling }: { progress: Progress; onCancel: () => void; cancelling: boolean }) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <ActivityIndicator color={colors.accent} />
        <Text style={styles.title}>{cancelling ? 'Cancelling…' : PHASE_LABEL[progress.phase]}</Text>
        <Text style={styles.percent}>{progress.percent}%</Text>
      </View>
      <View style={styles.track}><View style={[styles.bar, { width: `${progress.percent}%` }]} /></View>
      <Text style={styles.meta}>{progress.completed} of {progress.total} uploaded{progress.failed ? ` · ${progress.failed} failed` : ''}</Text>
      {progress.currentFile ? <Text style={styles.current} numberOfLines={1}>Current: {progress.currentFile}</Text> : null}
      <Pressable onPress={onCancel} disabled={cancelling} style={styles.cancel}>
        <Ban color={colors.danger} size={15} /><Text style={styles.cancelText}>Cancel upload</Text>
      </Pressable>
    </View>
  );
}

export function UploadResultCard({ result, onRetryFailed, retrying }: { result: UploadResult; onRetryFailed: () => void; retrying: boolean }) {
  const ok = result.failures.length === 0 && !result.cancelled;
  const url = result.commitUrl || result.repositoryUrl;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {ok ? <CircleCheck color={colors.success} size={20} /> : <CircleX color={result.cancelled ? colors.warning : colors.danger} size={20} />}
        <Text style={styles.title}>{result.cancelled ? 'Upload cancelled' : ok ? 'Upload complete' : 'Upload finished with errors'}</Text>
      </View>
      <View style={styles.stats}>
        <Stat label="Uploaded" value={result.uploaded.length} />
        <Stat label="Failed" value={result.failures.length} />
        <Stat label="Strategy" value={result.strategy === 'gitdata' ? 'Single commit' : 'Per file'} />
      </View>
      {result.cancelled && result.strategy === 'gitdata' ? <Text style={styles.meta}>No commit was created, so the repository is unchanged.</Text> : null}
      {result.failures.slice(0, 20).map((failure) => (
        <View key={failure.relativePath} style={styles.failure}>
          <Text style={styles.failurePath} numberOfLines={1}>{failure.targetPath}</Text>
          <Text style={styles.failureMessage}>{failure.message}</Text>
        </View>
      ))}
      {result.failures.length > 20 ? <Text style={styles.meta}>…and {result.failures.length - 20} more.</Text> : null}
      <Pressable onPress={() => void Linking.openURL(url)} style={styles.link}>
        <ExternalLink color={colors.accent} size={15} />
        <Text style={styles.linkText} numberOfLines={1}>{result.commitUrl ? 'Open commit' : 'Open repository'} · {url.replace('https://', '')}</Text>
      </Pressable>
      {result.failures.length ? (
        <Pressable onPress={onRetryFailed} disabled={retrying} style={styles.retry}>
          <RotateCcw color="#10251F" size={15} /><Text style={styles.retryText}>Retry {result.failures.length} failed file{result.failures.length === 1 ? '' : 's'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <View style={{ flex: 1, gap: 3 }}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '900' },
  percent: { color: colors.accent, fontSize: 13, fontWeight: '900' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  meta: { color: colors.muted, fontSize: 10 },
  current: { color: colors.subtle, fontSize: 9 },
  cancel: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', paddingVertical: 4 },
  cancelText: { color: colors.danger, fontSize: 11, fontWeight: '800' },
  stats: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  statValue: { color: colors.text, fontSize: 13, fontWeight: '900' },
  statLabel: { color: colors.subtle, fontSize: 9 },
  failure: { backgroundColor: '#2E1E24', borderRadius: 10, padding: 9, gap: 3 },
  failurePath: { color: '#F6C4CA', fontSize: 10, fontWeight: '800' },
  failureMessage: { color: '#D9A6AD', fontSize: 9, lineHeight: 13 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  linkText: { flex: 1, color: colors.accent, fontSize: 10, fontWeight: '800' },
  retry: { backgroundColor: '#9BE3C9', borderRadius: 11, padding: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  retryText: { color: '#10251F', fontSize: 11, fontWeight: '900' }
});
