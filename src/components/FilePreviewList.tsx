import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, ChevronDown, ChevronRight, File, FileCode2, Folder, FolderOpen, LockKeyhole, Search, ShieldAlert, X } from 'lucide-react-native';
import { colors } from '../theme/colors';
import { ExcludedFolder, ScannedFile } from '../utils/projectScanner';
import { formatFileSize } from '../services/localProjects';

const PAGE = 200;
const CODE_EXT = new Set(['ts', 'tsx', 'js', 'jsx', 'json', 'py', 'java', 'kt', 'html', 'css', 'md', 'dart']);
const REASON_LABEL: Record<NonNullable<ScannedFile['excludedReason']>, string> = {
  default: 'Excluded by default',
  secret: 'Possible secret',
  too_large: 'Too large (> 25 MB)',
  invalid_path: 'Invalid path'
};

type Props = {
  files: ScannedFile[];
  excludedFolders: ExcludedFolder[];
  onToggle: (file: ScannedFile) => void;
  /** Include or exclude every normal file below a folder. */
  onToggleFolder?: (folderPath: string, include: boolean) => void;
  disabled?: boolean;
};

type TreeRow =
  | { type: 'folder'; path: string; name: string; depth: number; total: number; included: number }
  | { type: 'file'; file: ScannedFile; depth: number };

type FolderNode = { name: string; path: string; folders: Map<string, FolderNode>; files: ScannedFile[] };

/** Builds folder-first, alphabetical rows that mirror the project's real structure. */
export function buildTreeRows(files: ScannedFile[], collapsed: Set<string>): TreeRow[] {
  const root: FolderNode = { name: '', path: '', folders: new Map(), files: [] };
  for (const file of files) {
    const parts = file.relativePath.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const path = parts.slice(0, i + 1).join('/');
      let next = node.folders.get(parts[i]);
      if (!next) { next = { name: parts[i], path, folders: new Map(), files: [] }; node.folders.set(parts[i], next); }
      node = next;
    }
    node.files.push(file);
  }
  const count = (node: FolderNode): { total: number; included: number } => {
    let total = node.files.length;
    let included = node.files.filter((file) => file.included).length;
    node.folders.forEach((child) => { const c = count(child); total += c.total; included += c.included; });
    return { total, included };
  };
  const rows: TreeRow[] = [];
  const walk = (node: FolderNode, depth: number) => {
    [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name)).forEach((child) => {
      rows.push({ type: 'folder', path: child.path, name: child.name, depth, ...count(child) });
      if (!collapsed.has(child.path)) walk(child, depth + 1);
    });
    [...node.files].sort((a, b) => a.fileName.localeCompare(b.fileName)).forEach((file) => rows.push({ type: 'file', file, depth }));
  };
  walk(root, 0);
  return rows;
}

export function FilePreviewList({ files, excludedFolders, onToggle, onToggleFolder, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'included' | 'excluded'>('all');
  const [limit, setLimit] = useState(PAGE);
  const [mode, setMode] = useState<'tree' | 'list'>('tree');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return files.filter((file) => {
      if (filter === 'included' && !file.included) return false;
      if (filter === 'excluded' && file.included) return false;
      return !term || file.relativePath.toLowerCase().includes(term);
    });
  }, [files, query, filter]);

  const treeRows = useMemo(() => buildTreeRows(visible, query.trim() ? new Set() : collapsed), [visible, collapsed, query]);
  const rowCount = mode === 'tree' ? treeRows.length : visible.length;
  const toggleCollapse = (path: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(path)) next.delete(path); else next.add(path);
    return next;
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.searchBox}>
        <Search color={colors.subtle} size={16} />
        <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(PAGE); }} placeholder="Search relative paths…" placeholderTextColor={colors.subtle} style={styles.searchInput} autoCapitalize="none" autoCorrect={false} />
        {query ? <Pressable onPress={() => setQuery('')}><X color={colors.muted} size={15} /></Pressable> : null}
      </View>
      <View style={styles.filters}>
        {(['tree', 'list'] as const).map((value) => (
          <Pressable key={value} onPress={() => { setMode(value); setLimit(PAGE); }} style={[styles.filter, mode === value && styles.modeActive]}>
            <Text style={[styles.filterText, mode === value && styles.filterTextActive]}>{value === 'tree' ? 'Folders' : 'Flat list'}</Text>
          </Pressable>
        ))}
        <View style={styles.divider} />
        {(['all', 'included', 'excluded'] as const).map((value) => (
          <Pressable key={value} onPress={() => { setFilter(value); setLimit(PAGE); }} style={[styles.filter, filter === value && styles.filterActive]}>
            <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{value[0].toUpperCase() + value.slice(1)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.list}>
        {visible.length === 0 ? <Text style={styles.empty}>No files match.</Text> : null}
        {mode === 'list'
          ? visible.slice(0, limit).map((file) => <Row key={file.id} file={file} onToggle={() => onToggle(file)} disabled={disabled} />)
          : treeRows.slice(0, limit).map((row) => row.type === 'folder'
            ? <FolderRow key={`d:${row.path}`} row={row} open={query.trim() ? true : !collapsed.has(row.path)} onPress={() => toggleCollapse(row.path)}
                onToggle={onToggleFolder ? () => onToggleFolder(row.path, row.included === 0) : undefined} disabled={disabled} />
            : <Row key={row.file.id} file={row.file} depth={row.depth} showName onToggle={() => onToggle(row.file)} disabled={disabled} />)}
      </View>
      {rowCount > limit ? (
        <Pressable onPress={() => setLimit((value) => value + PAGE)} style={styles.more}>
          <Text style={styles.moreText}>Show more ({rowCount - limit} remaining)</Text>
        </Pressable>
      ) : null}

      {excludedFolders.length && filter !== 'included' ? (
        <View style={styles.folders}>
          <Text style={styles.foldersTitle}>Skipped folders ({excludedFolders.length})</Text>
          {excludedFolders.slice(0, 30).map((folder) => (
            <View key={folder.relativePath} style={styles.folderRow}>
              <Folder color={colors.subtle} size={14} />
              <Text style={styles.folderText} numberOfLines={1}>{folder.relativePath}/</Text>
              <LockKeyhole color={colors.subtle} size={12} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function FolderRow({ row, open, onPress, onToggle, disabled }: {
  row: Extract<TreeRow, { type: 'folder' }>; open: boolean; onPress: () => void; onToggle?: () => void; disabled?: boolean;
}) {
  const Chevron = open ? ChevronDown : ChevronRight;
  const state = row.included === 0 ? 'none' : row.included === row.total ? 'all' : 'some';
  return (
    <View style={[styles.row, styles.folderRowBg]}>
      <Pressable onPress={onPress} style={[styles.folderPress, { paddingLeft: Math.min(row.depth, 8) * 14 }]}>
        <Chevron color={colors.subtle} size={14} />
        {open ? <FolderOpen color={colors.accent} size={16} /> : <Folder color={colors.accent} size={16} />}
        <View style={styles.info}>
          <Text style={styles.folderName} numberOfLines={1}>{row.name}/</Text>
          <Text style={styles.meta}>{row.included} of {row.total} file{row.total === 1 ? '' : 's'} included</Text>
        </View>
      </Pressable>
      {onToggle ? (
        <Pressable onPress={onToggle} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: state === 'all' }}
          style={[styles.check, state === 'all' && styles.checkOn, state === 'some' && styles.checkSome]}>
          {state === 'none' ? <X color={colors.subtle} size={14} /> : <Check color="#10251F" size={14} />}
        </Pressable>
      ) : null}
    </View>
  );
}

function Row({ file, onToggle, disabled, depth = 0, showName = false }: { file: ScannedFile; onToggle: () => void; disabled?: boolean; depth?: number; showName?: boolean }) {
  const Icon = CODE_EXT.has(file.extension) ? FileCode2 : File;
  const locked = !file.toggleable;
  const isSecret = file.excludedReason === 'secret';
  return (
    <View style={[styles.row, !file.included && styles.rowExcluded, showName && { paddingLeft: 10 + Math.min(depth, 8) * 14 + 20 }]}>
      <View style={styles.icon}>{isSecret ? <ShieldAlert color={colors.warning} size={15} /> : <Icon color={colors.muted} size={15} />}</View>
      <View style={styles.info}>
        <Text style={[styles.path, !file.included && styles.pathExcluded]} numberOfLines={2}>{showName ? file.fileName : file.relativePath}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {formatFileSize(file.fileSize)}{file.excludedReason ? ` · ${REASON_LABEL[file.excludedReason]}` : ''}
        </Text>
      </View>
      <Pressable onPress={onToggle} disabled={locked || disabled} accessibilityRole="checkbox" accessibilityState={{ checked: file.included, disabled: locked }}
        style={[styles.check, file.included && styles.checkOn, locked && styles.checkLocked]}>
        {locked ? <LockKeyhole color={colors.subtle} size={12} /> : file.included ? <Check color="#10251F" size={14} /> : <X color={colors.subtle} size={14} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  searchBox: { height: 42, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  filters: { flexDirection: 'row', gap: 7, flexWrap: 'wrap', alignItems: 'center' },
  modeActive: { backgroundColor: colors.success, borderColor: colors.success },
  divider: { width: 1, height: 18, backgroundColor: colors.border },
  folderRowBg: { backgroundColor: colors.surfaceSoft },
  folderPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  folderName: { color: colors.text, fontSize: 11, fontWeight: '900' },
  checkSome: { backgroundColor: colors.warning, borderColor: colors.warning },
  filter: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: colors.border },
  filterActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  filterTextActive: { color: '#0B1020' },
  list: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  empty: { color: colors.muted, fontSize: 10, textAlign: 'center', padding: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowExcluded: { opacity: 0.6 },
  icon: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 2 },
  path: { color: colors.text, fontSize: 10, fontWeight: '700' },
  pathExcluded: { color: colors.subtle, textDecorationLine: 'line-through' },
  meta: { color: colors.subtle, fontSize: 8 },
  check: { width: 27, height: 27, borderRadius: 9, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: '#9BE3C9', borderColor: '#9BE3C9' },
  checkLocked: { backgroundColor: colors.surfaceRaised },
  more: { alignSelf: 'center', padding: 8 },
  moreText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  folders: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 11, gap: 6 },
  foldersTitle: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  folderText: { flex: 1, color: colors.subtle, fontSize: 9 }
});
