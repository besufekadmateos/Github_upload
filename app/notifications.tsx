import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, CircleDot, GitCommit, GitPullRequest, Tag } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { Button, Chip, Empty, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { NotificationItem, listNotifications, markAllNotificationsRead, markNotificationRead } from '../src/services/repoService';
import { formatRelativeDate } from '../src/services/githubApi';

function open(item: NotificationItem) {
  const [owner, name] = item.repository.full_name.split('/');
  const match = item.subject.url?.match(/\/(issues|pulls|commits)\/([^/]+)$/);
  if (match?.[1] === 'issues') router.push({ pathname: '/issue', params: { owner, name, number: match[2] } });
  else if (match?.[1] === 'pulls') router.push({ pathname: '/pull', params: { owner, name, number: match[2] } });
  else if (match?.[1] === 'commits') router.push({ pathname: '/commit', params: { owner, name, sha: match[2] } });
  else router.push({ pathname: '/repository/[owner]/[name]', params: { owner, name } });
}

const iconFor = (type: string) => type === 'PullRequest' ? <GitPullRequest color={colors.success} size={17} /> : type === 'Commit' ? <GitCommit color={colors.accent} size={17} /> : type === 'Release' ? <Tag color={colors.warning} size={17} /> : <CircleDot color={colors.accent} size={17} />;

export default function NotificationsScreen() {
  const token = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const query = useQuery({ queryKey: ['notifications', all], enabled: Boolean(token), queryFn: () => listNotifications(token as string, all) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const readOne = useMutation({ mutationFn: (id: string) => markNotificationRead(token as string, id), onSuccess: refresh, onError: (e) => setError(e instanceof Error ? e.message : 'Could not update.') });
  const readAll = useMutation({ mutationFn: () => markAllNotificationsRead(token as string), onSuccess: refresh, onError: (e) => setError(e instanceof Error ? e.message : 'Could not update.') });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Notifications', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Notifications" subtitle="Mentions, reviews and activity on your repositories." />
      <View style={styles.row}>
        <Chip label="Unread" active={!all} onPress={() => setAll(false)} />
        <Chip label="All" active={all} onPress={() => setAll(true)} />
        <View style={{ flex: 1 }} />
        <Button label="Mark all read" variant="ghost" icon={<CheckCheck color={colors.accent} size={14} />} busy={readAll.isPending} onPress={() => { setError(''); readAll.mutate(); }} style={{ minHeight: 38 }} />
      </View>
      {error ? <ErrorBox message={error} /> : null}
      {query.isPending ? <Loading text="Loading notifications…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.data?.length === 0 ? <Empty text={all ? 'No notifications.' : "You're all caught up."} /> : null}
      {query.data?.map((item) => (
        <Pressable key={item.id} onPress={() => { if (item.unread) readOne.mutate(item.id); open(item); }} style={[styles.card, item.unread && styles.unread]}>
          {iconFor(item.subject.type)}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title} numberOfLines={2}>{item.subject.title}</Text>
            <Text style={styles.meta}>{item.repository.full_name} · {item.reason.replace(/_/g, ' ')} · {formatRelativeDate(item.updated_at)}</Text>
          </View>
          {item.unread ? <View style={styles.dot} /> : <Bell color={colors.subtle} size={13} />}
        </Pressable>
      ))}
      <Pressable onPress={() => Linking.openURL('https://github.com/notifications')}><Text style={styles.link}>Open full inbox on GitHub</Text></Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13 },
  unread: { borderColor: '#4A5A99', backgroundColor: '#161E36' },
  title: { color: colors.text, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  meta: { color: colors.subtle, fontSize: 9 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  link: { color: colors.accent, fontSize: 10, fontWeight: '800', textAlign: 'center' }
});
