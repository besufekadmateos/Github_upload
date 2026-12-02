import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { Chip, ErrorBox, Loading } from './ui';
import { colors } from '../theme/colors';
import { listBranches, listUploadableRepositories } from '../services/githubService';
import type { GitHubRepository } from '../services/githubApi';
import { usePrefsStore } from '../store/prefsStore';

type Props = {
  token: string;
  repo: GitHubRepository | null;
  branch: string;
  disabled?: boolean;
  onRepoChange: (repo: GitHubRepository | null) => void;
  onBranchChange: (branch: string) => void;
  /** Branch names of the selected repository (empty list = the repository has no commits yet). */
  onBranchesLoaded?: (names: string[]) => void;
};

/** Pick a repository (favorites and recent first) and a branch. */
export function RepoBranchPicker({ token, repo, branch, disabled, onRepoChange, onBranchChange, onBranchesLoaded }: Props) {
  const favorites = usePrefsStore((s) => s.favorites);
  const recent = usePrefsStore((s) => s.recentRepos);
  const [repos, setRepos] = useState<GitHubRepository[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [branches, setBranches] = useState<string[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    listUploadableRepositories(token)
      .then((items) => {
        if (!active) return;
        const writable = items.filter((item) => (item as { permissions?: { push?: boolean } }).permissions?.push !== false);
        const rank = (n: string) => (favorites.includes(n) ? 0 : recent.includes(n) ? 1 : 2);
        writable.sort((a, b) => rank(a.full_name) - rank(b.full_name));
        setRepos(writable);
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : 'Could not load repositories.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (item: GitHubRepository) => {
    onRepoChange(item); setQuery(''); setError(''); setBranches(null);
    onBranchChange(item.default_branch || 'main');
    try {
      const names = await listBranches(token, item.owner.login, item.name);
      setBranches(names);
      onBranchesLoaded?.(names);
      if (names.length && !names.includes(item.default_branch)) onBranchChange(names[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load branches.');
    }
  };

  const matches = useMemo(() => repos.filter((r) => r.full_name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8), [repos, query]);

  return (
    <View style={{ gap: 10 }}>
      {repo ? (
        <View style={styles.selected}>
          <View style={{ flex: 1 }}><Text style={styles.title}>{repo.full_name}</Text><Text style={styles.meta}>{repo.private ? 'Private' : 'Public'} repository</Text></View>
          {!disabled ? <Pressable onPress={() => { onRepoChange(null); setBranches(null); onBranchesLoaded?.([]); }} hitSlop={8}><X color={colors.muted} size={16} /></Pressable> : null}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={styles.search}><Search color={colors.subtle} size={16} /><TextInput value={query} onChangeText={setQuery} placeholder="Search your repositories…" placeholderTextColor={colors.subtle} autoCapitalize="none" style={styles.input} /></View>
          {loading ? <Loading text="Loading repositories…" /> : matches.map((item) => (
            <Pressable key={item.id} onPress={() => void choose(item)} style={styles.row}>
              <Text style={styles.title} numberOfLines={1}>{item.full_name}</Text>
              <Text style={styles.meta}>{favorites.includes(item.full_name) ? 'favorite' : item.private ? 'private' : 'public'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {repo ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>BRANCH</Text>
          {branches && branches.length ? (
            <View style={styles.chips}>{branches.map((b) => <Chip key={b} label={b} active={b === branch} onPress={() => !disabled && onBranchChange(b)} />)}</View>
          ) : (
            <TextInput value={branch} onChangeText={onBranchChange} editable={!disabled} autoCapitalize="none" placeholder={repo.default_branch || 'main'} placeholderTextColor={colors.subtle} style={styles.textInput} />
          )}
        </View>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  selected: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  search: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 10 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  textInput: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, color: colors.text, fontSize: 11 }
});
