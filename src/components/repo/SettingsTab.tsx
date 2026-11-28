import { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, Save, Trash2 } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Chip, ErrorBox } from '../ui';
import type { GitHubRepository } from '../../services/githubApi';
import { deleteRepository, replaceTopics, updateRepository } from '../../services/repoService';
import { usePrefsStore } from '../../store/prefsStore';

type Props = { token: string; repo: GitHubRepository; branches: string[] };

export function SettingsTab({ token, repo, branches }: Props) {
  const queryClient = useQueryClient();
  const favorites = usePrefsStore((s) => s.favorites);
  const toggleFavorite = usePrefsStore((s) => s.toggleFavorite);
  const owner = repo.owner.login;

  const [name, setName] = useState(repo.name);
  const [description, setDescription] = useState(repo.description ?? '');
  const [homepage, setHomepage] = useState('');
  const [isPrivate, setIsPrivate] = useState(repo.private);
  const [defaultBranch, setDefaultBranch] = useState(repo.default_branch);
  const [topics, setTopics] = useState((repo.topics ?? []).join(', '));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['github-repositories'] });
    await queryClient.invalidateQueries({ queryKey: ['github-dashboard-repositories'] });
    await queryClient.invalidateQueries({ queryKey: ['github-repository'] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const trimmed = name.trim();
      if (!/^[A-Za-z0-9._-]+$/.test(trimmed) || trimmed === '.' || trimmed === '..') throw new Error('Repository name may only contain letters, numbers, dots, hyphens and underscores.');
      const updated = await updateRepository(token, owner, repo.name, {
        name: trimmed,
        description: description.trim(),
        private: isPrivate,
        default_branch: defaultBranch,
        ...(homepage.trim() ? { homepage: homepage.trim() } : {})
      });
      const topicList = Array.from(new Set(topics.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))).slice(0, 20);
      const before = (repo.topics ?? []).join(',');
      if (topicList.join(',') !== before) await replaceTopics(token, owner, updated.name, topicList);
      return updated;
    },
    onSuccess: async (updated) => {
      setSaved('Settings saved.'); setError('');
      await refreshAll();
      if (updated.name !== repo.name) router.replace({ pathname: '/repository/[owner]/[name]', params: { owner, name: updated.name } });
    },
    onError: (e) => { setSaved(''); setError(e instanceof Error ? e.message : 'Could not save settings.'); }
  });

  const archive = useMutation({
    mutationFn: () => updateRepository(token, owner, repo.name, { archived: true }),
    onSuccess: async () => { await refreshAll(); setSaved('Repository archived (read-only).'); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not archive.')
  });

  const remove = useMutation({
    mutationFn: () => deleteRepository(token, owner, repo.name),
    onSuccess: async () => { await refreshAll(); router.replace('/repositories'); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not delete the repository.')
  });

  const confirmArchive = () => Alert.alert('Archive repository?', 'Archived repositories become read-only. You can unarchive on GitHub.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Archive', style: 'destructive', onPress: () => archive.mutate() }
  ]);

  const canDelete = deleteConfirm.trim() === repo.full_name;
  const isFav = favorites.includes(repo.full_name);

  return (
    <View style={styles.wrap}>
      <Button label={isFav ? 'Remove from favorites' : 'Add to favorites'} variant="ghost" onPress={() => toggleFavorite(repo.full_name)} />

      <View style={styles.card}>
        <Field label="NAME"><TextInput value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} style={styles.input} /></Field>
        <Field label="DESCRIPTION"><TextInput value={description} onChangeText={setDescription} multiline style={[styles.input, { minHeight: 70, paddingTop: 11, textAlignVertical: 'top' }]} placeholder="What is this repository about?" placeholderTextColor={colors.subtle} /></Field>
        <Field label="WEBSITE (OPTIONAL)"><TextInput value={homepage} onChangeText={setHomepage} autoCapitalize="none" keyboardType="url" style={styles.input} placeholder="https://" placeholderTextColor={colors.subtle} /></Field>
        <Field label="TOPICS (COMMA SEPARATED)"><TextInput value={topics} onChangeText={setTopics} autoCapitalize="none" style={styles.input} placeholder="react-native, tools" placeholderTextColor={colors.subtle} /></Field>
        {branches.length > 1 ? (
          <Field label="DEFAULT BRANCH"><View style={styles.chips}>{branches.map((b) => <Chip key={b} label={b} active={b === defaultBranch} onPress={() => setDefaultBranch(b)} />)}</View></Field>
        ) : null}
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 3 }}><Text style={styles.title}>Private repository</Text><Text style={styles.meta}>Changing visibility affects who can see the code.</Text></View>
          <Switch value={isPrivate} onValueChange={setIsPrivate} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={isPrivate ? '#B4BEFF' : '#C5CCDA'} />
        </View>
        {saved ? <Text style={styles.ok}>{saved}</Text> : null}
        {error ? <ErrorBox message={error} /> : null}
        <Button label="Save changes" icon={<Save color="#11182D" size={15} />} busy={save.isPending} onPress={() => { setError(''); setSaved(''); save.mutate(); }} />
      </View>

      <View style={[styles.card, styles.dangerCard]}>
        <Text style={styles.dangerTitle}>DANGER ZONE</Text>
        <Button label="Archive repository" variant="danger" icon={<Archive color={colors.danger} size={15} />} busy={archive.isPending} disabled={repo.archived} onPress={confirmArchive} />
        <Text style={styles.meta}>Delete permanently — this cannot be undone. Type <Text style={styles.strong}>{repo.full_name}</Text> to confirm. GitHub only allows this if the app was authorized with the delete_repo scope (add it to GITHUB_SCOPES in src/config/github.ts, then reconnect).</Text>
        <TextInput value={deleteConfirm} onChangeText={setDeleteConfirm} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder={repo.full_name} placeholderTextColor={colors.subtle} />
        <Button label="Delete repository" variant="danger" icon={<Trash2 color={colors.danger} size={15} />} disabled={!canDelete} busy={remove.isPending} onPress={() => remove.mutate()} />
      </View>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ gap: 7 }}><Text style={styles.label}>{label}</Text>{children}</View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  card: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 14 },
  dangerCard: { borderColor: '#663443' },
  dangerTitle: { color: colors.danger, fontSize: 9, fontWeight: '900', letterSpacing: 1.3 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, color: colors.text, fontSize: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  strong: { color: colors.text, fontWeight: '800' },
  ok: { color: colors.success, fontSize: 10, fontWeight: '700' }
});
