import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AlertTriangle, Check, File, FileCode2, FileJson, FileText, Folder, FolderCheck,
  FolderOpen, FolderPlus, LockKeyhole, RefreshCw, Search, ShieldCheck, X
} from 'lucide-react-native';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { SurfaceCard } from '../../src/components/SurfaceCard';
import { colors } from '../../src/theme/colors';
import {
  chooseProjectFolder, forgetLastProjectFolder, formatFileSize, getLastProjectFolder,
  ProjectEntry, scanProjectFolder, summarizeProject
} from '../../src/services/localProjects';

export default function Projects() {
  const [rootUri, setRootUri] = useState<string | null>(null);
  const [rootName, setRootName] = useState('');
  const [entries, setEntries] = useState<ProjectEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);

  const summary = useMemo(() => summarizeProject(entries), [entries]);
  const visibleEntries = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter((entry) => entry.relativePath.toLowerCase().includes(term));
  }, [entries, query]);

  const scan = useCallback(async (uri: string) => {
    setScanning(true);
    setError('');
    try {
      const result = await scanProjectFolder(uri);
      setRootUri(result.rootUri);
      setRootName(result.rootName);
      setEntries(result.entries);
      setTruncated(result.truncated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read this folder.');
      setEntries([]);
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getLastProjectFolder().then((uri) => {
      if (active && uri) void scan(uri);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [scan]);

  const selectFolder = async () => {
    setLoading(true);
    setError('');
    try {
      const uri = await chooseProjectFolder();
      if (uri) {
        setQuery('');
        await scan(uri);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the Android folder picker.');
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    if (rootUri) await scan(rootUri);
  };

  const toggleEntry = (entry: ProjectEntry) => {
    setEntries((current) => {
      const nextValue = !entry.included;
      if (!entry.isDirectory) {
        return current.map((item) => item.id === entry.id ? { ...item, included: nextValue } : item);
      }
      const prefix = `${entry.relativePath}/`;
      return current.map((item) => item.relativePath === entry.relativePath || item.relativePath.startsWith(prefix)
        ? { ...item, included: nextValue && !item.defaultExcluded }
        : item);
    });
  };

  const clearFolder = () => {
    Alert.alert('Remove selected folder?', 'This only removes the folder from the app. It does not delete anything from your phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        void forgetLastProjectFolder();
        setRootUri(null); setRootName(''); setEntries([]); setQuery(''); setError('');
      } }
    ]);
  };

  return (
    <Screen tabScreen>
      <View style={styles.headingRow}>
        <View style={{ flex: 1 }}><SectionTitle title="Local projects" subtitle="Browse a folder on your Android device." /></View>
        {rootUri ? <Pressable onPress={() => void refresh()} disabled={scanning} style={styles.iconButton}>{scanning ? <ActivityIndicator color={colors.accent} size="small" /> : <RefreshCw color={colors.accent} size={18} />}</Pressable> : null}
      </View>

      {!rootUri ? (
        <View style={styles.hero}>
          <View style={styles.heroIcon}><FolderOpen color={colors.success} size={27} /></View>
          <Text style={styles.heroTitle}>Choose a project folder</Text>
          <Text style={styles.heroDescription}>Select a project directory such as Download/my-app or Documents/my-app. Android will ask you to grant access to that folder.</Text>
          <Pressable onPress={() => void selectFolder()} disabled={loading} style={styles.chooseButton}>
            {loading ? <ActivityIndicator color="#10251F" /> : <FolderPlus color="#10251F" size={18} />}
            <Text style={styles.chooseText}>{loading ? 'Opening folder picker…' : 'Choose project folder'}</Text>
          </Pressable>
          <Text style={styles.permissionHint}>ANDROID FOLDER ACCESS · YOUR CHOICE</Text>
        </View>
      ) : (
        <>
          <SurfaceCard style={styles.projectCard}>
            <View style={styles.projectTop}>
              <View style={styles.projectIcon}><FolderCheck color={colors.success} size={22} /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.projectName} numberOfLines={1}>{rootName}</Text>
                <Text style={styles.projectSubtitle}>Selected local folder</Text>
              </View>
              <Pressable onPress={clearFolder} style={styles.removeButton}><X color={colors.muted} size={17} /></Pressable>
            </View>
            <View style={styles.statsRow}>
              <Stat value={String(summary.includedFiles)} label="Included" />
              <Stat value={String(summary.excludedItems)} label="Excluded" />
              <Stat value={formatFileSize(summary.totalBytes)} label="Selected size" />
            </View>
            <Pressable onPress={() => void selectFolder()} disabled={loading} style={styles.changeFolderButton}>
              <FolderPlus color={colors.accent} size={15} /><Text style={styles.changeFolderText}>Change folder</Text>
            </Pressable>
          </SurfaceCard>

          <View style={styles.scanHeading}>
            <View style={{ flex: 1 }}><Text style={styles.sectionHeading}>Project files</Text><Text style={styles.sectionCaption}>{entries.length} entries scanned</Text></View>
            <View style={styles.safePill}><ShieldCheck color={colors.success} size={12} /><Text style={styles.safeText}>SAFE DEFAULTS</Text></View>
          </View>
          <View style={styles.searchBox}>
            <Search color={colors.subtle} size={17} />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search files and folders…" placeholderTextColor={colors.subtle} style={styles.searchInput} />
            {query ? <Pressable onPress={() => setQuery('')}><X color={colors.muted} size={16} /></Pressable> : null}
          </View>

          {scanning ? <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Scanning selected folder…</Text></View> : null}
          {error ? <View style={styles.errorBox}><AlertTriangle color={colors.warning} size={18} /><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => void selectFolder()}><Text style={styles.retryText}>Choose again</Text></Pressable></View> : null}
          {!scanning && visibleEntries.length === 0 ? <View style={styles.empty}><Folder color={colors.subtle} size={24} /><Text style={styles.emptyText}>{entries.length ? 'No files match your search.' : 'This folder is empty or its contents could not be read.'}</Text></View> : null}

          <View style={styles.fileList}>
            {visibleEntries.slice(0, 250).map((entry) => <FileRow key={entry.id} entry={entry} onToggle={() => toggleEntry(entry)} />)}
          </View>
          {visibleEntries.length > 250 ? <Text style={styles.limitNote}>Showing the first 250 matching entries. Search to narrow the list.</Text> : null}
          {truncated ? <View style={styles.warningBox}><AlertTriangle color={colors.warning} size={16} /><Text style={styles.warningText}>This folder is large. The scan is limited to 1,500 entries and 20 folder levels for performance.</Text></View> : null}
        </>
      )}

      {error && !rootUri ? <View style={styles.errorBox}><AlertTriangle color={colors.warning} size={18} /><Text style={styles.errorText}>{error}</Text></View> : null}
      <View style={styles.privacy}><ShieldCheck color={colors.success} size={17} /><Text style={styles.privacyText}>Only the folder you select is scanned. To publish files, use Upload project on the Overview tab. Sensitive files and generated folders are excluded by default; you can review each entry.</Text></View>
      <Text style={styles.footer}>LOCAL FOLDER BROWSER · V0.9.0</Text>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function FileRow({ entry, onToggle }: { entry: ProjectEntry; onToggle: () => void }) {
  const extension = entry.name.split('.').pop()?.toLowerCase() || '';
  const Icon = entry.isDirectory ? Folder : extension === 'json' ? FileJson : ['ts', 'tsx', 'js', 'jsx', 'dart', 'py', 'html', 'css'].includes(extension) ? FileCode2 : ['md', 'txt'].includes(extension) ? FileText : File;
  return (
    <View style={[styles.fileRow, !entry.included && styles.fileRowExcluded]}>
      <View style={[styles.fileIcon, entry.isDirectory && styles.folderIcon]}><Icon color={entry.isDirectory ? colors.accent : colors.muted} size={17} /></View>
      <View style={[styles.fileInfo, { paddingLeft: Math.min(entry.depth, 5) * 12 }]}>
        <Text style={[styles.fileName, !entry.included && styles.excludedText]} numberOfLines={1}>{entry.name}</Text>
        <Text style={styles.fileMeta} numberOfLines={1}>{entry.isDirectory ? 'Folder' : formatFileSize(entry.size)} · {entry.relativePath}</Text>
      </View>
      <Pressable onPress={onToggle} disabled={entry.defaultExcluded} accessibilityRole="checkbox" accessibilityState={{ checked: entry.included, disabled: entry.defaultExcluded }} style={[styles.checkButton, entry.included && styles.checkButtonActive, entry.defaultExcluded && styles.checkButtonLocked]}>
        {entry.defaultExcluded ? <LockKeyhole color={colors.subtle} size={12} /> : entry.included ? <Check color="#10251F" size={14} /> : <X color={colors.subtle} size={14} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconButton: { width: 40, height: 40, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: '#172943', borderWidth: 1, borderColor: '#2D4B66', borderRadius: 21, padding: 20, alignItems: 'center', gap: 12 },
  heroIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: '#203C4C', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  heroDescription: { color: '#B9C9D9', fontSize: 11, lineHeight: 18, textAlign: 'center' },
  chooseButton: { width: '100%', backgroundColor: '#9BE3C9', borderRadius: 13, padding: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  chooseText: { color: '#10251F', fontSize: 12, fontWeight: '900' },
  permissionHint: { color: '#91AFC2', fontSize: 8, fontWeight: '900', letterSpacing: 1.1 },
  projectCard: { gap: 15, padding: 14 },
  projectTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  projectIcon: { width: 43, height: 43, borderRadius: 13, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  projectName: { color: colors.text, fontSize: 14, fontWeight: '900' },
  projectSubtitle: { color: colors.subtle, fontSize: 9 },
  removeButton: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  statsRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 13 },
  stat: { flex: 1, gap: 4 },
  statValue: { color: colors.text, fontSize: 14, fontWeight: '900' },
  statLabel: { color: colors.subtle, fontSize: 9 },
  changeFolderButton: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start' },
  changeFolderText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  scanHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionHeading: { color: colors.text, fontSize: 14, fontWeight: '900' },
  sectionCaption: { color: colors.subtle, fontSize: 9, marginTop: 3 },
  safePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1B342F', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20 },
  safeText: { color: '#9BE3C9', fontSize: 8, fontWeight: '900', letterSpacing: .5 },
  searchBox: { height: 44, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9 },
  searchInput: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  loading: { paddingVertical: 20, alignItems: 'center', gap: 8 },
  loadingText: { color: colors.muted, fontSize: 10 },
  errorBox: { backgroundColor: '#34271E', borderColor: '#62452B', borderWidth: 1, borderRadius: 13, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  errorText: { color: '#F0C9A5', fontSize: 10, lineHeight: 15, flex: 1 },
  retryText: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  empty: { alignItems: 'center', gap: 8, padding: 24, backgroundColor: colors.surface, borderRadius: 14 },
  emptyText: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  fileList: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 15, overflow: 'hidden' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, minHeight: 55 },
  fileRowExcluded: { opacity: .58 },
  fileIcon: { width: 31, height: 31, borderRadius: 9, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  folderIcon: { backgroundColor: '#28345D' },
  fileInfo: { flex: 1, gap: 3 },
  fileName: { color: colors.text, fontSize: 10, fontWeight: '800' },
  excludedText: { color: colors.subtle, textDecorationLine: 'line-through' },
  fileMeta: { color: colors.subtle, fontSize: 8 },
  checkButton: { width: 27, height: 27, borderRadius: 9, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkButtonActive: { backgroundColor: '#9BE3C9', borderColor: '#9BE3C9' },
  checkButtonLocked: { backgroundColor: colors.surfaceRaised, opacity: .8 },
  limitNote: { color: colors.subtle, fontSize: 9, textAlign: 'center' },
  warningBox: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 11, backgroundColor: '#34271E', borderRadius: 12 },
  warningText: { color: '#F0C9A5', fontSize: 9, lineHeight: 14, flex: 1 },
  privacy: { flexDirection: 'row', gap: 9, alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 13, padding: 12 },
  privacyText: { color: colors.muted, fontSize: 9, lineHeight: 15, flex: 1 },
  footer: { color: colors.subtle, fontSize: 8, fontWeight: '800', letterSpacing: 1, textAlign: 'center' }
});
