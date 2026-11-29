import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, GitCommit, GitCompare, Lock, Plus, Trash2 } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Empty, ErrorBox, Loading } from '../ui';
import { createBranch, deleteBranch, firstLine, listBranches, listCommits } from '../../services/repoService';
import { formatRelativeDate } from '../../services/githubApi';
import { usePrefsStore } from '../../store/prefsStore';

type Base = { token: string; owner: string; name: string };

export function CommitsTab({ token, owner, name, branch }: Base & { branch: string }) {
  const query = useInfiniteQuery({
    queryKey: ['repo-commits', owner, name, branch],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listCommits(token, owner, name, branch, pageParam),
    getNextPageParam: (last, all) => last.hasNext ? all.length + 1 : undefined
  });
  const commits = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>Commits on <Text style={styles.strong}>{branch}</Text></Text>
      {query.isPending ? <Loading text="Loading commits…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.isSuccess && commits.length === 0 ? <Empty text="No commits on this branch." /> : null}
      {commits.map((item) => (
        <Pressable key={item.sha} onPress={() => router.push({ pathname: '/commit', params: { owner, name, sha: item.sha } })} style={styles.card}>
          {item.author?.avatar_url ? <Image source={{ uri: item.author.avatar_url }} style={styles.avatar} /> : <View style={styles.icon}><GitCommit color={colors.accent} size={15} /></View>}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title} numberOfLines={2}>{firstLine(item.commit.message)}</Text>
            <Text style={styles.meta}>{item.author?.login || item.commit.author?.name || 'Unknown'} · {formatRelativeDate(item.commit.author?.date)} · {item.sha.slice(0, 7)}</Text>
          </View>
        </Pressable>
      ))}
      {query.hasNextPage ? <Button label="Load more" variant="ghost" busy={query.isFetchingNextPage} onPress={() => query.fetchNextPage()} /> : null}
    </View>
  );
}

export function BranchesTab({ token, owner, name, defaultBranch, current, onSelect, canWrite }: Base & { defaultBranch: string; current: string; onSelect: (branch: string) => void; canWrite: boolean }) {
  const queryClient = useQueryClient();
  const confirmDestructive = usePrefsStore((s) => s.confirmDestructive);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');
  const query = useQuery({ queryKey: ['repo-branches', owner, name], queryFn: () => listBranches(token, owner, name) });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['repo-branches', owner, name] });

  const create = useMutation({
    mutationFn: async () => {
      const branchName = newName.trim();
      if (!branchName) throw new Error('Enter a branch name.');
      if (!/^[A-Za-z0-9._\-/]+$/.test(branchName) || branchName.includes('..') || branchName.endsWith('/')) throw new Error('Use letters, numbers, dots, hyphens, underscores and slashes only.');
      const source = query.data?.find((b) => b.name === current) ?? query.data?.find((b) => b.name === defaultBranch);
      if (!source) throw new Error('Source branch not found.');
      await createBranch(token, owner, name, branchName, source.commit.sha);
    },
    onSuccess: async () => { setNewName(''); setError(''); await refresh(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create branch.')
  });

  const remove = useMutation({
    mutationFn: (branch: string) => deleteBranch(token, owner, name, branch),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not delete branch.')
  });

  const askDelete = (branch: string) => {
    const run = () => { setError(''); remove.mutate(branch); };
    if (!confirmDestructive) { run(); return; }
    Alert.alert('Delete branch?', `"${branch}" will be deleted from GitHub. Commits not merged elsewhere can become hard to recover.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: run }
    ]);
  };

  return (
    <View style={styles.wrap}>
      {canWrite ? (
        <View style={styles.card}>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={styles.label}>NEW BRANCH FROM “{current.toUpperCase()}”</Text>
            <TextInput value={newName} onChangeText={setNewName} autoCapitalize="none" autoCorrect={false} placeholder="feature/my-change" placeholderTextColor={colors.subtle} style={styles.input} />
          </View>
          <Button label="Create" icon={<Plus color="#11182D" size={14} />} busy={create.isPending} onPress={() => { setError(''); create.mutate(); }} />
        </View>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
      {query.isPending ? <Loading text="Loading branches…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.data?.map((b) => {
        const active = b.name === current;
        return (
          <Pressable key={b.name} onPress={() => onSelect(b.name)} style={[styles.card, active && styles.cardActive]}>
            <View style={styles.icon}><GitBranch color={active ? colors.success : colors.accent} size={15} /></View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.title}>{b.name}</Text>
              <Text style={styles.meta}>{b.name === defaultBranch ? 'Default · ' : ''}{active ? 'Viewing · ' : 'Tap to view · '}{b.commit.sha.slice(0, 7)}</Text>
            </View>
            {b.protected ? <Lock color={colors.warning} size={14} /> : null}
            {b.name !== defaultBranch ? <Pressable onPress={() => router.push({ pathname: '/compare', params: { owner, name, base: defaultBranch, head: b.name } })} hitSlop={8}><GitCompare color={colors.accent} size={16} /></Pressable> : null}
            {canWrite && b.name !== defaultBranch && !b.protected ? (
              <Pressable onPress={() => askDelete(b.name)} hitSlop={8}><Trash2 color={colors.danger} size={16} /></Pressable>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  hint: { color: colors.muted, fontSize: 10 },
  strong: { color: colors.text, fontWeight: '800' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12 },
  cardActive: { borderColor: '#2F7A62', backgroundColor: '#12251F' },
  avatar: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.surfaceRaised },
  icon: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  meta: { color: colors.subtle, fontSize: 9 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
