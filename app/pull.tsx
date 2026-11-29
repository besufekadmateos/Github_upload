import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, GitMerge, GitPullRequestClosed } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { DiffFile } from '../src/components/DiffView';
import { CommentsSection } from '../src/components/CommentsSection';
import { Button, Chip, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { usePrefsStore } from '../src/store/prefsStore';
import { getPull, listPullFiles, mergePull, setPullState } from '../src/services/repoService';

type Method = 'merge' | 'squash' | 'rebase';

export default function PullScreen() {
  const { owner, name, number } = useLocalSearchParams<{ owner: string; name: string; number: string }>();
  const n = Number(number);
  const token = useAuthStore((s) => s.accessToken);
  const confirmDestructive = usePrefsStore((s) => s.confirmDestructive);
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<Method>('merge');
  const [error, setError] = useState('');

  const enabled = Boolean(token && owner && name && n);
  const pull = useQuery({ queryKey: ['repo-pull', owner, name, n], enabled, queryFn: () => getPull(token as string, owner, name, n) });
  const files = useQuery({ queryKey: ['repo-pull-files', owner, name, n], enabled, queryFn: () => listPullFiles(token as string, owner, name, n) });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['repo-pull', owner, name, n] });
    await queryClient.invalidateQueries({ queryKey: ['repo-pulls', owner, name] });
    await queryClient.invalidateQueries({ queryKey: ['repo-commits', owner, name] });
  };
  const merge = useMutation({ mutationFn: () => mergePull(token as string, owner, name, n, method), onSuccess: refresh, onError: (e) => setError(e instanceof Error ? e.message : 'Merge failed.') });
  const toggle = useMutation({ mutationFn: (next: 'open' | 'closed') => setPullState(token as string, owner, name, n, next), onSuccess: refresh, onError: (e) => setError(e instanceof Error ? e.message : 'Update failed.') });

  const askMerge = () => {
    setError('');
    const run = () => merge.mutate();
    if (!confirmDestructive) { run(); return; }
    Alert.alert('Merge pull request?', `Merge #${n} into ${pull.data?.base.ref} using “${method}”.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Merge', onPress: run }]);
  };

  const p = pull.data;
  const status = p ? (p.merged ? 'Merged' : p.state === 'open' ? (p.draft ? 'Draft' : 'Open') : 'Closed') : '';
  const blocked = p && p.mergeable === false;

  return (
    <Screen>
      <Stack.Screen options={{ title: `Pull request #${number}`, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      {pull.isPending ? <Loading text="Loading pull request…" /> : null}
      {pull.isError ? <ErrorBox message={pull.error.message} onRetry={() => pull.refetch()} /> : null}
      {p ? (
        <>
          <View style={styles.card}>
            <Text style={styles.title} selectable>{p.title}</Text>
            <Text style={styles.meta}>{status} · {p.head.ref} → {p.base.ref} · {p.commits} commit(s) · {p.changed_files} file(s) · <Text style={{ color: colors.success }}>+{p.additions}</Text> <Text style={{ color: colors.danger }}>-{p.deletions}</Text></Text>
            {p.body ? <Text style={styles.body} selectable>{p.body.length > 1500 ? `${p.body.slice(0, 1500)}…` : p.body}</Text> : null}
          </View>

          {p.state === 'open' && !p.merged ? (
            <View style={styles.card}>
              <Text style={styles.label}>MERGE METHOD</Text>
              <View style={styles.row}>{(['merge', 'squash', 'rebase'] as const).map((m) => <Chip key={m} label={m[0].toUpperCase() + m.slice(1)} active={method === m} onPress={() => setMethod(m)} />)}</View>
              {blocked ? <Text style={styles.warn}>GitHub reports conflicts or failing requirements ({p.mergeable_state}). Resolve them on GitHub first.</Text> : null}
              {error ? <ErrorBox message={error} /> : null}
              <Button label="Merge pull request" icon={<GitMerge color="#11182D" size={15} />} disabled={Boolean(p.draft) || Boolean(blocked)} busy={merge.isPending} onPress={askMerge} />
              <Button label="Close without merging" variant="danger" icon={<GitPullRequestClosed color={colors.danger} size={15} />} busy={toggle.isPending} onPress={() => { setError(''); toggle.mutate('closed'); }} />
            </View>
          ) : null}
          {p.state === 'closed' && !p.merged ? <Button label="Reopen pull request" variant="ghost" busy={toggle.isPending} onPress={() => { setError(''); toggle.mutate('open'); }} /> : null}

          <Text style={styles.label}>FILES CHANGED</Text>
          {files.isPending ? <Loading text="Loading files…" /> : null}
          {files.isError ? <ErrorBox message={files.error.message} onRetry={() => files.refetch()} /> : null}
          {files.data?.map((file) => <DiffFile key={file.filename} file={file} />)}
          {token ? <CommentsSection token={token} owner={owner} name={name} number={n} /> : null}
          <Button label="Open on GitHub" variant="ghost" icon={<ExternalLink color={colors.accent} size={15} />} onPress={() => Linking.openURL(p.html_url)} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 11 },
  title: { color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 19 },
  meta: { color: colors.subtle, fontSize: 10, lineHeight: 15 },
  body: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  row: { flexDirection: 'row', gap: 7 },
  warn: { color: colors.warning, fontSize: 10, lineHeight: 15 }
});
