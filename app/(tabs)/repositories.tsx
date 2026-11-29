import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View, StyleSheet } from 'react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Github, Search, Plus, LockKeyhole, Globe2, GitFork, Star, RefreshCw, ChevronRight, AlertCircle, Heart } from 'lucide-react-native';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { EmptyState } from '../../src/components/EmptyState';
import { colors } from '../../src/theme/colors';
import { getAuthenticatedRepositories, formatRelativeDate } from '../../src/services/githubApi';
import { useAuthStore } from '../../src/store/authStore';
import { usePrefsStore, RepoSort } from '../../src/store/prefsStore';

 type Filter = 'all' | 'favorites' | 'private' | 'public' | 'forks';

export default function Repositories() {
  const token = useAuthStore((state) => state.accessToken);
  const isConnected = useAuthStore((state) => state.isConnected);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const queryClient = useQueryClient();
  const favorites = usePrefsStore((state) => state.favorites);
  const toggleFavorite = usePrefsStore((state) => state.toggleFavorite);
  const sort = usePrefsStore((state) => state.sort);
  const setSort = usePrefsStore((state) => state.setSort);

  const repositoriesQuery = useInfiniteQuery({
    queryKey: ['github-repositories', token],
    enabled: Boolean(token && isConnected),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => getAuthenticatedRepositories(token as string, pageParam, 30),
    getNextPageParam: (lastPage, allPages) => lastPage.hasNextPage ? allPages.length + 1 : undefined,
    staleTime: 60_000
  });

  const repositories = useMemo(() => repositoriesQuery.data?.pages.flatMap((page) => page.items) ?? [], [repositoriesQuery.data]);
  const filtered = useMemo(() => {
    const list = repositories.filter((repo) => {
      const matchesQuery = `${repo.name} ${repo.full_name} ${repo.description ?? ''} ${repo.language ?? ''} ${(repo.topics ?? []).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase());
      const matchesFilter = filter === 'all' || (filter === 'private' ? repo.private : filter === 'public' ? !repo.private : filter === 'forks' ? repo.fork : favorites.includes(repo.full_name));
      return matchesQuery && matchesFilter;
    });
    const sorters: Record<RepoSort, (a: typeof list[number], b: typeof list[number]) => number> = {
      updated: (a, b) => new Date(b.pushed_at || b.updated_at).getTime() - new Date(a.pushed_at || a.updated_at).getTime(),
      name: (a, b) => a.name.localeCompare(b.name),
      stars: (a, b) => b.stargazers_count - a.stargazers_count
    };
    return [...list].sort((a, b) => {
      const fa = favorites.includes(a.full_name) ? 0 : 1;
      const fb = favorites.includes(b.full_name) ? 0 : 1;
      return fa - fb || sorters[sort](a, b);
    });
  }, [repositories, query, filter, favorites, sort]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['github-repositories', token] });

  return (
    <Screen tabScreen>
      <View style={styles.headingRow}>
        <View style={{ flex: 1 }}><SectionTitle title="Repositories" subtitle={isConnected ? 'Your live GitHub repositories.' : 'Connect GitHub to browse your repositories.'} /></View>
        <Pressable onPress={refresh} disabled={!isConnected || repositoriesQuery.isFetching} style={styles.iconButton}>
          {repositoriesQuery.isFetching && !repositoriesQuery.isFetchingNextPage ? <ActivityIndicator color={colors.accent} size="small" /> : <RefreshCw color={colors.accent} size={18} />}
        </Pressable>
        <Pressable onPress={() => router.push('/repository/create')} disabled={!isConnected} style={[styles.addButton, !isConnected && styles.disabled]}>
          <Plus color="#11182D" size={18} />
        </Pressable>
      </View>

      {!isConnected ? (
        <EmptyState icon={<Github color={colors.muted} size={25} />} title="Connect your GitHub account" description="Open Settings and connect GitHub to load your real repositories." />
      ) : (
        <>
          <View style={styles.searchBox}>
            <Search color={colors.subtle} size={18} />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search name, description, language..." placeholderTextColor={colors.subtle} style={styles.searchInput} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            {(['all', 'favorites', 'private', 'public', 'forks'] as const).map((item) => (
              <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}>
                <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item[0].toUpperCase() + item.slice(1)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.sortRow}>
            <Text style={styles.countText}>SORT</Text>
            {(['updated', 'name', 'stars'] as const).map((item) => (
              <Pressable key={item} onPress={() => setSort(item)} style={[styles.filter, sort === item && styles.filterActive]}><Text style={[styles.filterText, sort === item && styles.filterTextActive]}>{item === 'updated' ? 'Recent' : item === 'name' ? 'Name' : 'Stars'}</Text></Pressable>
            ))}
            <View style={styles.countPill}><Text style={styles.countText}>{filtered.length}{repositoriesQuery.hasNextPage ? '+' : ''} repos</Text></View>
          </View>

          {repositoriesQuery.isPending ? (
            <View style={styles.loading}><ActivityIndicator color={colors.accent} size="large" /><Text style={styles.loadingText}>Loading your GitHub repositories…</Text></View>
          ) : repositoriesQuery.isError ? (
            <View style={styles.errorCard}><AlertCircle color={colors.danger} size={20} /><Text style={styles.errorTitle}>Could not load repositories</Text><Text style={styles.errorText}>{repositoriesQuery.error.message}</Text><Pressable onPress={() => repositoriesQuery.refetch()} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<Search color={colors.muted} size={24} />} title={repositories.length === 0 ? 'No repositories found' : 'No matching repositories'} description={repositories.length === 0 ? 'Create your first repository to get started.' : 'Try another search or change the visibility filter.'} />
          ) : (
            <>
              {filtered.map((repo) => (
                <Pressable key={repo.id} onPress={() => router.push({ pathname: '/repository/[owner]/[name]', params: { owner: repo.owner.login, name: repo.name } })} style={({ pressed }) => [styles.repoCard, pressed && styles.pressed]}>
                  <View style={styles.repoTop}>
                    {repo.owner.avatar_url ? <Image source={{ uri: repo.owner.avatar_url }} style={styles.avatar} /> : <View style={styles.repoIcon}><Github color={colors.accent} size={18} /></View>}
                    <View style={{ flex: 1, gap: 3 }}><Text style={styles.repoName}>{repo.name}</Text><Text style={styles.repoOwner}>{repo.owner.login} · Updated {formatRelativeDate(repo.updated_at)}</Text></View>
                    <Pressable onPress={() => toggleFavorite(repo.full_name)} hitSlop={10}><Heart color={favorites.includes(repo.full_name) ? colors.danger : colors.subtle} fill={favorites.includes(repo.full_name) ? colors.danger : 'none'} size={17} /></Pressable><ChevronRight color={colors.subtle} size={18} />
                  </View>
                  <Text style={styles.repoDescription} numberOfLines={2}>{repo.description || 'No description provided.'}</Text>
                  <View style={styles.repoMeta}>
                    <View style={styles.metaItem}>{repo.private ? <LockKeyhole color={colors.muted} size={12} /> : <Globe2 color={colors.muted} size={12} />}<Text style={styles.metaText}>{repo.private ? 'Private' : 'Public'}</Text></View>
                    {repo.fork ? <Text style={styles.metaText}>Fork</Text> : null}
                    {repo.archived ? <Text style={[styles.metaText, { color: colors.warning }]}>Archived</Text> : null}
                    {repo.language ? <View style={styles.metaItem}><View style={styles.languageDot} /><Text style={styles.metaText}>{repo.language}</Text></View> : null}
                    <View style={styles.metaItem}><Star color={colors.warning} size={12} /><Text style={styles.metaText}>{repo.stargazers_count}</Text></View>
                    <View style={styles.metaItem}><GitFork color={colors.muted} size={12} /><Text style={styles.metaText}>{repo.forks_count}</Text></View>
                  </View>
                </Pressable>
              ))}
              {repositoriesQuery.hasNextPage ? <Pressable onPress={() => repositoriesQuery.fetchNextPage()} disabled={repositoriesQuery.isFetchingNextPage} style={styles.loadMore}>{repositoriesQuery.isFetchingNextPage ? <ActivityIndicator color="#11182D" size="small" /> : <Text style={styles.loadMoreText}>Load more repositories</Text>}</Pressable> : null}
            </>
          )}
        </>
      )}
      <Text style={styles.footer}>LIVE DATA FROM THE GITHUB REST API · V0.9.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconButton: { width: 40, height: 40, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  addButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#B4BEFF', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  searchBox: { height: 48, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchInput: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  filter: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 30, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterActive: { backgroundColor: '#28345D', borderColor: '#586AAB' },
  filterText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  filterTextActive: { color: '#E1E5FF' },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  countPill: { marginLeft: 'auto', paddingHorizontal: 9, paddingVertical: 7, backgroundColor: colors.surfaceRaised, borderRadius: 20 },
  countText: { color: colors.subtle, fontSize: 9, fontWeight: '800' },
  repoCard: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 17, padding: 14, gap: 11 },
  pressed: { opacity: 0.75 },
  repoTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.surfaceRaised },
  repoIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  repoName: { color: colors.text, fontSize: 12, fontWeight: '800' },
  repoOwner: { color: colors.subtle, fontSize: 9 },
  repoDescription: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  repoMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: colors.muted, fontSize: 9 },
  languageDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: colors.accent },
  loading: { alignItems: 'center', justifyContent: 'center', paddingVertical: 45, gap: 12 },
  loadingText: { color: colors.muted, fontSize: 11 },
  errorCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: '#663443', borderRadius: 16, padding: 18, alignItems: 'center', gap: 10 },
  errorTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  errorText: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: 'center' },
  retryButton: { backgroundColor: colors.surfaceRaised, borderRadius: 10, paddingHorizontal: 17, paddingVertical: 10 },
  retryText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  loadMore: { minHeight: 44, backgroundColor: '#B4BEFF', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { color: '#11182D', fontSize: 11, fontWeight: '900' },
  footer: { color: colors.subtle, fontSize: 8, fontWeight: '800', textAlign: 'center', letterSpacing: 0.8 }
});
