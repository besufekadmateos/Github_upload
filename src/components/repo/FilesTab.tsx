import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft, File, Folder, FolderInput, Pencil, MoveRight, Trash2, ExternalLink, FilePlus2, FileUp, Download } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Empty, ErrorBox, Loading } from '../ui';
import { movePath } from '../../services/repoService';
import { ContentEntry, FileContent, decodeBase64Text, deleteFile, getContents, getReadme, saveTextFile } from '../../services/repoService';
import { formatBytesFromKb } from '../../services/githubApi';
import { usePrefsStore } from '../../store/prefsStore';

type Props = { token: string; owner: string; name: string; branch: string; canWrite: boolean; initialFile?: string | null; onDownloadZip?: (ref: string) => void; onDownloadFile?: (url: string, fileName: string) => void };

const MAX_VIEW_BYTES = 300_000;

export function FilesTab({ token, owner, name, branch, canWrite, initialFile, onDownloadZip, onDownloadFile }: Props) {
  const [path, setPath] = useState(initialFile && initialFile.includes('/') ? initialFile.slice(0, initialFile.lastIndexOf('/')) : '');
  const [openFile, setOpenFile] = useState<string | null>(initialFile ?? null);
  const [movingFolder, setMovingFolder] = useState(false);
  const queryClient = useQueryClient();

  const listing = useQuery({
    queryKey: ['repo-contents', owner, name, branch, path],
    queryFn: () => getContents(token, owner, name, path, branch)
  });
  const readme = useQuery({
    queryKey: ['repo-readme', owner, name, branch],
    enabled: path === '' && openFile === null,
    queryFn: () => getReadme(token, owner, name, branch)
  });

  if (openFile !== null) {
    return (
      <FileViewer
        token={token} owner={owner} name={name} branch={branch} path={openFile} canWrite={canWrite} onDownloadFile={onDownloadFile}
        onBack={() => setOpenFile(null)}
        onChanged={() => { void queryClient.invalidateQueries({ queryKey: ['repo-contents'] }); void queryClient.invalidateQueries({ queryKey: ['repo-commits'] }); }}
      />
    );
  }

  const entries = Array.isArray(listing.data) ? [...listing.data].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1)) : [];
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

  return (
    <View style={styles.wrap}>
      <View style={styles.crumbRow}>
        {path ? <Pressable onPress={() => setPath(parent)} style={styles.back}><ChevronLeft color={colors.accent} size={16} /></Pressable> : null}
        <Text style={styles.crumb} numberOfLines={1}>{`${name}/${path}`}</Text>
        {onDownloadZip ? <Pressable onPress={() => onDownloadZip(branch)} style={styles.back}><Download color={colors.accent} size={16} /></Pressable> : null}
        {canWrite && path ? <Pressable onPress={() => setMovingFolder(true)} style={styles.back}><FolderInput color={colors.accent} size={16} /></Pressable> : null}
        {canWrite ? <Pressable onPress={() => router.push({ pathname: '/upload-file', params: { repo: `${owner}/${name}`, branch, dir: path } })} style={styles.back}><FileUp color={colors.accent} size={16} /></Pressable> : null}
        {canWrite ? <Pressable onPress={() => setOpenFile(path ? `${path}/` : '')} style={styles.back}><FilePlus2 color={colors.accent} size={16} /></Pressable> : null}
      </View>

      {movingFolder ? (
        <MovePanel token={token} owner={owner} name={name} branch={branch} from={path} kind="folder" onCancel={() => setMovingFolder(false)}
          onDone={() => { setMovingFolder(false); setPath(parent); void queryClient.invalidateQueries({ queryKey: ['repo-contents'] }); void queryClient.invalidateQueries({ queryKey: ['repo-commits'] }); }} />
      ) : null}

      {listing.isPending ? <Loading text="Loading files…" /> : null}
      {listing.isError ? <ErrorBox message={listing.error.message} onRetry={() => listing.refetch()} /> : null}
      {listing.isSuccess && entries.length === 0 ? <Empty text="This folder is empty." /> : null}

      {entries.length > 0 ? (
        <View style={styles.list}>
          {entries.map((entry: ContentEntry, index) => (
            <Pressable
              key={entry.sha + entry.path}
              onPress={() => entry.type === 'dir' ? setPath(entry.path) : entry.type === 'file' ? setOpenFile(entry.path) : Linking.openURL(entry.html_url)}
              style={[styles.row, index > 0 && styles.divider]}
            >
              {entry.type === 'dir' ? <Folder color={colors.accent} size={16} /> : <File color={colors.muted} size={16} />}
              <Text style={styles.rowName} numberOfLines={1}>{entry.name}</Text>
              {entry.type === 'file' ? <Text style={styles.rowMeta}>{formatBytesFromKb(Math.max(1, Math.round(entry.size / 1024)))}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}

      {path === '' && readme.data ? (
        <View style={styles.readme}>
          <Text style={styles.readmeLabel}>README</Text>
          <Text selectable style={styles.readmeText}>{readme.data.length > 6000 ? `${readme.data.slice(0, 6000)}\n\n… (truncated, open on GitHub for the rest)` : readme.data}</Text>
        </View>
      ) : null}
    </View>
  );
}

function FileViewer({ token, owner, name, branch, path, canWrite, onBack, onChanged, onDownloadFile }: Props & { path: string; onBack: () => void; onChanged: () => void }) {
  const isNew = path === '' || path.endsWith('/');
  const confirmDestructive = usePrefsStore((s) => s.confirmDestructive);
  const [editing, setEditing] = useState(isNew);
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState(path);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [moving, setMoving] = useState(false);

  const fileQuery = useQuery({
    queryKey: ['repo-file', owner, name, branch, path],
    enabled: !isNew,
    queryFn: async () => {
      const data = await getContents(token, owner, name, path, branch) as FileContent;
      if (Array.isArray(data)) throw new Error('This path is a folder.');
      if (data.size > MAX_VIEW_BYTES) return { file: data, text: null as string | null, tooBig: true };
      const text = data.content ? decodeBase64Text(data.content) : '';
      return { file: data, text, tooBig: false };
    }
  });

  const save = useMutation({
    mutationFn: async () => {
      const target = (isNew ? newName : path).trim().replace(/^\/+/, '');
      if (!target || target.endsWith('/')) throw new Error('Enter a file name, for example docs/notes.md.');
      if (/(^|\/)\.\.(\/|$)/.test(target)) throw new Error('Paths cannot contain "..".');
      await saveTextFile(token, owner, name, target, draft, branch, message.trim() || (isNew ? `Add ${target}` : `Update ${target}`), isNew ? undefined : fileQuery.data?.file.sha);
    },
    onSuccess: () => { onChanged(); onBack(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Save failed.')
  });

  const remove = useMutation({
    mutationFn: async () => {
      const sha = fileQuery.data?.file.sha;
      if (!sha) throw new Error('File details are not loaded yet.');
      await deleteFile(token, owner, name, path, sha, branch, message.trim() || `Delete ${path}`);
    },
    onSuccess: () => { onChanged(); onBack(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Delete failed.')
  });

  const askDelete = () => {
    if (!confirmDestructive) { remove.mutate(); return; }
    Alert.alert('Delete file?', `"${path}" will be removed from ${branch} with a new commit.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() }
    ]);
  };

  const data = fileQuery.data;
  return (
    <View style={styles.wrap}>
      <View style={styles.crumbRow}>
        <Pressable onPress={onBack} style={styles.back}><ChevronLeft color={colors.accent} size={16} /></Pressable>
        <Text style={styles.crumb} numberOfLines={1}>{isNew ? 'New file' : path}</Text>
        {!isNew && data?.file.html_url ? <Pressable onPress={() => Linking.openURL(data.file.html_url)} style={styles.back}><ExternalLink color={colors.accent} size={15} /></Pressable> : null}
      </View>

      {!isNew && fileQuery.isPending ? <Loading text="Loading file…" /> : null}
      {fileQuery.isError ? <ErrorBox message={fileQuery.error.message} onRetry={() => fileQuery.refetch()} /> : null}
      {data?.tooBig ? <Empty text="This file is too large to preview here. Open it on GitHub." /> : null}
      {data && data.text === null && !data.tooBig ? <Empty text="Binary file — open it on GitHub." /> : null}

      {isNew ? (
        <View style={styles.field}><Text style={styles.label}>FILE PATH</Text><TextInput value={newName} onChangeText={setNewName} autoCapitalize="none" autoCorrect={false} placeholder="folder/file.txt" placeholderTextColor={colors.subtle} style={styles.input} /></View>
      ) : null}

      {data && data.text !== null && !editing ? <View style={styles.code}><Text selectable style={styles.codeText}>{data.text || '(empty file)'}</Text></View> : null}

      {editing ? (
        <View style={styles.field}>
          <Text style={styles.label}>CONTENT</Text>
          <TextInput value={draft} onChangeText={setDraft} multiline autoCapitalize="none" autoCorrect={false} placeholder="File content…" placeholderTextColor={colors.subtle} style={[styles.input, styles.editor]} />
        </View>
      ) : null}

      {moving ? <MovePanel token={token} owner={owner} name={name} branch={branch} from={path} kind="file" onCancel={() => setMoving(false)} onDone={() => { onChanged(); onBack(); }} /> : null}

      {canWrite && !moving && (editing || (data && data.text !== null)) ? (
        <View style={styles.field}><Text style={styles.label}>COMMIT MESSAGE (OPTIONAL)</Text><TextInput value={message} onChangeText={setMessage} placeholder={isNew ? 'Add file' : 'Update file'} placeholderTextColor={colors.subtle} style={styles.input} /></View>
      ) : null}

      {error ? <ErrorBox message={error} /> : null}

      {!isNew && data?.file.download_url && onDownloadFile ? <Button label="Download to phone" variant="ghost" icon={<Download color={colors.accent} size={15} />} onPress={() => onDownloadFile(data.file.download_url as string, data.file.name)} /> : null}

      {canWrite && !moving ? (
        <View style={styles.actions}>
          {editing ? (
            <Button label={isNew ? 'Commit new file' : 'Commit changes'} onPress={() => { setError(''); save.mutate(); }} busy={save.isPending} />
          ) : data && data.text !== null ? (
            <>
              <Button label="Edit" variant="ghost" icon={<Pencil color={colors.accent} size={15} />} onPress={() => { setDraft(data.text ?? ''); setEditing(true); }} style={{ flex: 1 }} />
              <Button label="Move" variant="ghost" icon={<MoveRight color={colors.accent} size={15} />} onPress={() => setMoving(true)} style={{ flex: 1 }} />
              <Button label="Delete" variant="danger" icon={<Trash2 color={colors.danger} size={15} />} onPress={askDelete} busy={remove.isPending} style={{ flex: 1 }} />
            </>
          ) : data ? (
            <Button label="Delete" variant="danger" icon={<Trash2 color={colors.danger} size={15} />} onPress={askDelete} busy={remove.isPending} />
          ) : null}
        </View>
      ) : <Text style={styles.rowMeta}>You have read-only access to this repository.</Text>}
    </View>
  );
}

function MovePanel({ token, owner, name, branch, from, kind, onDone, onCancel }: { token: string; owner: string; name: string; branch: string; from: string; kind: 'file' | 'folder'; onDone: () => void; onCancel: () => void }) {
  const [to, setTo] = useState(from);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const move = useMutation({
    mutationFn: async () => {
      const target = to.trim().replace(/^\/+|\/+$/g, '');
      if (!target) throw new Error('Enter the new path.');
      if (/(^|\/)\.\.(\/|$)|(^|\/)\.git(\/|$)/.test(target)) throw new Error('That path is not allowed.');
      await movePath(token, owner, name, branch, from, target, message.trim() || `Move ${from} to ${target}`);
    },
    onSuccess: onDone,
    onError: (e) => setError(e instanceof Error ? e.message : 'Move failed.')
  });
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{kind === 'folder' ? 'MOVE OR RENAME FOLDER' : 'MOVE OR RENAME FILE'} — NEW PATH</Text>
      <TextInput value={to} onChangeText={setTo} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder="new/path/name.ext" placeholderTextColor={colors.subtle} />
      <Text style={styles.label}>COMMIT MESSAGE (OPTIONAL)</Text>
      <TextInput value={message} onChangeText={setMessage} style={styles.input} placeholder={`Move ${from}`} placeholderTextColor={colors.subtle} />
      {error ? <ErrorBox message={error} /> : null}
      <View style={styles.actions}>
        <Button label="Move in one commit" icon={<MoveRight color="#11182D" size={15} />} busy={move.isPending} onPress={() => { setError(''); move.mutate(); }} style={{ flex: 1 }} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  crumbRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 8 },
  back: { width: 30, height: 30, borderRadius: 9, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  crumb: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '700' },
  list: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowName: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '600' },
  rowMeta: { color: colors.subtle, fontSize: 9 },
  readme: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13, gap: 8 },
  readmeLabel: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  readmeText: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  code: { backgroundColor: colors.background, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  codeText: { color: '#D6DCF0', fontSize: 10, lineHeight: 15, fontFamily: 'monospace' },
  field: { gap: 7 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, color: colors.text, fontSize: 11 },
  editor: { minHeight: 220, paddingTop: 12, textAlignVertical: 'top', fontFamily: 'monospace' },
  actions: { flexDirection: 'row', gap: 10 }
});
