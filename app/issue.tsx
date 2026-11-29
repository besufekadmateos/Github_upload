import { Linking, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleDot, ExternalLink } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { CommentsSection } from '../src/components/CommentsSection';
import { Button, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { getIssue, setIssueState } from '../src/services/repoService';
import { formatRelativeDate } from '../src/services/githubApi';

export default function IssueScreen() {
  const { owner, name, number } = useLocalSearchParams<{ owner: string; name: string; number: string }>();
  const n = Number(number);
  const token = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const key = ['repo-issue', owner, name, n];
  const issue = useQuery({ queryKey: key, enabled: Boolean(token && owner && name && n), queryFn: () => getIssue(token as string, owner, name, n) });
  const toggle = useMutation({
    mutationFn: (next: 'open' | 'closed') => setIssueState(token as string, owner, name, n, next),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: key }); await queryClient.invalidateQueries({ queryKey: ['repo-issues', owner, name] }); }
  });
  const i = issue.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: `Issue #${number}`, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      {issue.isPending ? <Loading text="Loading issue…" /> : null}
      {issue.isError ? <ErrorBox message={issue.error.message} onRetry={() => issue.refetch()} /> : null}
      {i ? (
        <>
          <View style={styles.card}>
            <View style={styles.row}>
              {i.state === 'open' ? <CircleDot color={colors.success} size={18} /> : <CircleCheck color={colors.accent} size={18} />}
              <Text style={styles.title} selectable>{i.title}</Text>
            </View>
            <Text style={styles.meta}>{i.state} · opened by {i.user?.login ?? 'unknown'} {formatRelativeDate(i.created_at)}</Text>
            {i.body ? <Text style={styles.body} selectable>{i.body}</Text> : <Text style={styles.meta}>No description provided.</Text>}
          </View>
          {token ? <CommentsSection token={token} owner={owner} name={name} number={n} /> : null}
          <Button label={i.state === 'open' ? 'Close issue' : 'Reopen issue'} variant="ghost" busy={toggle.isPending} onPress={() => toggle.mutate(i.state === 'open' ? 'closed' : 'open')} />
          <Button label="Open on GitHub" variant="ghost" icon={<ExternalLink color={colors.accent} size={15} />} onPress={() => Linking.openURL(i.html_url)} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 19 },
  meta: { color: colors.subtle, fontSize: 10 },
  body: { color: colors.muted, fontSize: 11, lineHeight: 17 }
});
