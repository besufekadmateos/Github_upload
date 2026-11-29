import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, CloudUpload, FileArchive, FolderOpen, FolderUp, GitBranch, Lock, X } from 'lucide-react-native';
import { Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { FilePreviewList } from '../components/FilePreviewList';
import { UploadProgress, UploadResultCard } from '../components/UploadProgress';
import { colors } from '../theme/colors';
import { useAuthStore } from '../store/authStore';
import { getTokenScopes } from '../services/githubService';
import { usePrefsStore } from '../store/prefsStore';
import { formatFileSize } from '../services/localProjects';
import type { GitHubRepository } from '../services/githubApi';
import {
  describeError, listBranches, listUploadableRepositories, uploadProject,
  UploadProgress as Progress, UploadResult, UploadStrategy
} from '../services/githubService';
import type { PreparedZipProject } from '../services/zipService';
import { createSafAdapter, pickSafFolder, readFileBase64, readFileText } from '../utils/fsAdapters';
import { getPathProblem } from '../utils/pathUtils';
import {
  findFilesWithCredentials, isLikelySecretFile, ProjectScanResult, ScannedFile, scanProject, summarizeScan
} from '../utils/projectScanner';

type Source = { type: 'folder'; name: string } | { type: 'zip'; name: string; prepared: PreparedZipProject };
type Busy = null | 'folder' | 'zip-copying' | 'zip-extracting' | 'scanning';

// Loaded on demand so the folder workflow keeps working even without the native ZIP module.
const loadZipService = () => import('../services/zipService');

const STRATEGIES: Array<{ value: UploadStrategy; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'gitdata', label: 'Single commit' },
  { value: 'contents', label: 'Per file' }
];

export default function ProjectUploadScreen() {
  const token = useAuthStore((state) => state.accessToken);
  const { repo: presetRepo } = useLocalSearchParams<{ repo?: string }>();
  const addHistory = usePrefsStore((state) => state.addHistory);
  const favorites = usePrefsStore((state) => state.favorites);
  const recentRepos = usePrefsStore((state) => state.recentRepos);
  const presetApplied = useRef(false);

  // Source + scan
  const [source, setSource] = useState<Source | null>(null);
  const [scan, setScan] = useState<ProjectScanResult | null>(null);
  const [files, setFiles] = useState<ScannedFile[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [scanCount, setScanCount] = useState(0);
  const [sourceError, setSourceError] = useState('');
  const [credentialHits, setCredentialHits] = useState<Array<{ relativePath: string; kind: string }>>([]);

  // Destination
  const [repos, setRepos] = useState<GitHubRepository[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoQuery, setRepoQuery] = useState('');
  const [repo, setRepo] = useState<GitHubRepository | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branch, setBranch] = useState('');
  const [message, setMessage] = useState('');
  const [prefix, setPrefix] = useState('');
  const [strategy, setStrategy] = useState<UploadStrategy>('auto');
  const [destError, setDestError] = useState('');

  // Upload
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const preparedZipRef = useRef<PreparedZipProject | null>(null);
  const selectRepoRef = useRef<(item: GitHubRepository) => Promise<void>>(async () => undefined);

  const summary = useMemo(() => summarizeScan(files), [files]);
  const disconnect = useAuthStore((state) => state.disconnect);
  const includedPaths = useMemo(() => files.filter((file) => file.included).map((file) => file.relativePath), [files]);
  const hiddenCount = useMemo(() => includedPaths.filter((path) => path.split('/').some((segment) => segment.startsWith('.'))).length, [includedPaths]);
  const hasWorkflowFiles = useMemo(() => includedPaths.some((path) => /(^|\/)\.github\/workflows\//.test(path)), [includedPaths]);
  const [missingWorkflowScope, setMissingWorkflowScope] = useState(false);

  // .github/workflows/* needs the "workflow" OAuth scope; warn before uploading instead of failing afterwards.
  useEffect(() => {
    if (!token || !hasWorkflowFiles) { setMissingWorkflowScope(false); return; }
    let active = true;
    void getTokenScopes(token).then((scopes) => { if (active) setMissingWorkflowScope(scopes !== null && !scopes.includes('workflow')); });
    return () => { active = false; };
  }, [token, hasWorkflowFiles]);

  const reconnectForWorkflow = () => {
    Alert.alert('Reconnect GitHub?', 'You will be signed out and taken to Settings. Connect again and approve the "workflow" permission, then come back to upload.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reconnect', onPress: () => { void disconnect().finally(() => router.push('/(tabs)/settings')); } }
    ]);
  };
  const uploading = progress !== null;
  const prefixProblem = prefix.trim() ? getPathProblem(prefix.trim()) : null;

  // Remove leftover extracted ZIPs from earlier sessions, and this session's on exit.
  useEffect(() => {
    void loadZipService().then((zip) => zip.cleanupAllZipWork()).catch(() => undefined);
    return () => {
      abortRef.current?.abort();
      const prepared = preparedZipRef.current;
      if (prepared) void loadZipService().then((zip) => zip.cleanupZipProject(prepared)).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setReposLoading(true);
    listUploadableRepositories(token)
      .then((items) => {
        if (!active) return;
        const writable = items.filter((item) => (item as { permissions?: { push?: boolean } }).permissions?.push !== false);
        const rank = (fullName: string) => (favorites.includes(fullName) ? 0 : recentRepos.includes(fullName) ? 1 : 2);
        writable.sort((a, b) => rank(a.full_name) - rank(b.full_name));
        setRepos(writable);
        if (presetRepo && !presetApplied.current) {
          const match = writable.find((item) => item.full_name.toLowerCase() === presetRepo.toLowerCase());
          if (match) { presetApplied.current = true; void selectRepoRef.current(match); }
        }
      })
      .catch((error) => { if (active) setDestError(describeError(error).message); })
      .finally(() => { if (active) setReposLoading(false); });
    return () => { active = false; };
  }, [token]);

  const resetSource = useCallback(async () => {
    const prepared = preparedZipRef.current;
    preparedZipRef.current = null;
    if (prepared) await (await loadZipService()).cleanupZipProject(prepared).catch(() => undefined);
    setSource(null); setScan(null); setFiles([]); setCredentialHits([]); setResult(null); setSourceError('');
  }, []);

  const applyScan = (next: ProjectScanResult) => {
    setScan(next);
    setFiles(next.files);
    setResult(null);
    if (!message) setMessage(`Upload ${next.rootName}`);
    // Look for credentials inside small text files in the background.
    void findFilesWithCredentials(next.files, readFileText).then(setCredentialHits).catch(() => setCredentialHits([]));
  };

  const chooseFolder = async () => {
    setSourceError('');
    setBusy('folder');
    try {
      const picked = await pickSafFolder();
      if (!picked) return;
      await resetSource();
      setBusy('scanning');
      setScanCount(0);
      const next = await scanProject(createSafAdapter(picked.uri), picked.uri, picked.name, { onProgress: setScanCount });
      if (!next.files.length) throw new Error('This folder is empty, or it only contains excluded folders such as node_modules or .git.');
      setSource({ type: 'folder', name: picked.name });
      applyScan(next);
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : 'Could not read the selected folder.');
    } finally {
      setBusy(null);
    }
  };

  const chooseZip = async () => {
    setSourceError('');
    try {
      const zip = await loadZipService();
      const picked = await zip.pickZipFile();
      if (!picked) return;
      await resetSource();
      setBusy('zip-copying');
      const prepared = await zip.prepareZipProject(picked, (stage) => setBusy(stage === 'copying' ? 'zip-copying' : stage === 'extracting' ? 'zip-extracting' : 'scanning'));
      preparedZipRef.current = prepared;
      setSource({ type: 'zip', name: prepared.zipName, prepared });
      applyScan(prepared.scan);
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : 'Could not open the ZIP file.');
    } finally {
      setBusy(null);
    }
  };

  const toggleFile = (file: ScannedFile) => {
    const flip = () => setFiles((current) => current.map((item) => item.id === file.id ? { ...item, included: !item.included } : item));
    if (!file.included && file.excludedReason === 'secret') {
      Alert.alert('Include a possible secret?', `"${file.relativePath}" looks like a secret or credential file. Anyone with access to the repository will be able to read it.`, [
        { text: 'Keep excluded', style: 'cancel' },
        { text: 'Include anyway', style: 'destructive', onPress: flip }
      ]);
      return;
    }
    flip();
  };

  const toggleFolder = (folderPath: string, include: boolean) => {
    const prefix = `${folderPath}/`;
    setFiles((current) => current.map((item) => {
      if (!item.relativePath.startsWith(prefix) || !item.toggleable) return item;
      // Including a folder never switches on secrets or default-excluded files; do those one by one.
      if (include && item.excludedReason) return item;
      return { ...item, included: include };
    }));
  };

  const selectRepo = async (item: GitHubRepository) => {
    if (!token) return;
    setRepo(item); setRepoQuery(''); setBranch(item.default_branch); setBranches([]); setDestError('');
    setBranchesLoading(true);
    try {
      const names = await listBranches(token, item.owner.login, item.name);
      setBranches(names);
      if (names.length && !names.includes(item.default_branch)) setBranch(names[0]);
    } catch (error) {
      setDestError(describeError(error).message);
    } finally {
      setBranchesLoading(false);
    }
  };

  selectRepoRef.current = selectRepo;

  const runUpload = async (subset: ScannedFile[]) => {
    if (!token || !repo || !scan) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setCancelling(false);
    setResult(null);
    setProgress({ phase: 'preparing', currentFile: null, completed: 0, failed: 0, total: subset.length, percent: 0 });
    try {
      const outcome = await uploadProject({
        token,
        owner: repo.owner.login,
        repo: repo.name,
        branch: branch.trim(),
        message,
        targetPrefix: prefix.trim(),
        strategy,
        files: subset,
        readBase64: (item) => readFileBase64(item),
        signal: controller.signal,
        onProgress: setProgress
      });
      setResult(outcome);
      if (!outcome.cancelled && (outcome.uploaded.length || outcome.failures.length)) {
        addHistory({ repo: repo.full_name, branch: branch.trim(), message, uploaded: outcome.uploaded.length, failed: outcome.failures.length, commitUrl: outcome.commitUrl, repositoryUrl: outcome.repositoryUrl });
      }
    } catch (error) {
      const { kind, message: text } = describeError(error);
      if (kind !== 'cancelled') Alert.alert('Upload failed', text);
    } finally {
      setProgress(null);
      setCancelling(false);
      abortRef.current = null;
    }
  };

  const startUpload = () => {
    const selected = files.filter((file) => file.included);
    const problems: string[] = [];
    if (!token) problems.push('Connect your GitHub account in Settings.');
    if (!repo) problems.push('Choose a repository.');
    if (!branch.trim()) problems.push('Choose a branch.');
    if (!message.trim()) problems.push('Enter a commit message.');
    if (prefixProblem) problems.push(`Target folder: ${prefixProblem}.`);
    if (!selected.length) problems.push('Select at least one file.');
    if (problems.length) { Alert.alert('Not ready to upload', problems.join('\n')); return; }

    const secretNames = selected.filter((file) => isLikelySecretFile(file.fileName)).map((file) => file.relativePath);
    const contentHits = credentialHits.filter((hit) => selected.some((file) => file.relativePath === hit.relativePath));
    const warnings = [
      ...secretNames.map((path) => `• ${path} (secret file)`),
      ...contentHits.map((hit) => `• ${hit.relativePath} (contains a ${hit.kind})`)
    ];
    const go = () => void runUpload(selected);
    if (warnings.length) {
      Alert.alert('Possible secrets will be uploaded', `${warnings.slice(0, 8).join('\n')}${warnings.length > 8 ? `\n…and ${warnings.length - 8} more` : ''}\n\nUpload these files anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Upload anyway', style: 'destructive', onPress: go }
      ]);
      return;
    }
    go();
  };

  const retryFailed = () => {
    if (!result) return;
    const failed = new Set(result.failures.map((failure) => failure.relativePath));
    const subset = files.filter((file) => failed.has(file.relativePath));
    if (subset.length) void runUpload(subset);
  };

  const cancelUpload = () => { setCancelling(true); abortRef.current?.abort(); };

  const repoMatches = useMemo(() => {
    const term = repoQuery.trim().toLowerCase();
    return (term ? repos.filter((item) => item.full_name.toLowerCase().includes(term)) : repos).slice(0, 8);
  }, [repos, repoQuery]);

  const busyLabel: Record<Exclude<Busy, null>, string> = {
    folder: 'Opening folder picker…',
    'zip-copying': 'Copying ZIP into app storage…',
    'zip-extracting': 'Extracting ZIP…',
    scanning: `Scanning files… ${scanCount ? `(${scanCount} found)` : ''}`
  };

  if (!token) {
    return (
      <Screen>
        <View style={styles.notice}><Lock color={colors.warning} size={20} /><Text style={styles.noticeText}>Connect your GitHub account in Settings before uploading a project.</Text></View>
        <Pressable onPress={() => router.push('/(tabs)/settings')} style={styles.primary}><Text style={styles.primaryText}>Open Settings</Text></Pressable>
      </Screen>
    );
  }

  return (
    <Screen>
      {/* 1. Source */}
      <Text style={styles.section}>1 · Choose what to upload</Text>
      <View style={styles.sourceRow}>
        <SourceButton icon={<FolderOpen color={colors.success} size={22} />} label="Upload Folder" hint="Android folder picker" onPress={() => void chooseFolder()} disabled={Boolean(busy) || uploading} />
        <SourceButton icon={<FileArchive color={colors.accent} size={22} />} label="Upload ZIP File" hint="Extracted on device" onPress={() => void chooseZip()} disabled={Boolean(busy) || uploading} />
      </View>
      {busy ? <View style={styles.busy}><ActivityIndicator color={colors.accent} /><Text style={styles.muted}>{busyLabel[busy]}</Text></View> : null}
      {sourceError ? <View style={styles.error}><AlertTriangle color={colors.warning} size={16} /><Text style={styles.errorText}>{sourceError}</Text></View> : null}

      {source && scan ? (
        <>
          <SurfaceCard style={styles.sourceCard}>
            <View style={styles.sourceTop}>
              {source.type === 'zip' ? <FileArchive color={colors.accent} size={20} /> : <FolderUp color={colors.success} size={20} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.sourceName} numberOfLines={1}>{source.name}</Text>
                <Text style={styles.muted}>
                  {source.type === 'zip' ? 'ZIP file' : 'Folder'}
                  {source.type === 'zip' && source.prepared.wrapperFolder ? ` · wrapper folder “${source.prepared.wrapperFolder}/” removed` : ''}
                </Text>
              </View>
              {!uploading ? <Pressable onPress={() => void resetSource()} style={styles.iconBtn}><X color={colors.muted} size={16} /></Pressable> : null}
            </View>
            <View style={styles.stats}>
              <Stat value={String(summary.includedFiles)} label="Files to upload" />
              <Stat value={String(scan.folders.length)} label="Sub-folders" />
              <Stat value={String(summary.excludedFiles + scan.excludedFolders.length)} label="Excluded" />
              <Stat value={formatFileSize(summary.totalBytes)} label="Approx. size" />
            </View>
            <Text style={styles.muted}>Folder structure is kept exactly: e.g. {sampleDeepPath(files) || 'src/App.tsx'} uploads to {prefix.trim() && !prefixProblem ? `${prefix.trim().replace(/\/+$/, '')}/` : ''}{sampleDeepPath(files) || 'src/App.tsx'}.</Text>
          </SurfaceCard>
          {hiddenCount ? <Text style={styles.muted}>Hidden files and folders (names starting with a dot, such as .github) are included: {hiddenCount} file{hiddenCount === 1 ? '' : 's'}.</Text> : null}
          {missingWorkflowScope ? (
            <View style={{ gap: 10 }}>
              <Warn text={'This upload contains .github/workflows files. GitHub only accepts them when the app has the "workflow" permission, which your current sign-in does not have.'} />
              <Pressable onPress={reconnectForWorkflow} style={styles.iconBtn}><Text style={styles.muted}>Reconnect GitHub with workflow permission</Text></Pressable>
            </View>
          ) : null}
          {scan.emptyFolders.length ? <Text style={styles.muted}>{scan.emptyFolders.length} empty folder(s) will not appear on GitHub — Git only stores folders that contain files.</Text> : null}
          {scan.truncated ? <Warn text="This project is very large; the scan stopped at 3,000 files or 24 folder levels." /> : null}
          {scan.invalidPaths.length ? <Warn text={`${scan.invalidPaths.length} item(s) have names GitHub cannot store and were skipped.`} /> : null}
          {credentialHits.length ? <Warn text={`Possible credentials found in ${credentialHits.length} file(s): ${credentialHits.slice(0, 3).map((hit) => hit.relativePath).join(', ')}${credentialHits.length > 3 ? '…' : ''}. Review before uploading.`} /> : null}
          <FilePreviewList files={files} excludedFolders={scan.excludedFolders} onToggle={toggleFile} onToggleFolder={toggleFolder} disabled={uploading} />
        </>
      ) : null}

      {/* 2. Destination */}
      <Text style={styles.section}>2 · Destination</Text>
      {repo ? (
        <Pressable onPress={() => !uploading && setRepo(null)} style={styles.selectedRepo}>
          <GitBranch color={colors.accent} size={16} />
          <Text style={styles.selectedRepoText} numberOfLines={1}>{repo.full_name}</Text>
          {!uploading ? <Text style={styles.link}>Change</Text> : null}
        </Pressable>
      ) : (
        <View style={{ gap: 8 }}>
          <TextInput value={repoQuery} onChangeText={setRepoQuery} placeholder={reposLoading ? 'Loading repositories…' : 'Search your repositories…'} placeholderTextColor={colors.subtle} style={styles.input} autoCapitalize="none" />
          <View style={styles.list}>
            {repoMatches.map((item) => (
              <Pressable key={item.id} onPress={() => void selectRepo(item)} style={styles.listRow}>
                <Text style={styles.listText} numberOfLines={1}>{item.full_name}</Text>
                <Text style={styles.muted}>{item.private ? 'Private' : 'Public'}</Text>
              </Pressable>
            ))}
            {!reposLoading && !repoMatches.length ? <Text style={[styles.muted, { padding: 12 }]}>No repositories with write access found.</Text> : null}
          </View>
        </View>
      )}

      {repo ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Branch {branchesLoading ? '· loading…' : ''}</Text>
          {branches.length ? (
            <View style={styles.chips}>
              {branches.slice(0, 30).map((name) => (
                <Pressable key={name} onPress={() => setBranch(name)} disabled={uploading} style={[styles.chip, branch === name && styles.chipOn]}>
                  <Text style={[styles.chipText, branch === name && styles.chipTextOn]}>{name}</Text>
                </Pressable>
              ))}
            </View>
          ) : !branchesLoading ? <Text style={styles.muted}>This repository is empty. The first upload creates “{branch}”.</Text> : null}

          <Text style={styles.label}>Commit message</Text>
          <TextInput value={message} onChangeText={setMessage} editable={!uploading} placeholder="Describe this upload" placeholderTextColor={colors.subtle} style={styles.input} />

          <Text style={styles.label}>Target folder in repository (optional)</Text>
          <TextInput value={prefix} onChangeText={setPrefix} editable={!uploading} placeholder="e.g. apps/mobile — leave empty for the root" placeholderTextColor={colors.subtle} style={styles.input} autoCapitalize="none" autoCorrect={false} />
          {prefixProblem ? <Text style={styles.errorText}>Target folder: {prefixProblem}</Text> : null}

          <Text style={styles.label}>Upload method</Text>
          <View style={styles.chips}>
            {STRATEGIES.map((item) => (
              <Pressable key={item.value} onPress={() => setStrategy(item.value)} disabled={uploading} style={[styles.chip, strategy === item.value && styles.chipOn]}>
                <Text style={[styles.chipText, strategy === item.value && styles.chipTextOn]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.muted}>Auto uses one commit per file for up to 15 small files, and a single commit (Git Data API) for anything larger.</Text>
        </View>
      ) : null}
      {destError ? <View style={styles.error}><AlertTriangle color={colors.warning} size={16} /><Text style={styles.errorText}>{destError}</Text></View> : null}

      {/* 3. Upload */}
      {progress ? <UploadProgress progress={progress} onCancel={cancelUpload} cancelling={cancelling} /> : null}
      {result && !progress ? <UploadResultCard result={result} onRetryFailed={retryFailed} retrying={uploading} /> : null}
      {!progress ? (
        <Pressable onPress={startUpload} disabled={!scan || Boolean(busy)} style={[styles.primary, (!scan || busy) && { opacity: 0.5 }]}>
          <CloudUpload color="#10251F" size={18} />
          <Text style={styles.primaryText}>{summary.includedFiles ? `Upload ${summary.includedFiles} file${summary.includedFiles === 1 ? '' : 's'} · ${formatFileSize(summary.totalBytes)}` : 'Upload'}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.footer}>PROJECT UPLOAD · V0.9.0 · ANDROID</Text>
    </Screen>
  );
}

function SourceButton({ icon, label, hint, onPress, disabled }: { icon: ReactNode; label: string; hint: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.sourceBtn, disabled && { opacity: 0.5 }]}>
      {icon}<Text style={styles.sourceBtnText}>{label}</Text><Text style={styles.muted}>{hint}</Text>
    </Pressable>
  );
}

/** The deepest included file path, to show the user that nesting is preserved. */
function sampleDeepPath(files: ScannedFile[]): string {
  let best = '';
  for (const file of files) {
    if (file.included && file.relativePath.split('/').length > best.split('/').length) best = file.relativePath;
  }
  return best;
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={{ flex: 1, gap: 3 }}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function Warn({ text }: { text: string }) {
  return <View style={styles.error}><AlertTriangle color={colors.warning} size={16} /><Text style={styles.errorText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 15, fontWeight: '900' },
  sourceRow: { flexDirection: 'row', gap: 10 },
  sourceBtn: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, gap: 6, alignItems: 'center' },
  sourceBtnText: { color: colors.text, fontSize: 12, fontWeight: '900' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  muted: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  error: { backgroundColor: '#34271E', borderColor: '#62452B', borderWidth: 1, borderRadius: 12, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorText: { color: '#F0C9A5', fontSize: 10, lineHeight: 15, flex: 1 },
  sourceCard: { gap: 12 },
  sourceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sourceName: { color: colors.text, fontSize: 14, fontWeight: '900' },
  iconBtn: { width: 30, height: 30, borderRadius: 9, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 11 },
  statValue: { color: colors.text, fontSize: 14, fontWeight: '900' },
  statLabel: { color: colors.subtle, fontSize: 9 },
  selectedRepo: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 },
  selectedRepoText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '800' },
  link: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 12 },
  list: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  listText: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '700' },
  label: { color: colors.muted, fontSize: 10, fontWeight: '800', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  chipTextOn: { color: '#0B1020' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.surface, borderRadius: 14, padding: 14 },
  noticeText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 18 },
  primary: { backgroundColor: '#9BE3C9', borderRadius: 13, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  primaryText: { color: '#10251F', fontSize: 12, fontWeight: '900' },
  footer: { color: colors.subtle, fontSize: 8, fontWeight: '800', letterSpacing: 1, textAlign: 'center' }
});
