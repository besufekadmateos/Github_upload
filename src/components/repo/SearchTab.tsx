import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { FileCode2, Search } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Empty, ErrorBox, Loading } from '../ui';
import { searchCode } from '../../services/repoService';

type Props = { token: string; owner: string; name: string; onOpenFile: (path: string) => void };

export function SearchTab({ token, owner, name, onOpenFile }: Props) {
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState('');
  const query = useQuery({
    queryKey: ['repo-search', owner, name, submitted],
    enabled: submitted.length >= 2,
    queryFn: () => searchCode(token, owner, name, submitted)
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.search}>
        <Search color={colors.subtle} size={16} />
        <TextInput value={input} onChangeText={setInput} onSubmitEditing={() => setSubmitted(input.trim())} returnKeyType="search" autoCapitalize="none" autoCorrect={false} placeholder="Search code in this repository…" placeholderTextColor={colors.subtle} style={styles.input} />
        {input ? <Pressable onPress={() => setSubmitted(input.trim())}><Text style={styles.go}>Search</Text></Pressable> : null}
      </View>
      <Text style={styles.meta}>Searches file contents on the default branch. Very new commits and large files may not be indexed yet.</Text>
      {submitted.length === 1 ? <Text style={styles.meta}>Type at least 2 characters.</Text> : null}
      {query.isFetching ? <Loading text="Searching…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.data && query.data.items.length === 0 ? <Empty text={`No code matches for “${submitted}”.`} /> : null}
      {query.data?.items.length ? <Text style={styles.meta}>{query.data.total} match{query.data.total === 1 ? '' : 'es'}{query.data.total > query.data.items.length ? ` · showing ${query.data.items.length}` : ''}</Text> : null}
      {query.data?.items.map((item) => (
        <Pressable key={item.sha + item.path} onPress={() => onOpenFile(item.path)} style={styles.card}>
          <FileCode2 color={colors.accent} size={16} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.meta} numberOfLines={1}>{item.path}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  search: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 11, paddingVertical: 0 },
  go: { color: colors.accent, fontSize: 10, fontWeight: '900' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  title: { color: colors.text, fontSize: 11, fontWeight: '700' },
  meta: { color: colors.subtle, fontSize: 10, lineHeight: 15 }
});
