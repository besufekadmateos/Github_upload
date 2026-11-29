import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Search, Star } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { Empty, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { listStarred } from '../src/services/repoService';

export default function StarredScreen() {
  const token = useAuthStore((s) => s.accessToken);
  const [q, setQ] = useState('');
  const query = useQuery({ queryKey: ['starred'], enabled: Boolean(token), queryFn: () => listStarred(token as string) });
  const items = useMemo(() => (query.data ?? []).filter((r) => `${r.full_name} ${r.description ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())), [query.data, q]);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Starred', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Starred repositories" subtitle="Repositories you starred (latest 100)." />
      <View style={styles.search}><Search color={colors.subtle} size={16} /><TextInput value={q} onChangeText={setQ} placeholder="Filter starred…" placeholderTextColor={colors.subtle} autoCapitalize="none" style={styles.input} /></View>
      {query.isPending ? <Loading text="Loading starred…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.isSuccess && items.length === 0 ? <Empty text="Nothing here." /> : null}
      {items.map((repo) => (
        <Pressable key={repo.id} onPress={() => router.push({ pathname: '/repository/[owner]/[name]', params: { owner: repo.owner.login, name: repo.name } })} style={styles.card}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title} numberOfLines={1}>{repo.full_name}</Text>
            {repo.description ? <Text style={styles.meta} numberOfLines={2}>{repo.description}</Text> : null}
            <Text style={styles.meta}>{repo.language ?? 'No language'} · ★ {repo.stargazers_count}</Text>
          </View>
          <Star color={colors.warning} fill={colors.warning} size={16} />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13 },
  title: { color: colors.text, fontSize: 12, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 10, lineHeight: 15 }
});
