import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, ExternalLink, FileArchive, Layers, Lock, Plus, Trash2 } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { RepoBranchPicker } from '../src/components/RepoBranchPicker';
import { Button, Chip, ErrorBox } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { usePrefsStore } from '../src/store/prefsStore';
import type { GitHubRepository } from '../src/services/githubApi';
import { describeError, uploadProject } from '../src/services/githubService';
import { PickedZip, PreparedZipProject, cleanupAllZipWork, cleanupZipProject, pickZipFiles, prepareZipProject } from '../src/services/zipService';
import { createRelease, createTagRef } from '../src/services/repoService';
import { findFilesWithCredentials } from '../src/utils/projectScanner';
import { readFileBase64, readFileText } from '../src/utils/fsAdapters';
import { baseNameOfZip, compareByVersionThenName, detectVersion, expandTemplate, folderFromVersion, isPreRelease, tagFromVersion } from '../src/utils/versionUtils';

type Status = 'waiting' | 'preparing' | 'uploading' | 'done' | 'failed' | 'skipped' | 'cancelled';
type Mode = 'mirror' | 'overlay' | 'folders';
type TagMode = 'none' | 'tag' | 'release';

type VersionItem = {
  key: string;
  picked: PickedZip;
  version: string;
  status: Status;
  message: string;
  percent: number;
  commitUrl: string | null;
  note: string;
};

const MAX_ZIPS = 30;
const formatSize = (bytes: number | null) => bytes === null ? '' : bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;

export default function UploadVersions() {
  const token = useAuthStore((s) => s.accessToken);
  const addHistory = usePrefsStore((s) => s.addHistory);

  const [items, setItems] = useState<VersionItem[]>([]);
  const [repo, setRepo] = useState<GitHubRepository | null>(null);
  const [branch, setBranch] = useState('');
  const [branchNames, setBranchNames] = useState<string[] | null>(null);
  const [mode, setMode] = useState<Mode>('mirror');
  const [messageTemplate, setMessageTemplate] = useState('Version {version}');
  const [folderPattern, setFolderPattern] = useState('v{version}');
  const [tagMode, setTagMode] = useState<TagMode>('none');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [skippedNotice, setSkippedNotice] = useState('');

  const itemsRef = useRef<VersionItem[]>([]);
  itemsRef.current = items;
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void cleanupAllZipWork();
    return () => { abortRef.current?.abort(); void cleanupAllZipWork(); };
  }, []);

  const patch = (index: number, changes: Partial<VersionItem>) =>
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...changes } : item)));

  // ---------------------------------------------------------------- list editing
  const addZips = async () => {
    setError(''); setSkippedNotice('');
    try {
      const { picked, skipped } = await pickZipFiles();
      if (skipped.length) setSkippedNotice(`Skipped: ${skipped.join(', ')}`);
      if (!picked.length) return;
      const existing = new Set(itemsRef.current.map((item) => `${item.picked.name}:${item.picked.size}`));
      const fresh: VersionItem[] = picked
        .filter((zip) => !existing.has(`${zip.name}:${zip.size}`))
        .map((zip, index) => ({ key: `${Date.now()}-${index}-${zip.name}`, picked: zip, version: detectVersion(zip.name), status: 'waiting' as Status, message: '', percent: 0, commitUrl: null, note: '' }))
        .sort((a, b) => compareByVersionThenName({ version: a.version, name: a.picked.name }, { version: b.version, name: b.picked.name }));
      const next = [...itemsRef.current, ...fresh];
      if (next.length > MAX_ZIPS) { setError(`You can upload up to ${MAX_ZIPS} versions at once.`); return; }
      setItems(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the file picker.');
    }
  };

  const sortByVersion = () => setItems((prev) => [...prev].sort((a, b) => compareByVersionThenName({ version: a.version, name: a.picked.name }, { version: b.version, name: b.picked.name })));
  const sortByName = () => setItems((prev) => [...prev].sort((a, b) => a.picked.name.localeCompare(b.picked.name, undefined, { numeric: true, sensitivity: 'base' })));
  const move = (index: number, delta: number) => setItems((prev) => {
    const target = index + delta;
    if (target < 0 || target >= prev.length) return prev;
    const copy = [...prev];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    return copy;
  });
  const remove = (index: number) => setItems((prev) => prev.filter((_, i) => i !== index));
  const setVersion = (index: number, version: string) => patch(index, { version });

  // ---------------------------------------------------------------- validation
  const valuesFor = (index: number, list = itemsRef.current) => ({ version: list[index].version.trim() || baseNameOfZip(list[index].picked.name), name: baseNameOfZip(list[index].picked.name), n: index + 1, total: list.length });

  const validate = (): string | null => {
    if (!token) return 'Connect your GitHub account in Settings first.';
    if (!items.length) return 'Add at least one ZIP file.';
    if (!repo) return 'Choose a repository.';
    if (!branch.trim()) return 'Enter a branch.';
    if (!messageTemplate.trim()) return 'Enter a commit message.';
    const pending = items.filter((item) => item.status !== 'done' && item.status !== 'skipped');
    if (!pending.length) return 'Every version is already uploaded.';
    if (mode === 'folders' || tagMode !== 'none') {
      const seen = new Map<string, number>();
      for (let i = 0; i < items.length; i += 1) {
        const v = valuesFor(i);
        const key = mode === 'folders' ? folderFromVersion(folderPattern, v) : tagFromVersion(v.version);
        if (seen.has(key)) return `Versions ${seen.get(key)! + 1} and ${i + 1} would both use “${key}”. Give each ZIP a different version number.`;
        seen.set(key, i);
      }
    }
    return null;
  };

  // ---------------------------------------------------------------- run
  const runBatch = async (startIndex: number) => {
    if (!token || !repo) return;
    setRunning(true); setError('');
    const controller = new AbortController();
    abortRef.current = controller;
    const list = itemsRef.current;

    for (let i = startIndex; i < list.length; i += 1) {
      const item = itemsRef.current[i];
      if (item.status === 'done' || item.status === 'skipped') continue;
      if (controller.signal.aborted) break;

      const values = valuesFor(i, itemsRef.current);
      const message = expandTemplate(messageTemplate, values).trim() || `Version ${values.version}`;
      const folder = mode === 'folders' ? folderFromVersion(folderPattern, values) : '';
      let prepared: PreparedZipProject | null = null;

      patch(i, { status: 'preparing', message: 'Copying ZIP…', percent: 0, note: '', commitUrl: null });
      try {
        prepared = await prepareZipProject(item.picked, (stage) => patch(i, { message: stage === 'copying' ? 'Copying ZIP…' : stage === 'extracting' ? 'Extracting…' : 'Scanning files…' }));

        let files = prepared.scan.files.filter((file) => file.included);
        // Never upload files that look like they contain passwords or tokens.
        const hits = await findFilesWithCredentials(files, readFileText);
        const hitPaths = new Set(hits.map((hit) => hit.relativePath));
        files = files.filter((file) => !hitPaths.has(file.relativePath));
        const notes: string[] = [];
        if (hits.length) notes.push(`${hits.length} file${hits.length === 1 ? '' : 's'} left out (possible credentials)`);
        if (!files.length) throw new Error('This ZIP has no files to upload after exclusions.');

        patch(i, { status: 'uploading', message: `Uploading ${files.length} files…` });
        const result = await uploadProject({
          token, owner: repo.owner.login, repo: repo.name, branch: branch.trim(), message,
          targetPrefix: folder || undefined,
          files: files.map((file) => ({ relativePath: file.relativePath, absolutePath: file.absolutePath, fileSize: file.fileSize })),
          strategy: 'gitdata', replaceMode: mode === 'mirror',
          readBase64: (file) => readFileBase64(file), signal: controller.signal,
          onProgress: (p) => patch(i, { percent: p.percent, message: p.phase === 'committing' ? 'Creating commit…' : `Uploading ${p.completed + p.failed}/${p.total}` })
        });

        if (result.cancelled) { patch(i, { status: 'cancelled', message: 'Stopped. Nothing was committed for this version.', percent: 0 }); break; }
        if (result.failures.length) {
          const first = result.failures[0];
          throw new Error(`${result.failures.length} file${result.failures.length === 1 ? '' : 's'} could not be uploaded (first: ${first.relativePath} — ${first.message})${result.commitSha ? ' The commit was still created.' : ''}`);
        }
        if (!result.commitSha) throw new Error('GitHub did not return a commit for this version.');
        if (result.deleted) notes.push(`${result.deleted} old file${result.deleted === 1 ? '' : 's'} removed`);

        // Optional tag / release at this version's commit.
        if (tagMode !== 'none') {
          const tag = tagFromVersion(values.version);
          try {
            if (tagMode === 'release') {
              await createRelease(token, repo.owner.login, repo.name, { tag_name: tag, target_commitish: result.commitSha, name: `Version ${values.version}`, prerelease: isPreRelease(values.version) });
              notes.push(`release ${tag} created`);
            } else {
              await createTagRef(token, repo.owner.login, repo.name, tag, result.commitSha);
              notes.push(`tag ${tag} created`);
            }
          } catch (tagError) {
            const text = tagError instanceof Error ? tagError.message : 'failed';
            notes.push(/already exists|already_exists/i.test(text) ? `tag ${tag} already existed (kept)` : `tag/release not created: ${text}`);
          }
        }

        addHistory({ repo: repo.full_name, branch: branch.trim(), message, uploaded: result.uploaded.length, failed: 0, commitUrl: result.commitUrl, repositoryUrl: result.repositoryUrl });
        patch(i, { status: 'done', message: `${result.uploaded.length} files committed`, percent: 100, commitUrl: result.commitUrl, note: notes.join(' · ') });
      } catch (e) {
        patch(i, { status: 'failed', message: describeError(e).message, percent: 0 });
        break; // later versions depend on this one, so wait for the user's decision
      } finally {
        await cleanupZipProject(prepared);
      }
    }
    setRunning(false);
    abortRef.current = null;
  };

  const start = () => {
    const problem = validate();
    if (problem) { Alert.alert('Not ready', problem); return; }
    const pending = items.filter((item) => item.status !== 'done' && item.status !== 'skipped').length;
    const how = mode === 'mirror' ? 'Each commit makes the branch match that ZIP exactly. Files missing from a version are removed from the repository.'
      : mode === 'overlay' ? 'Each version is added on top of the previous one. Existing files are overwritten; nothing is deleted.'
      : 'Each version is uploaded into its own folder.';
    Alert.alert(`Upload ${pending} version${pending === 1 ? '' : 's'}?`, `${repo?.full_name} · ${branch.trim()}\n\n${how}\n\nKeep the app open until it finishes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start', onPress: () => void runBatch(0) }
    ]);
  };

  const stop = () => abortRef.current?.abort();
  const retryFrom = (index: number) => void runBatch(index);
  const skip = (index: number) => { patch(index, { status: 'skipped', message: 'Skipped' }); void runBatch(index + 1); };

  // ---------------------------------------------------------------- derived
  const doneCount = items.filter((item) => item.status === 'done').length;
  const failedIndex = items.findIndex((item) => item.status === 'failed' || item.status === 'cancelled');
  const allDone = items.length > 0 && items.every((item) => item.status === 'done' || item.status === 'skipped');
  const locked = running;
  const emptyRepo = repo !== null && branchNames !== null && branchNames.length === 0;

  if (!token) {
    return <Screen><View style={styles.notice}><Lock color={colors.warning} size={20} /><Text style={styles.noticeText}>Connect your GitHub account in Settings before uploading.</Text></View><Button label="Open Settings" onPress={() => router.push('/(tabs)/settings')} /></Screen>;
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Upload ZIP versions', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Upload several ZIP versions" subtitle="Pick ZIPs of different versions. They are uploaded in order, one commit per version." />

      {/* 1 — ZIP list */}
      <Text style={styles.section}>1 · ZIP files ({items.length})</Text>
      <Button label={items.length ? 'Add more ZIP files' : 'Choose ZIP files'} icon={<Plus color={colors.accent} size={16} />} variant="ghost" disabled={locked} onPress={() => void addZips()} />
      {skippedNotice ? <Text style={styles.warn}>{skippedNotice}</Text> : null}
      {items.length > 1 ? (
        <View style={styles.row}>
          <Chip label="Sort by version" onPress={locked ? undefined : sortByVersion} />
          <Chip label="Sort by name" onPress={locked ? undefined : sortByName} />
          <Text style={styles.meta}>Upload order is top to bottom. Oldest first builds the history correctly.</Text>
        </View>
      ) : null}

      {items.map((item, index) => (
        <View key={item.key} style={[styles.card, item.status === 'failed' && styles.cardFailed, item.status === 'done' && styles.cardDone]}>
          <View style={styles.row}>
            <Text style={styles.order}>{index + 1}</Text>
            <FileArchive color={colors.accent} size={18} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title} numberOfLines={1}>{item.picked.name}</Text>
              <Text style={styles.meta}>{formatSize(item.picked.size)}</Text>
            </View>
            {!locked && item.status !== 'done' ? (
              <View style={styles.row}>
                <Pressable onPress={() => move(index, -1)} hitSlop={6}><ArrowUp color={colors.muted} size={16} /></Pressable>
                <Pressable onPress={() => move(index, 1)} hitSlop={6}><ArrowDown color={colors.muted} size={16} /></Pressable>
                <Pressable onPress={() => remove(index)} hitSlop={6}><Trash2 color={colors.danger} size={16} /></Pressable>
              </View>
            ) : null}
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>VERSION</Text>
            <TextInput value={item.version} onChangeText={(v) => setVersion(index, v)} editable={!locked && item.status !== 'done'} autoCapitalize="none" autoCorrect={false} style={styles.versionInput} />
          </View>
          {item.status !== 'waiting' ? (
            <View style={{ gap: 6 }}>
              <View style={styles.row}>
                {item.status === 'done' ? <CircleCheck color={colors.success} size={15} /> : item.status === 'failed' || item.status === 'cancelled' ? <CircleAlert color={colors.danger} size={15} /> : null}
                <Text style={[styles.status, item.status === 'failed' && { color: '#FFC4CB' }, item.status === 'done' && { color: colors.success }]}>{item.status === 'skipped' ? 'Skipped' : item.message}</Text>
                {item.commitUrl ? <Pressable onPress={() => Linking.openURL(item.commitUrl as string)} hitSlop={8}><ExternalLink color={colors.accent} size={15} /></Pressable> : null}
              </View>
              {item.status === 'preparing' || item.status === 'uploading' ? <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.max(4, item.percent)}%` }]} /></View> : null}
              {item.note ? <Text style={styles.meta}>{item.note}</Text> : null}
            </View>
          ) : null}
        </View>
      ))}

      {/* 2 — destination */}
      <Text style={styles.section}>2 · Destination</Text>
      <RepoBranchPicker token={token} repo={repo} branch={branch} disabled={locked} onRepoChange={setRepo} onBranchChange={setBranch} onBranchesLoaded={setBranchNames} />
      {emptyRepo ? <Text style={styles.warn}>This repository has no commits yet. GitHub requires the first version to be sent file by file (one commit per file); later versions are one commit each. Tip: create the repository with a README to avoid this.</Text> : null}

      {/* 3 — how */}
      <Text style={styles.section}>3 · How to apply each version</Text>
      <View style={styles.chips}>
        <Chip label="Replace (mirror)" active={mode === 'mirror'} onPress={locked ? undefined : () => setMode('mirror')} />
        <Chip label="Add on top" active={mode === 'overlay'} onPress={locked ? undefined : () => setMode('overlay')} />
        <Chip label="Separate folders" active={mode === 'folders'} onPress={locked ? undefined : () => setMode('folders')} />
      </View>
      <Text style={styles.meta}>
        {mode === 'mirror' ? 'Best for project history: after each commit the repository equals that ZIP. Files removed between versions are deleted.'
          : mode === 'overlay' ? 'Files from each ZIP are added or overwritten. Files that no longer exist in a newer version stay in the repository.'
          : 'Every version goes to its own folder (for example v1.0.0/). Nothing is overwritten or deleted.'}
      </Text>
      {mode === 'folders' ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>FOLDER NAME PATTERN</Text>
          <TextInput value={folderPattern} onChangeText={setFolderPattern} editable={!locked} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder="v{version}" placeholderTextColor={colors.subtle} />
          <Text style={styles.meta}>Use {'{version}'}, {'{name}'}, {'{n}'}.</Text>
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>COMMIT MESSAGE PATTERN</Text>
        <TextInput value={messageTemplate} onChangeText={setMessageTemplate} editable={!locked} style={styles.input} placeholder="Version {version}" placeholderTextColor={colors.subtle} />
        <Text style={styles.meta}>{items.length ? `Preview: ${expandTemplate(messageTemplate, valuesFor(0))}` : 'Use {version}, {name}, {n}, {total}.'}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>TAG EACH VERSION</Text>
        <View style={styles.chips}>
          <Chip label="No tag" active={tagMode === 'none'} onPress={locked ? undefined : () => setTagMode('none')} />
          <Chip label="Tag" active={tagMode === 'tag'} onPress={locked ? undefined : () => setTagMode('tag')} />
          <Chip label="Tag + release" active={tagMode === 'release'} onPress={locked ? undefined : () => setTagMode('release')} />
        </View>
        {tagMode !== 'none' && items.length ? <Text style={styles.meta}>First tag: {tagFromVersion(valuesFor(0).version)}</Text> : null}
      </View>

      {error ? <ErrorBox message={error} /> : null}

      {/* 4 — run */}
      <Text style={styles.section}>4 · Upload</Text>
      {running ? (
        <Button label="Stop after this step" variant="danger" onPress={stop} />
      ) : failedIndex >= 0 ? (
        <View style={styles.row}>
          <Button label={`Retry version ${failedIndex + 1}`} onPress={() => retryFrom(failedIndex)} style={{ flex: 1 }} />
          <Button label="Skip it" variant="ghost" onPress={() => skip(failedIndex)} />
        </View>
      ) : allDone ? (
        <View style={styles.success}><CircleCheck color={colors.success} size={20} /><Text style={styles.title}>All {doneCount} version{doneCount === 1 ? '' : 's'} uploaded to {repo?.full_name}.</Text></View>
      ) : (
        <Button label={items.length ? `Upload ${items.length} version${items.length === 1 ? '' : 's'} in order` : 'Upload'} icon={<Layers color="#11182D" size={16} />} disabled={!items.length || !repo} onPress={start} />
      )}
      <Text style={styles.meta}>Each ZIP is extracted on the phone, checked for secrets and committed separately. If a version fails, the upload stops so later versions are not applied out of order. Keep the app open while it runs.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  cardFailed: { borderColor: '#663443' },
  cardDone: { borderColor: '#2F7A62', backgroundColor: '#12251F' },
  order: { width: 22, color: colors.subtle, fontSize: 12, fontWeight: '900' },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 10, lineHeight: 15 },
  warn: { color: colors.warning, fontSize: 10, lineHeight: 15, fontWeight: '700' },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  status: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  versionInput: { flex: 1, minHeight: 38, borderRadius: 9, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 10, color: colors.text, fontSize: 11 },
  input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, color: colors.text, fontSize: 11 },
  bar: { height: 5, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 5, borderRadius: 3, backgroundColor: colors.accent },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  noticeText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 17 },
  success: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#12251F', borderRadius: 14, borderWidth: 1, borderColor: '#2F7A62', padding: 14 }
});
