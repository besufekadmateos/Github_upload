import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Package, Plus, Tag, Trash2 } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Empty, ErrorBox, Loading } from '../ui';
import { createRelease, deleteRelease, listReleases, listTags } from '../../services/repoService';
import { formatRelativeDate } from '../../services/githubApi';
import { usePrefsStore } from '../../store/prefsStore';

type Props = { token: string; owner: string; name: string; defaultBranch: string; canWrite: boolean; onDownloadZip?: (ref: string) => void };

export function ReleasesTab({ token, owner, name, defaultBranch, canWrite, onDownloadZip }: Props) {
  const queryClient = useQueryClient();
  const confirmDestructive = usePrefsStore((s) => s.confirmDestructive);
  const [composing, setComposing] = useState(false);
  const [tag, setTag] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [prerelease, setPrerelease] = useState(false);
  const [draft, setDraft] = useState(false);
  const [error, setError] = useState('');

  const releases = useQuery({ queryKey: ['repo-releases', owner, name], queryFn: () => listReleases(token, owner, name) });
  const tags = useQuery({ queryKey: ['repo-tags', owner, name], queryFn: () => listTags(token, owner, name) });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['repo-releases', owner, name] });
    await queryClient.invalidateQueries({ queryKey: ['repo-tags', owner, name] });
  };

  const create = useMutation({
    mutationFn: async () => {
      const t = tag.trim();
      if (!t) throw new Error('Enter a tag, for example v1.0.0.');
      if (!/^[A-Za-z0-9._\-/]+$/.test(t) || t.includes('..')) throw new Error('Tags may only contain letters, numbers, dots, hyphens, underscores and slashes.');
      await createRelease(token, owner, name, { tag_name: t, target_commitish: defaultBranch, name: title.trim() || t, body: notes.trim() || undefined, prerelease, draft });
    },
    onSuccess: async () => { setTag(''); setTitle(''); setNotes(''); setPrerelease(false); setDraft(false); setComposing(false); setError(''); await refresh(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the release.')
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteRelease(token, owner, name, id),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not delete the release.')
  });
  const askDelete = (id: number, label: string) => {
    const run = () => { setError(''); remove.mutate(id); };
    if (!confirmDestructive) { run(); return; }
    Alert.alert('Delete release?', `“${label}” will be removed. The git tag itself stays.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: run }]);
  };

  return (
    <View style={styles.wrap}>
      {canWrite ? (
        composing ? (
          <View style={styles.card}>
            <Text style={styles.label}>NEW RELEASE FROM “{defaultBranch.toUpperCase()}”</Text>
            <TextInput value={tag} onChangeText={setTag} autoCapitalize="none" autoCorrect={false} placeholder="Tag, e.g. v1.0.0" placeholderTextColor={colors.subtle} style={styles.input} />
            <TextInput value={title} onChangeText={setTitle} placeholder="Release title (optional)" placeholderTextColor={colors.subtle} style={styles.input} />
            <TextInput value={notes} onChangeText={setNotes} multiline placeholder="Release notes (leave empty to auto-generate)" placeholderTextColor={colors.subtle} style={[styles.input, { minHeight: 80, paddingTop: 11, textAlignVertical: 'top' }]} />
            <View style={styles.switchRow}><Text style={styles.title}>Pre-release</Text><Switch value={prerelease} onValueChange={setPrerelease} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={prerelease ? '#B4BEFF' : '#C5CCDA'} /></View>
            <View style={styles.switchRow}><Text style={styles.title}>Save as draft</Text><Switch value={draft} onValueChange={setDraft} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={draft ? '#B4BEFF' : '#C5CCDA'} /></View>
            <Text style={styles.meta}>Tip: a tag starting with “v” also starts your Android APK workflow, if this repository has it.</Text>
            {error ? <ErrorBox message={error} /> : null}
            <View style={styles.row}>
              <Button label="Publish release" busy={create.isPending} onPress={() => { setError(''); create.mutate(); }} style={{ flex: 1 }} />
              <Button label="Cancel" variant="ghost" onPress={() => setComposing(false)} />
            </View>
          </View>
        ) : <Button label="New release" variant="ghost" icon={<Plus color={colors.accent} size={15} />} onPress={() => setComposing(true)} />
      ) : null}
      {!composing && error ? <ErrorBox message={error} /> : null}

      <Text style={styles.label}>RELEASES</Text>
      {releases.isPending ? <Loading text="Loading releases…" /> : null}
      {releases.isError ? <ErrorBox message={releases.error.message} onRetry={() => releases.refetch()} /> : null}
      {releases.data?.length === 0 ? <Empty text="No releases yet." /> : null}
      {releases.data?.map((rel) => (
        <View key={rel.id} style={styles.card}>
          <Pressable onPress={() => Linking.openURL(rel.html_url)} style={styles.item}>
            <Package color={colors.accent} size={17} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.title}>{rel.name || rel.tag_name}</Text>
              <Text style={styles.meta}>{rel.tag_name} · {formatRelativeDate(rel.published_at || rel.created_at)}{rel.draft ? ' · draft' : ''}{rel.prerelease ? ' · pre-release' : ''}</Text>
              {rel.assets.length ? <Text style={styles.meta}>{rel.assets.length} file{rel.assets.length === 1 ? '' : 's'}: {rel.assets.slice(0, 3).map((a) => a.name).join(', ')}{rel.assets.length > 3 ? '…' : ''}</Text> : null}
            </View>
            {canWrite ? <Pressable onPress={() => askDelete(rel.id, rel.name || rel.tag_name)} hitSlop={8}><Trash2 color={colors.danger} size={16} /></Pressable> : null}
          </Pressable>
          {onDownloadZip ? (
            <Pressable onPress={() => onDownloadZip(rel.tag_name)} style={styles.asset}>
              <Text style={styles.assetText} numberOfLines={1}>⬇ Source code (ZIP) · {rel.tag_name}</Text>
              <Download color={colors.accent} size={14} />
            </Pressable>
          ) : null}
          {rel.assets.map((asset) => (
            <Pressable key={asset.id} onPress={() => Linking.openURL(asset.browser_download_url)} style={styles.asset}>
              <Text style={styles.assetText} numberOfLines={1}>⬇ {asset.name}</Text>
              <Text style={styles.meta}>{(asset.size / 1048576).toFixed(1)} MB</Text>
            </Pressable>
          ))}
        </View>
      ))}

      <Text style={styles.label}>TAGS</Text>
      {tags.isPending ? <Loading text="Loading tags…" /> : null}
      {tags.isError ? <ErrorBox message={tags.error.message} onRetry={() => tags.refetch()} /> : null}
      {tags.data?.length === 0 ? <Empty text="No tags yet." /> : null}
      {tags.data?.map((t) => (
        <View key={t.name} style={[styles.card, styles.item]}>
          <Tag color={colors.warning} size={15} />
          <Text style={[styles.title, { flex: 1 }]}>{t.name}</Text>
          <Text style={styles.meta}>{t.commit.sha.slice(0, 7)}</Text>
          {onDownloadZip ? <Pressable onPress={() => onDownloadZip(t.name)} hitSlop={8}><Download color={colors.accent} size={15} /></Pressable> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 11, fontWeight: '700' },
  meta: { color: colors.subtle, fontSize: 9, lineHeight: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  asset: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.background, borderRadius: 10, padding: 10 },
  assetText: { flex: 1, color: colors.accent, fontSize: 10, fontWeight: '700' },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
