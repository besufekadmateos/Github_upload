import { Text, View, StyleSheet, Pressable } from 'react-native';
import {
  ArrowRight, ArrowUpRight, GitBranch, Github, FolderOpen,
  Plus, FileUp, Layers, Bell, Star, FileText, UploadCloud, Clock3, CircleCheck, Sparkles
} from 'lucide-react-native';
import { router } from 'expo-router';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { SurfaceCard } from '../../src/components/SurfaceCard';
import { colors } from '../../src/theme/colors';
import { useAuthStore } from '../../src/store/authStore';
import { usePrefsStore } from '../../src/store/prefsStore';
import { useQuery } from '@tanstack/react-query';
import { getAuthenticatedRepositories } from '../../src/services/githubApi';

function Metric({
  icon,
  value,
  label,
  tint
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  tint: string;
}) {
  return (
    <SurfaceCard style={styles.metric}>
      <View style={[styles.metricIcon, { backgroundColor: `${tint}18` }]}>{icon}</View>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </SurfaceCard>
  );
}

function QuickAction({
  icon,
  title,
  subtitle,
  onPress,
  tint
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
  tint: string;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.quickAction, pressed && { opacity: 0.75 }]}>
      <View style={[styles.quickIcon, { backgroundColor: `${tint}18` }]}>{icon}</View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.quickTitle}>{title}</Text>
        <Text style={styles.quickSub}>{subtitle}</Text>
      </View>
      <ArrowUpRight color={colors.subtle} size={18} />
    </Pressable>
  );
}

export default function Dashboard() {
  const user = useAuthStore((state) => state.user);
  const isConnected = useAuthStore((state) => state.isConnected);
  const token = useAuthStore((state) => state.accessToken);
  const repositoriesQuery = useQuery({
    queryKey: ['github-dashboard-repositories', token],
    enabled: Boolean(token && isConnected),
    queryFn: () => getAuthenticatedRepositories(token as string, 1, 100),
    staleTime: 60_000
  });
  const favorites = usePrefsStore((state) => state.favorites);
  const recentRepos = usePrefsStore((state) => state.recentRepos);
  const history = usePrefsStore((state) => state.history);
  const openRepo = (fullName: string) => { const [owner, repo] = fullName.split('/'); router.push({ pathname: '/repository/[owner]/[name]', params: { owner, name: repo } }); };
  const repositoryCount = repositoriesQuery.data ? `${repositoriesQuery.data.items.length}${repositoriesQuery.data.hasNextPage ? '+' : ''}` : (repositoriesQuery.isPending && isConnected ? '…' : '—');
  return (
    <Screen tabScreen>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}><Github color="#FFFFFF" size={21} /></View>
          <Text style={styles.brand}>GitHub <Text style={styles.brandLight}>Manager</Text></Text>
        </View>
        <View style={styles.avatar}><Text style={styles.avatarText}>{isConnected ? (user?.login?.slice(0, 2).toUpperCase() || 'GH') : 'GM'}</Text></View>
      </View>

      <View style={styles.greeting}>
        <Text style={styles.eyebrow}>YOUR DEVELOPER WORKSPACE</Text>
        <Text style={styles.heading}>Build. Commit. Ship.</Text>
        <Text style={styles.subheading}>Keep your projects and repositories in sync.</Text>
      </View>

      <View style={styles.hero}>
        <View style={styles.heroGlow} />
        <View style={styles.heroTop}>
          <View style={styles.readyPill}><View style={styles.readyDot} /><Text style={styles.readyText}>{isConnected ? `CONNECTED · @${user?.login}` : 'WORKSPACE READY'}</Text></View>
          <Sparkles color="#D5DCFF" size={20} />
        </View>
        <Text style={styles.heroTitle}>Your GitHub workflow, simplified.</Text>
        <Text style={styles.heroDescription}>Choose a project folder, select a destination repository, and publish your changes from one place.</Text>
        <Pressable onPress={() => router.push('/upload')} style={({ pressed }) => [styles.heroButton, pressed && { opacity: 0.8 }]}>
          <UploadCloud color="#11182D" size={17} />
          <Text style={styles.heroButtonText}>Prepare an upload</Text>
          <ArrowRight color="#11182D" size={17} />
        </Pressable>
      </View>

      <View style={styles.sectionHeader}>
        <SectionTitle title="Workspace overview" subtitle={isConnected ? `Connected as @${user?.login}. Your repository data is synced from GitHub.` : 'Live metrics will appear after connecting GitHub.'} />
      </View>
      <View style={styles.metrics}>
        <Metric icon={<Github color={colors.accent} size={18} />} value={repositoryCount} label="Repositories" tint={colors.accent} />
        <Metric icon={<FolderOpen color={colors.success} size={18} />} value={String(favorites.length)} label="Favorites" tint={colors.success} />
        <Metric icon={<GitBranch color={colors.warning} size={18} />} value={String(history.length)} label="Uploads" tint={colors.warning} />
      </View>

      {favorites.length || recentRepos.length ? (
        <>
          <SectionTitle title={favorites.length ? 'Favorites & recent' : 'Recent repositories'} subtitle="Jump back into a repository." />
          <View style={styles.actions}>
            {[...favorites, ...recentRepos.filter((item) => !favorites.includes(item))].slice(0, 5).map((fullName) => (
              <QuickAction key={fullName} icon={<Github color={colors.accent} size={19} />} title={fullName.split('/')[1]} subtitle={`${fullName.split('/')[0]}${favorites.includes(fullName) ? ' · favorite' : ''}`} onPress={() => openRepo(fullName)} tint={colors.accent} />
            ))}
          </View>
        </>
      ) : null}

      <SectionTitle title="Quick actions" subtitle="Jump straight into your workflow." />
      <View style={styles.actions}>
        <QuickAction icon={<Github color={colors.accent} size={19} />} title="Browse repositories" subtitle="Find and manage your GitHub repos" onPress={() => router.push('/repositories')} tint={colors.accent} />
        <QuickAction icon={<FolderOpen color={colors.success} size={19} />} title="Local project library" subtitle="Choose a project from your device" onPress={() => router.push('/projects')} tint={colors.success} />
        <QuickAction icon={<FileText color={colors.accent} size={19} />} title="Gists" subtitle="Notes and code snippets" onPress={() => router.push('/gists')} tint={colors.accent} />
        <QuickAction icon={<Bell color={colors.warning} size={19} />} title="Notifications" subtitle="Mentions, reviews and activity" onPress={() => router.push('/notifications')} tint={colors.warning} />
        <QuickAction icon={<Star color={colors.warning} size={19} />} title="Starred" subtitle="Repositories you starred" onPress={() => router.push('/starred')} tint={colors.warning} />
        <QuickAction icon={<Layers color={colors.success} size={19} />} title="Upload ZIP versions" subtitle="Several ZIPs, uploaded in order" onPress={() => router.push('/upload-versions')} tint={colors.success} />
        <QuickAction icon={<FileUp color={colors.accent} size={19} />} title="Upload a single file" subtitle="Pick a file and choose its path" onPress={() => router.push('/upload-file')} tint={colors.accent} />
        <QuickAction icon={<Plus color={colors.warning} size={19} />} title="New upload" subtitle="Start preparing files for a commit" onPress={() => router.push('/upload')} tint={colors.warning} />
      </View>

      <View style={styles.activityHeader}>
        <SectionTitle title="Recent activity" subtitle="Your latest workspace events." />
        <Clock3 color={colors.subtle} size={17} />
      </View>
      {history.length === 0 ? (
        <SurfaceCard style={styles.activity}>
          <View style={styles.activityIcon}><CircleCheck color={colors.success} size={18} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.activityTitle}>No uploads yet</Text>
            <Text style={styles.activityText}>Upload a folder or ZIP and it will be listed here.</Text>
          </View>
        </SurfaceCard>
      ) : history.slice(0, 3).map((item) => (
        <SurfaceCard key={item.id} style={styles.activity}>
          <View style={styles.activityIcon}><CircleCheck color={item.failed ? colors.warning : colors.success} size={18} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.activityTitle} numberOfLines={1}>{item.repo} · {item.branch}</Text>
            <Text style={styles.activityText} numberOfLines={1}>{item.message} — {item.uploaded} file(s){item.failed ? `, ${item.failed} failed` : ''}</Text>
          </View>
          <Text style={styles.activityTime}>{new Date(item.at).toLocaleDateString()}</Text>
        </SurfaceCard>
      ))}
      {history.length ? <Pressable onPress={() => router.push('/history')}><Text style={styles.allLink}>View all upload history</Text></Pressable> : null}
      <Text style={styles.footer}>GITHUB MANAGER  •  VERSION 0.9.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#202D45', alignItems: 'center', justifyContent: 'center' },
  brand: { color: colors.text, fontSize: 15, fontWeight: '900', letterSpacing: -0.3 },
  brandLight: { color: colors.muted, fontWeight: '600' },
  avatar: { width: 36, height: 36, borderRadius: 13, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontSize: 11, fontWeight: '900' },
  greeting: { gap: 5, marginTop: 5 },
  eyebrow: { color: colors.accent, fontSize: 9, fontWeight: '900', letterSpacing: 1.7 },
  heading: { color: colors.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.8, marginTop: 2 },
  subheading: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  hero: { overflow: 'hidden', backgroundColor: '#1A2850', borderRadius: 23, padding: 19, borderWidth: 1, borderColor: '#344675', gap: 12 },
  heroGlow: { position: 'absolute', width: 170, height: 170, borderRadius: 100, backgroundColor: '#566AC4', opacity: 0.14, right: -55, top: -75 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  readyPill: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#2B3B69', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 30 },
  readyDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: colors.success },
  readyText: { color: '#D9E0FF', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: '#FFFFFF', fontSize: 25, lineHeight: 30, fontWeight: '900', letterSpacing: -0.5, maxWidth: 270 },
  heroDescription: { color: '#C3CDE9', fontSize: 12, lineHeight: 19 },
  heroButton: { marginTop: 4, backgroundColor: '#B4BEFF', borderRadius: 13, paddingVertical: 13, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  heroButtonText: { color: '#11182D', fontSize: 12, fontWeight: '900' },
  sectionHeader: { marginTop: 1 },
  metrics: { flexDirection: 'row', gap: 9 },
  metric: { flex: 1, padding: 11, gap: 7, minHeight: 112 },
  metricIcon: { width: 31, height: 31, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: '900' },
  metricLabel: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  actions: { gap: 9 },
  quickAction: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  quickIcon: { width: 39, height: 39, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  quickSub: { color: colors.muted, fontSize: 10 },
  activityHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activity: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, padding: 13 },
  activityIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#15372F', alignItems: 'center', justifyContent: 'center' },
  activityTitle: { color: colors.text, fontSize: 11, fontWeight: '800' },
  activityText: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  activityTime: { color: colors.subtle, fontSize: 8, fontWeight: '900' },
  allLink: { color: colors.accent, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  footer: { color: colors.subtle, fontSize: 9, fontWeight: '700', textAlign: 'center', letterSpacing: 1.1, marginTop: 1 }
});
