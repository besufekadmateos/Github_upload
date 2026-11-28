import { ActivityIndicator, Image, Linking, Pressable, Text, View, StyleSheet } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowUpRight, CalendarDays, Code2, GitBranch, GitFork, Globe2, HardDrive, LockKeyhole, RefreshCw, Star } from 'lucide-react-native';
import { Screen } from '../../../src/components/Screen';
import { SectionTitle } from '../../../src/components/SectionTitle';
import { SurfaceCard } from '../../../src/components/SurfaceCard';
import { colors } from '../../../src/theme/colors';
import { formatBytesFromKb, formatRelativeDate, getRepository, getRepositoryLanguages } from '../../../src/services/githubApi';
import { useAuthStore } from '../../../src/store/authStore';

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
        <Text style={styles.footer}>DETAILS PROVIDED BY THE GITHUB REST API</Text>
      </> : null}
    </Screen>
  );
}

function InfoRow({ icon, label, value, last = false }: { icon: React.ReactNode; label: string; value: string; last?: boolean }) {
  return <View style={[styles.infoRow, !last && styles.infoDivider]}><View style={styles.infoIcon}>{icon}</View><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 55, alignItems: 'center', gap: 12 }, muted: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  errorCard: { alignItems: 'center', gap: 12 }, title: { color: colors.text, fontSize: 15, fontWeight: '800' },
  secondaryButton: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.surfaceRaised, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }, secondaryText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 15, padding: 12 }, avatar: { width: 38, height: 38, borderRadius: 12 }, ownerName: { color: colors.text, fontSize: 11, fontWeight: '800' }, visibility: { flexDirection: 'row', alignItems: 'center', gap: 5 }, visibilityText: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  openButton: { minHeight: 44, backgroundColor: '#B4BEFF', borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, openButtonText: { color: '#11182D', fontSize: 11, fontWeight: '900' },
  statsGrid: { flexDirection: 'row', gap: 9 }, stat: { flex: 1, alignItems: 'center', gap: 5, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 13 }, statIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }, statValue: { color: colors.text, fontSize: 17, fontWeight: '900' }, statLabel: { color: colors.subtle, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  infoCard: { paddingVertical: 5, gap: 0 }, infoRow: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 9 }, infoDivider: { borderBottomWidth: 1, borderBottomColor: colors.border }, infoIcon: { width: 27, alignItems: 'center' }, infoLabel: { flex: 1, color: colors.muted, fontSize: 10 }, infoValue: { color: colors.text, fontSize: 10, fontWeight: '700', maxWidth: '48%', textAlign: 'right' },
  languageRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }, languageName: { color: colors.text, fontSize: 10, fontWeight: '700' }, languageBytes: { color: colors.muted, fontSize: 9 }, topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, topic: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 }, topicText: { color: colors.accent, fontSize: 9, fontWeight: '700' }, footer: { color: colors.subtle, textAlign: 'center', fontSize: 8, letterSpacing: 0.7 }
});
