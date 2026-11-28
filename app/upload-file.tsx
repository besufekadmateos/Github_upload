import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { CircleCheck, ExternalLink, FileUp, Lock, Search, X } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { Button, Chip, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { usePrefsStore } from '../src/store/prefsStore';
import { listBranches, listUploadableRepositories } from '../src/services/githubService';
import type { GitHubRepository } from '../src/services/githubApi';
import { SINGLE_FILE_MAX_BYTES, getPathInfo, putFileBase64 } from '../src/services/repoService';
import { getPathProblem } from '../src/utils/pathUtils';

type Picked = { uri: string; name: string; size: number };
type Existing = { state: 'checking' } | { state: 'new' } | { state: 'replace'; sha: string } | { state: 'folder' } | { state: 'error'; message: string };

const formatSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;

export default function UploadSingleFile() {
  const token = useAuthStore((s) => s.accessToken);
  const { repo: presetRepo, branch: presetBranch, dir } = useLocalSearchParams<{ repo?: string; branch?: string; dir?: string }>();
  const favorites = usePrefsStore((s) => s.favorites);
  const recent = usePrefsStore((s) => s.recentRepos);
  const addHistory = usePrefsStore((s) => s.addHistory);

  const [picked, setPicked] = useState<Picked | null>(null);
  const [repos, setRepos] = useState<GitHubRepository[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoQuery, setRepoQuery] = useState('');
  const [repo, setRepo] = useState<GitHubRepository | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [branch, setBranch] = useState('');
  const [path, setPath] = useState('');
  const [pathTouched, setPathTouched] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTouched, setMessageTouched] = useState(false);
  const [existing, setExisting] = useState<Existing | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState<{ commitUrl: string | null; htmlUrl: string | null; path: string } | null>(null);

  const cleanDir = (dir ?? '').replace(/^\/+|\/+$/g, '');
  const cleanPath = path.trim().replace(/^\/+/, '');
  const pathProblem = cleanPath ? getPathProblem(cleanPath) : 'Enter the path where the file should be saved.';

  // Load repositories (favorites and recent first) and apply a preset repo.
  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoadingRepos(true);
    listUploadableRepositories(token)
      .then((items) => {
        if (!active) return;
        const list = items.filter((item) => (item as { permissions?: { push?: boolean } }).permissions?.push !== false);
        const rank = (n: string) => (favorites.includes(n) ? 0 : recent.includes(n) ? 1 : 2);
        list.sort((a, b) => rank(a.full_name) - rank(b.full_name));
        setRepos(list);
        if (presetRepo) {
          const match = list.find((item) => item.full_name.toLowerCase() === presetRepo.toLowerCase());
          if (match) void chooseRepo(match, presetBranch);
        }
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : 'Could not load repositories.'))
      .finally(() => active && setLoadingRepos(false));
    return () => { active = false; };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseRepo = async (item: GitHubRepository, wantedBranch?: string) => {
    setRepo(item); setRepoQuery(''); setBranches([]); setBranch(wantedBranch || item.default_branch); setError('');
    try {
      const names = await listBranches(token as string, item.owner.login, item.name);
      setBranches(names);
      if (names.length && !names.includes(wantedBranch || item.default_branch)) setBranch(names.includes(item.default_branch) ? item.default_branch : names[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load branches.');
    }
  };

  // Default target path follows the picked file name until the user edits it.
  useEffect(() => {
    if (picked && !pathTouched) setPath(cleanDir ? `${cleanDir}/${picked.name}` : picked.name);
  }, [picked, pathTouched, cleanDir]);

  // Check whether the target already exists.
  useEffect(() => {
    if (!token || !repo || !branch.trim() || !cleanPath || pathProblem) { setExisting(null); return; }
    let active = true;
    setExisting({ state: 'checking' });
    const timer = setTimeout(() => {
      getPathInfo(token, repo.owner.login, repo.name, cleanPath, branch.trim())
        .then((info) => { if (active) setExisting(info === null ? { state: 'new' } : info.type === 'dir' ? { state: 'folder' } : { state: 'replace', sha: info.sha }); })
        .catch((e) => { if (active) setExisting({ state: 'error', message: e instanceof Error ? e.message : 'Could not check the path.' }); });
    }, 450);
    return () => { active = false; clearTimeout(timer); };
  }, [token, repo, branch, cleanPath, pathProblem]);

  useEffect(() => {
    if (!messageTouched) setMessage(cleanPath ? `${existing?.state === 'replace' ? 'Update' : 'Add'} ${cleanPath}` : '');
  }, [cleanPath, existing, messageTouched]);

  const pick = async () => {
    setError(''); setDone(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: '*/*' });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const info = await FileSystem.getInfoAsync(asset.uri);
      const size = asset.size ?? (info.exists && 'size' in info ? info.size : 0);
      if (size > SINGLE_FILE_MAX_BYTES) { setError(`This file is ${formatSize(size)}. The limit is ${formatSize(SINGLE_FILE_MAX_BYTES)}.`); return; }
      setPathTouched(false); setMessageTouched(false);
      setPicked({ uri: asset.uri, name: asset.name, size });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the file picker.');
    }
  };

  const filteredRepos = useMemo(() => repos.filter((r) => r.full_name.toLowerCase().includes(repoQuery.trim().toLowerCase())).slice(0, 8), [repos, repoQuery]);

  const run = async () => {
    if (!token || !repo || !picked) return;
    setUploading(true); setError('');
    try {
      const base64 = await FileSystem.readAsStringAsync(picked.uri, { encoding: FileSystem.EncodingType.Base64 });
      const result = await putFileBase64(token, repo.owner.login, repo.name, cleanPath, base64, branch.trim(), message.trim(), existing?.state === 'replace' ? existing.sha : undefined);
      setDone({ ...result, path: cleanPath });
      addHistory({ repo: repo.full_name, branch: branch.trim(), message: message.trim(), uploaded: 1, failed: 0, commitUrl: result.commitUrl, repositoryUrl: repo.html_url });
      void FileSystem.deleteAsync(picked.uri, { idempotent: true }).catch(() => undefined);
      setPicked(null); setPathTouched(false); setMessageTouched(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const start = () => {
    const problems: string[] = [];
    if (!picked) problems.push('Choose a file.');
    if (!repo) problems.push('Choose a repository.');
    if (!branch.trim()) problems.push('Enter a branch.');
    if (pathProblem) problems.push(`Target path: ${pathProblem}`);
    if (existing?.state === 'folder') problems.push('That path is an existing folder. Add the file name.');
    if (!message.trim()) problems.push('Enter a commit message.');
    if (problems.length) { Alert.alert('Not ready to upload', problems.join('\n')); return; }
    if (existing?.state === 'replace') {
      Alert.alert('Replace existing file?', `"${cleanPath}" already exists on ${branch.trim()} and will be overwritten with a new commit.`, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: () => void run() }
      ]);
      return;
    }
    void run();
  };

  if (!token) {
    return <Screen><View style={styles.notice}><Lock color={colors.warning} size={20} /><Text style={styles.noticeText}>Connect your GitHub account in Settings before uploading.</Text></View><Button label="Open Settings" onPress={() => router.push('/(tabs)/settings')} /></Screen>;
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Upload a file', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Upload a single file" subtitle="Pick any file, choose where it goes in the repository, and commit it." />

      {done ? (
        <View style={styles.success}>
          <CircleCheck color={colors.success} size={20} />
          <View style={{ flex: 1, gap: 4 }}><Text style={styles.title}>Uploaded {done.path}</Text><Text style={styles.meta}>Committed to {repo?.full_name} · {branch}</Text></View>
          {done.commitUrl ? <Pressable onPress={() => Linking.openURL(done.commitUrl as string)}><ExternalLink color={colors.accent} size={17} /></Pressable> : null}
        </View>
      ) : null}

      <Text style={styles.section}>1 · File</Text>
      <Pressable onPress={() => void pick()} disabled={uploading} style={styles.pickBox}>
        <FileUp color={colors.accent} size={22} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{picked ? picked.name : 'Choose a file'}</Text>
          <Text style={styles.meta}>{picked ? formatSize(picked.size) : 'Any type · up to 25 MB'}</Text>
        </View>
        {picked ? <Pressable onPress={() => { setPicked(null); setPathTouched(false); }} hitSlop={8}><X color={colors.muted} size={16} /></Pressable> : null}
      </Pressable>

      <Text style={styles.section}>2 · Destination</Text>
      {repo ? (
        <View style={styles.pickBox}>
          <View style={{ flex: 1 }}><Text style={styles.title}>{repo.full_name}</Text><Text style={styles.meta}>{repo.private ? 'Private' : 'Public'} repository</Text></View>
          <Pressable onPress={() => { setRepo(null); setBranches([]); setBranch(''); setExisting(null); }} hitSlop={8}><X color={colors.muted} size={16} /></Pressable>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={styles.search}><Search color={colors.subtle} size={16} /><TextInput value={repoQuery} onChangeText={setRepoQuery} placeholder="Search your repositories…" placeholderTextColor={colors.subtle} autoCapitalize="none" style={styles.searchInput} /></View>
          {loadingRepos ? <Loading text="Loading repositories…" /> : filteredRepos.map((item) => (
            <Pressable key={item.id} onPress={() => void chooseRepo(item)} style={styles.repoRow}>
              <Text style={styles.title} numberOfLines={1}>{item.full_name}</Text>
              <Text style={styles.meta}>{favorites.includes(item.full_name) ? 'favorite' : item.private ? 'private' : 'public'}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {repo ? (
        <>
          <Text style={styles.label}>BRANCH</Text>
          {branches.length ? <View style={styles.chips}>{branches.map((b) => <Chip key={b} label={b} active={b === branch} onPress={() => setBranch(b)} />)}</View>
            : <TextInput value={branch} onChangeText={setBranch} autoCapitalize="none" placeholder={repo.default_branch || 'main'} placeholderTextColor={colors.subtle} style={styles.input} />}

          <Text style={styles.label}>PATH IN REPOSITORY (FOLDERS ARE CREATED AUTOMATICALLY)</Text>
          <TextInput value={path} onChangeText={(v) => { setPath(v); setPathTouched(true); }} autoCapitalize="none" autoCorrect={false} placeholder="docs/guide/readme.md" placeholderTextColor={colors.subtle} style={styles.input} />
          {pathProblem && cleanPath ? <Text style={styles.warn}>{pathProblem}</Text> : null}
          {existing?.state === 'checking' ? <Text style={styles.meta}>Checking whether the file exists…</Text> : null}
          {existing?.state === 'new' ? <Text style={styles.ok}>New file — it will be created.</Text> : null}
          {existing?.state === 'replace' ? <Text style={styles.warn}>This file already exists and will be replaced.</Text> : null}
          {existing?.state === 'folder' ? <Text style={styles.warn}>This path is a folder. Add a file name at the end.</Text> : null}
          {existing?.state === 'error' ? <Text style={styles.warn}>{existing.message}</Text> : null}

          <Text style={styles.label}>COMMIT MESSAGE</Text>
          <TextInput value={message} onChangeText={(v) => { setMessage(v); setMessageTouched(true); }} placeholder="Add file" placeholderTextColor={colors.subtle} style={styles.input} />
        </>
      ) : null}

      {error ? <ErrorBox message={error} /> : null}
      <Button label={uploading ? 'Uploading…' : 'Upload file'} icon={<FileUp color="#11182D" size={16} />} busy={uploading} disabled={!picked || !repo} onPress={start} />
      <Text style={styles.meta}>The file is committed directly to the chosen branch. Need a whole folder or ZIP? Use Prepare an upload on the Overview tab.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: 4 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginBottom: -8 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 10, lineHeight: 15 },
  ok: { color: colors.success, fontSize: 10, fontWeight: '700' },
  warn: { color: colors.warning, fontSize: 10, fontWeight: '700' },
  pickBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  search: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  repoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, color: colors.text, fontSize: 11 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  noticeText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 17 },
  success: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#12251F', borderRadius: 14, borderWidth: 1, borderColor: '#2F7A62', padding: 14 }
});
