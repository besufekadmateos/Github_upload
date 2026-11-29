import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleDot, GitPullRequest, MessageSquare, Plus } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Chip, Empty, ErrorBox, Loading } from '../ui';
import { createIssue, listIssues, listPulls, setIssueState } from '../../services/repoService';
import { formatRelativeDate } from '../../services/githubApi';

type Props = { token: string; owner: string; name: string; canWrite: boolean };

export function IssuesTab({ token, owner, name, canWrite }: Props) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<'issues' | 'pulls'>('issues');
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  const issues = useQuery({ queryKey: ['repo-issues', owner, name, state], enabled: kind === 'issues', queryFn: () => listIssues(token, owner, name, state) });
  const pulls = useQuery({ queryKey: ['repo-pulls', owner, name, state], enabled: kind === 'pulls', queryFn: () => listPulls(token, owner, name, state) });
  const active = kind === 'issues' ? issues : pulls;

  const create = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('A title is required.');
      await createIssue(token, owner, name, title, body);
    },
    onSuccess: async () => { setTitle(''); setBody(''); setComposing(false); setError(''); await queryClient.invalidateQueries({ queryKey: ['repo-issues', owner, name] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the issue.')
  });

  const toggle = useMutation({
    mutationFn: ({ number, next }: { number: number; next: 'open' | 'closed' }) => setIssueState(token, owner, name, number, next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['repo-issues', owner, name] }),
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not update the issue.')
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Chip label="Issues" active={kind === 'issues'} onPress={() => setKind('issues')} />
        <Chip label="Pull requests" active={kind === 'pulls'} onPress={() => setKind('pulls')} />
        <View style={{ flex: 1 }} />
        <Chip label="Open" active={state === 'open'} onPress={() => setState('open')} />
        <Chip label="Closed" active={state === 'closed'} onPress={() => setState('closed')} />
      </View>

      {kind === 'issues' && canWrite ? (
        composing ? (
          <View style={styles.card}>
            <TextInput value={title} onChangeText={setTitle} placeholder="Issue title" placeholderTextColor={colors.subtle} style={styles.input} />
            <TextInput value={body} onChangeText={setBody} placeholder="Describe the issue (optional)" placeholderTextColor={colors.subtle} multiline style={[styles.input, { minHeight: 90, paddingTop: 11, textAlignVertical: 'top' }]} />
            <View style={styles.row}>
              <Button label="Submit issue" busy={create.isPending} onPress={() => { setError(''); create.mutate(); }} style={{ flex: 1 }} />
              <Button label="Cancel" variant="ghost" onPress={() => setComposing(false)} />
            </View>
          </View>
        ) : <Button label="New issue" icon={<Plus color={colors.accent} size={15} />} variant="ghost" onPress={() => setComposing(true)} />
      ) : null}

      {error ? <ErrorBox message={error} /> : null}
      {active.isPending ? <Loading /> : null}
      {active.isError ? <ErrorBox message={active.error.message} onRetry={() => active.refetch()} /> : null}

      {kind === 'issues' && issues.data?.length === 0 ? <Empty text={`No ${state} issues.`} /> : null}
      {kind === 'issues' && issues.data?.map((issue) => (
        <View key={issue.number} style={styles.card}>
          <Pressable onPress={() => router.push({ pathname: '/issue', params: { owner, name, number: String(issue.number) } })} style={styles.item}>
            {issue.state === 'open' ? <CircleDot color={colors.success} size={16} /> : <CircleCheck color={colors.accent} size={16} />}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.title}>{issue.title}</Text>
              <Text style={styles.meta}>#{issue.number} · {issue.user?.login ?? 'unknown'} · {formatRelativeDate(issue.created_at)}</Text>
            </View>
            {issue.comments > 0 ? <View style={styles.comments}><MessageSquare color={colors.subtle} size={12} /><Text style={styles.meta}>{issue.comments}</Text></View> : null}
          </Pressable>
          {canWrite ? (
            <Button
              label={issue.state === 'open' ? 'Close issue' : 'Reopen issue'} variant="ghost"
              busy={toggle.isPending && toggle.variables?.number === issue.number}
              onPress={() => toggle.mutate({ number: issue.number, next: issue.state === 'open' ? 'closed' : 'open' })}
              style={{ minHeight: 36 }}
            />
          ) : null}
        </View>
      ))}

      {kind === 'pulls' && pulls.data?.length === 0 ? <Empty text={`No ${state} pull requests.`} /> : null}
      {kind === 'pulls' && pulls.data?.map((pr) => (
        <Pressable key={pr.number} onPress={() => router.push({ pathname: '/pull', params: { owner, name, number: String(pr.number) } })} style={[styles.card, styles.item]}>
          <GitPullRequest color={pr.merged_at ? '#B38CFF' : pr.state === 'open' ? colors.success : colors.danger} size={16} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title}>{pr.title}</Text>
            <Text style={styles.meta}>#{pr.number} · {pr.head.ref} → {pr.base.ref} · {pr.merged_at ? 'merged' : pr.draft ? 'draft' : pr.state}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={styles.meta}>Tap a pull request to review changes, merge or close it.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { color: colors.text, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  meta: { color: colors.subtle, fontSize: 9 },
  comments: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
