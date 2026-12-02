import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, Share, Text, View, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack, router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowUpRight, CalendarDays, Code2, GitBranch, GitFork, Globe2, HardDrive, LockKeyhole, RefreshCw, Star, Share2, UploadCloud, Heart, Archive, Download } from 'lucide-react-native';
import { Screen } from '../../../src/components/Screen';
import { SectionTitle } from '../../../src/components/SectionTitle';
import { SurfaceCard } from '../../../src/components/SurfaceCard';
import { colors } from '../../../src/theme/colors';
import { formatBytesFromKb, formatRelativeDate, getRepository, getRepositoryLanguages } from '../../../src/services/githubApi';
import { useAuthStore } from '../../../src/store/authStore';
import { usePrefsStore } from '../../../src/store/prefsStore';
import { Chip } from '../../../src/components/ui';
import { FilesTab } from '../../../src/components/repo/FilesTab';
import { BranchesTab, CommitsTab } from '../../../src/components/repo/CommitsBranchesTabs';
import { IssuesTab } from '../../../src/components/repo/IssuesTab';
import { SettingsTab } from '../../../src/components/repo/SettingsTab';
import { SearchTab } from '../../../src/components/repo/SearchTab';
import { ReleasesTab } from '../../../src/components/repo/ReleasesTab';
import { ActionsTab } from '../../../src/components/repo/ActionsTab';
import { AccessTab } from '../../../src/components/repo/AccessTab';
import { isStarred, listBranches, setStarred, forkRepository } from '../../../src/services/repoService';
import { useRepoDownload } from '../../../src/components/repo/useDownload';
import { InsightsCard } from '../../../src/components/repo/InsightsCard';

type TabKey = 'overview' | 'files' | 'search' | 'commits' | 'branches' | 'issues' | 'actions' | 'releases' | 'access' | 'settings';
const TABS: Array<[TabKey, string]> = [['overview', 'Overview'], ['files', 'Files'], ['search', 'Search'], ['commits', 'Commits'], ['branches', 'Branches'], ['issues', 'Issues & PRs'], ['actions', 'Actions'], ['releases', 'Releases'], ['access', 'Access'], ['settings', 'Settings']];

function formatLanguageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return <View style={styles.stat}><View style={styles.statIcon}>{icon}</View><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

export default function RepositoryDetail() {
  const { owner, name } = useLocalSearchParams<{ owner: string; name: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const repoQuery = useQuery({ queryKey: ['github-repository', token, owner, name], enabled: Boolean(token && owner && name), queryFn: () => getRepository(token as string, owner, name) });
  const languagesQuery = useQuery({ queryKey: ['github-repository-languages', token, owner, name], enabled: Boolean(token && owner && name && repoQuery.isSuccess), queryFn: () => getRepositoryLanguages(token as string, owner, name) });
  const repo = repoQuery.data;
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('overview');
  const [branch, setBranch] = useState('');
  const [openPath, setOpenPath] = useState<string | null>(null);
  const me = useAuthStore((state) => state.user?.login);
  const download = useRepoDownload(token ?? null, owner, name);
  const favorites = usePrefsStore((state) => state.favorites);
  const toggleFavorite = usePrefsStore((state) => state.toggleFavorite);
  const touchRecent = usePrefsStore((state) => state.touchRecent);
  const activeBranch = branch || repo?.default_branch || '';
  const canWrite = Boolean(repo?.permissions?.push) && !repo?.archived;
  const branchesQuery = useQuery({ queryKey: ['repo-branches', owner, name], enabled: Boolean(token && repo), queryFn: () => listBranches(token as string, owner, name) });
  const starredQuery = useQuery({ queryKey: ['repo-starred', owner, name], enabled: Boolean(token && repo), queryFn: () => isStarred(token as string, owner, name) });
  const starMutation = useMutation({
    mutationFn: (next: boolean) => setStarred(token as string, owner, name, next),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['repo-starred', owner, name] }); await queryClient.invalidateQueries({ queryKey: ['github-repository', token, owner, name] }); }
  });
  const forkMutation = useMutation({
    mutationFn: () => forkRepository(token as string, owner, name),
    onSuccess: (fork) => {
      void queryClient.invalidateQueries({ queryKey: ['github-repositories'] });
      Alert.alert('Fork requested', `${fork.owner.login}/${fork.name} is being created. It can take a few seconds to appear.`, [{ text: 'OK', onPress: () => router.replace({ pathname: '/repository/[owner]/[name]', params: { owner: fork.owner.login, name: fork.name } }) }]);
    },
    onError: (e) => Alert.alert('Could not fork', e instanceof Error ? e.message : 'Fork failed.')
  });
  useEffect(() => { if (repo) touchRecent(repo.full_name); }, [repo?.full_name]); // eslint-disable-line react-hooks/exhaustive-deps
  const languageEntries = Object.entries(languagesQuery.data ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <Screen>
      <Stack.Screen options={{ title: repo?.name ?? 'Repository details', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      {repoQuery.isPending ? <View style={styles.loading}><ActivityIndicator color={colors.accent} size="large" /><Text style={styles.muted}>Loading repository details…</Text></View> : null}
      {repoQuery.isError ? <SurfaceCard style={styles.errorCard}><AlertCircle color={colors.danger} size={22} /><Text style={styles.title}>Unable to load repository</Text><Text style={styles.muted}>{repoQuery.error.message}</Text><Pressable onPress={() => repoQuery.refetch()} style={styles.secondaryButton}><RefreshCw color={colors.accent} size={15} /><Text style={styles.secondaryText}>Try again</Text></Pressable></SurfaceCard> : null}
      {repo ? <>
        <View style={styles.ownerRow}>
          {repo.owner.avatar_url ? <Image source={{ uri: repo.owner.avatar_url }} style={styles.avatar} /> : null}
          <View style={{ flex: 1, gap: 3 }}><Text style={styles.ownerName}>{repo.full_name}</Text><Text style={styles.muted}>Owned by {repo.owner.login}</Text></View>
          <View style={styles.visibility}>{repo.private ? <LockKeyhole color={colors.warning} size={13} /> : <Globe2 color={colors.success} size={13} />}<Text style={styles.visibilityText}>{repo.private ? 'Private' : 'Public'}</Text></View>
        </View>
        <SectionTitle title={repo.name} subtitle={repo.description || 'No description provided for this repository.'} />
        <View style={styles.quickRow}>
          <Pressable onPress={() => starMutation.mutate(!starredQuery.data)} disabled={starMutation.isPending || starredQuery.isPending} style={styles.quickBtn}><Star color={starredQuery.data ? colors.warning : colors.muted} fill={starredQuery.data ? colors.warning : 'none'} size={16} /><Text style={styles.quickText}>{starredQuery.data ? 'Starred' : 'Star'}</Text></Pressable>
          <Pressable onPress={() => toggleFavorite(repo.full_name)} style={styles.quickBtn}><Heart color={favorites.includes(repo.full_name) ? colors.danger : colors.muted} fill={favorites.includes(repo.full_name) ? colors.danger : 'none'} size={16} /><Text style={styles.quickText}>{favorites.includes(repo.full_name) ? 'Favorited' : 'Favorite'}</Text></Pressable>
          <Pressable onPress={() => void Share.share({ message: `${repo.full_name}\n${repo.html_url}\nClone: ${repo.clone_url}` })} style={styles.quickBtn}><Share2 color={colors.muted} size={16} /><Text style={styles.quickText}>Share</Text></Pressable>
          <Pressable onPress={() => download.downloadZip(activeBranch)} disabled={download.state.busy} style={styles.quickBtn}><Download color={colors.accent} size={16} /><Text style={styles.quickText}>Download</Text></Pressable>
          {repo.owner.login !== me && !repo.fork ? <Pressable onPress={() => forkMutation.mutate()} disabled={forkMutation.isPending} style={styles.quickBtn}><GitFork color={colors.accent} size={16} /><Text style={styles.quickText}>{forkMutation.isPending ? 'Forking…' : 'Fork'}</Text></Pressable> : null}
          {canWrite ? <Pressable onPress={() => router.push({ pathname: '/upload', params: { repo: repo.full_name } })} style={styles.quickBtn}><UploadCloud color={colors.accent} size={16} /><Text style={styles.quickText}>Upload</Text></Pressable> : null}
        </View>
        {repo.archived ? <View style={styles.archived}><Archive color={colors.warning} size={14} /><Text style={styles.archivedText}>This repository is archived and read-only.</Text></View> : null}
        {download.state.busy || download.state.message || download.state.error ? (
          <View style={[styles.archived, download.state.error ? { backgroundColor: '#351F2A' } : download.state.message ? { backgroundColor: '#12251F' } : null]}>
            <Download color={download.state.error ? colors.danger : download.state.message ? colors.success : colors.accent} size={14} />
            <Text style={[styles.archivedText, { color: download.state.error ? '#FFC4CB' : download.state.message ? colors.success : colors.text }]}>
              {download.state.busy ? `${download.state.label}${download.state.progress > 0 ? ` ${Math.round(download.state.progress * 100)}%` : ''}` : download.state.error || download.state.message}
            </Text>
            {!download.state.busy ? <Pressable onPress={download.dismiss} hitSlop={8}><Text style={styles.archivedText}>✕</Text></Pressable> : null}
          </View>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.filter(([key]) => (key !== 'settings' && key !== 'access') || repo.permissions?.admin).map(([key, label]) => <Chip key={key} label={label} active={tab === key} onPress={() => { if (key === 'files') setOpenPath(null); setTab(key); }} />)}
        </ScrollView>
        {tab !== 'overview' && tab !== 'settings' && tab !== 'issues' && tab !== 'releases' && tab !== 'search' && tab !== 'actions' && tab !== 'access' ? (
          <View style={styles.branchBar}><GitBranch color={colors.accent} size={14} /><Text style={styles.branchText}>Branch:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(branchesQuery.data?.map((b) => b.name) ?? [repo.default_branch]).map((b) => <Chip key={b} label={b} active={b === activeBranch} onPress={() => setBranch(b)} />)}
            </ScrollView>
          </View>
        ) : null}
        {tab === 'overview' ? <>
        <Pressable onPress={() => Linking.openURL(repo.html_url)} style={styles.openButton}><ArrowUpRight color="#11182D" size={17} /><Text style={styles.openButtonText}>Open on GitHub</Text></Pressable>
        <View style={styles.statsGrid}>
          <Stat icon={<Star color={colors.warning} size={16} />} value={String(repo.stargazers_count)} label="STARS" />
          <Stat icon={<GitFork color={colors.accent} size={16} />} value={String(repo.forks_count)} label="FORKS" />
          <Stat icon={<Code2 color={colors.success} size={16} />} value={String(repo.open_issues_count)} label="OPEN ISSUES" />
        </View>
        <SectionTitle title="Repository information" />
        <SurfaceCard style={styles.infoCard}>
          <InfoRow icon={<GitBranch color={colors.accent} size={16} />} label="Default branch" value={repo.default_branch || 'Not set'} />
          <InfoRow icon={<Code2 color={colors.success} size={16} />} label="Primary language" value={repo.language || 'Not specified'} />
          <InfoRow icon={<HardDrive color={colors.warning} size={16} />} label="Repository size" value={formatBytesFromKb(repo.size)} />
          <InfoRow icon={<CalendarDays color={colors.muted} size={16} />} label="Created" value={new Date(repo.created_at).toLocaleDateString()} />
          <InfoRow icon={<RefreshCw color={colors.muted} size={16} />} label="Last updated" value={formatRelativeDate(repo.updated_at)} last />
        </SurfaceCard>
        <SectionTitle title="Languages" subtitle="Code composition reported by GitHub." />
        <SurfaceCard style={styles.infoCard}>
          {languagesQuery.isPending ? <ActivityIndicator color={colors.accent} /> : null}
          {languagesQuery.isError ? <Text style={styles.muted}>Could not load language statistics.</Text> : null}
          {!languagesQuery.isPending && languageEntries.length === 0 ? <Text style={styles.muted}>No language statistics available yet.</Text> : null}
          {languageEntries.map(([language, bytes]) => <View key={language} style={styles.languageRow}><Text style={styles.languageName}>{language}</Text><Text style={styles.languageBytes}>{formatLanguageBytes(bytes)}</Text></View>)}
        </SurfaceCard>
        {repo.topics?.length ? <><SectionTitle title="Topics" /><View style={styles.topics}>{repo.topics.map((topic) => <View key={topic} style={styles.topic}><Text style={styles.topicText}>{topic}</Text></View>)}</View></> : null}
        {token ? <InsightsCard token={token} owner={owner} name={name} /> : null}
        </> : null}
        {tab === 'files' && token ? <FilesTab key={openPath ?? 'root'} initialFile={openPath} onDownloadZip={download.downloadZip} onDownloadFile={download.downloadFile} token={token} owner={owner} name={name} branch={activeBranch} canWrite={canWrite} /> : null}
        {tab === 'search' && token ? <SearchTab token={token} owner={owner} name={name} onOpenFile={(path) => { setBranch(repo.default_branch); setOpenPath(path); setTab('files'); }} /> : null}
        {tab === 'actions' && token ? <ActionsTab token={token} owner={owner} name={name} defaultBranch={repo.default_branch} canWrite={canWrite} /> : null}
        {tab === 'access' && token ? <AccessTab token={token} owner={owner} name={name} me={me} /> : null}
        {tab === 'releases' && token ? <ReleasesTab onDownloadZip={download.downloadZip} token={token} owner={owner} name={name} defaultBranch={repo.default_branch} canWrite={canWrite} /> : null}
        {tab === 'commits' && token ? <CommitsTab token={token} owner={owner} name={name} branch={activeBranch} /> : null}
        {tab === 'branches' && token ? <BranchesTab token={token} owner={owner} name={name} defaultBranch={repo.default_branch} current={activeBranch} canWrite={canWrite} onSelect={(b) => { setBranch(b); setTab('files'); }} /> : null}
        {tab === 'issues' && token ? <IssuesTab token={token} owner={owner} name={name} canWrite={canWrite} /> : null}
        {tab === 'settings' && token ? <SettingsTab token={token} repo={repo} branches={branchesQuery.data?.map((b) => b.name) ?? [repo.default_branch]} /> : null}
        <Text style={styles.footer}>DETAILS PROVIDED BY THE GITHUB REST API</Text>
      </> : null}
    </Screen>
  );
}

function InfoRow({ icon, label, value, last = false }: { icon: React.ReactNode; label: string; value: string; last?: boolean }) {
  return <View style={[styles.infoRow, !last && styles.infoDivider]}><View style={styles.infoIcon}>{icon}</View><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, quickBtn: { flexGrow: 1, flexBasis: '22%', minHeight: 46, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4 }, quickText: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  tabs: { gap: 7, paddingVertical: 2 }, branchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 7 }, branchText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  archived: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#3A2F17', borderRadius: 10, padding: 10 }, archivedText: { color: colors.warning, fontSize: 10, fontWeight: '700' },
  loading: { paddingVertical: 55, alignItems: 'center', gap: 12 }, muted: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  errorCard: { alignItems: 'center', gap: 12 }, title: { color: colors.text, fontSize: 15, fontWeight: '800' },
  secondaryButton: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.surfaceRaised, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }, secondaryText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 15, padding: 12 }, avatar: { width: 38, height: 38, borderRadius: 12 }, ownerName: { color: colors.text, fontSize: 11, fontWeight: '800' }, visibility: { flexDirection: 'row', alignItems: 'center', gap: 5 }, visibilityText: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  openButton: { minHeight: 44, backgroundColor: '#B4BEFF', borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, openButtonText: { color: '#11182D', fontSize: 11, fontWeight: '900' },
  statsGrid: { flexDirection: 'row', gap: 9 }, stat: { flex: 1, alignItems: 'center', gap: 5, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 13 }, statIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }, statValue: { color: colors.text, fontSize: 17, fontWeight: '900' }, statLabel: { color: colors.subtle, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  infoCard: { paddingVertical: 5, gap: 0 }, infoRow: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 9 }, infoDivider: { borderBottomWidth: 1, borderBottomColor: colors.border }, infoIcon: { width: 27, alignItems: 'center' }, infoLabel: { flex: 1, color: colors.muted, fontSize: 10 }, infoValue: { color: colors.text, fontSize: 10, fontWeight: '700', maxWidth: '48%', textAlign: 'right' },
  languageRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }, languageName: { color: colors.text, fontSize: 10, fontWeight: '700' }, languageBytes: { color: colors.muted, fontSize: 9 }, topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, topic: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 }, topicText: { color: colors.accent, fontSize: 9, fontWeight: '700' }, footer: { color: colors.subtle, textAlign: 'center', fontSize: 8, letterSpacing: 0.7 }
});
