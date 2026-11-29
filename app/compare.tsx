import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, GitCommit, GitPullRequest } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { DiffFile } from '../src/components/DiffView';
import { Button, Chip, Empty, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { compareBranches, createPull, firstLine, listBranches } from '../src/services/repoService';
import { formatRelativeDate } from '../src/services/githubApi';

export default function CompareScreen() {
  const params = useLocalSearchParams<{ owner: string; name: string; base: string; head: string }>();
  const { owner, name } = params;
  const token = useAuthStore((s) => s.accessToken);
  const [base, setBase] = useState(params.base ?? '');
  const [head, setHead] = useState(params.head ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  const branches = useQuery({ queryKey: ['repo-branches', owner, name], enabled: Boolean(token), queryFn: () => listBranches(token as string, owner, name) });
  const ready = Boolean(token && base && head && base !== head);
  const compare = useQuery({ queryKey: ['repo-compare', owner, name, base, head], enabled: ready, queryFn: () => compareBranches(token as string, owner, name, base, head) });
  const create = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('Enter a title for the pull request.');
      return createPull(token as string, owner, name, { title: title.trim(), head, base, body });
    },
    onSuccess: (pr) => router.replace({ pathname: '/pull', params: { owner, name, number: String(pr.number) } }),
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the pull request.')
  });

  const names = branches.data?.map((b) => b.name) ?? [];
  const c = compare.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Compare branches', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <Text style={styles.label}>BASE (INTO)</Text>
      <View style={styles.chips}>{names.map((b) => <Chip key={`b${b}`} label={b} active={b === base} onPress={() => setBase(b)} />)}</View>
      <View style={styles.arrow}><ArrowRight color={colors.subtle} size={16} /></View>
      <Text style={styles.label}>HEAD (CHANGES FROM)</Text>
      <View style={styles.chips}>{names.map((b) => <Chip key={`h${b}`} label={b} active={b === head} onPress={() => setHead(b)} />)}</View>

      {branches.isPending ? <Loading text="Loading branches…" /> : null}
      {base && head && base === head ? <Empty text="Choose two different branches." /> : null}
      {ready && compare.isPending ? <Loading text="Comparing…" /> : null}
      {compare.isError ? <ErrorBox message={compare.error.message} onRetry={() => compare.refetch()} /> : null}

      {c ? (
        <>
          <View style={styles.card}>
            <Text style={styles.title}>{c.status === 'identical' ? 'Branches are identical' : `${head} is ${c.ahead_by} ahead, ${c.behind_by} behind ${base}`}</Text>
            <Text style={styles.meta}>{c.total_commits} commit(s) · {c.files?.length ?? 0} file(s) changed</Text>
          </View>

          {c.ahead_by > 0 ? (
            <View style={styles.card}>
              <Text style={styles.label}>OPEN A PULL REQUEST</Text>
              <TextInput value={title} onChangeText={setTitle} placeholder="Pull request title" placeholderTextColor={colors.subtle} style={styles.input} />
              <TextInput value={body} onChangeText={setBody} multiline placeholder="Description (optional)" placeholderTextColor={colors.subtle} style={[styles.input, { minHeight: 70, paddingTop: 11, textAlignVertical: 'top' }]} />
              {error ? <ErrorBox message={error} /> : null}
              <Button label="Create pull request" icon={<GitPullRequest color="#11182D" size={15} />} busy={create.isPending} onPress={() => { setError(''); create.mutate(); }} />
            </View>
          ) : null}

          {c.commits.length ? <Text style={styles.label}>COMMITS</Text> : null}
          {c.commits.slice(0, 30).map((item) => (
            <Pressable key={item.sha} onPress={() => router.push({ pathname: '/commit', params: { owner, name, sha: item.sha } })} style={[styles.card, styles.row]}>
              <GitCommit color={colors.accent} size={15} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.cTitle} numberOfLines={2}>{firstLine(item.commit.message)}</Text>
                <Text style={styles.meta}>{item.author?.login ?? item.commit.author?.name ?? 'Unknown'} · {formatRelativeDate(item.commit.author?.date)} · {item.sha.slice(0, 7)}</Text>
              </View>
            </Pressable>
          ))}
          {c.files?.length ? <Text style={styles.label}>FILES CHANGED</Text> : null}
          {c.files?.slice(0, 100).map((file) => <DiffFile key={file.filename} file={file} />)}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  arrow: { alignItems: 'center', transform: [{ rotate: '90deg' }] },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: colors.text, fontSize: 12, fontWeight: '800' },
  cTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  meta: { color: colors.subtle, fontSize: 9 },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
