import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { DiffFile } from '../src/components/DiffView';
import { Button, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { getCommit } from '../src/services/repoService';
import { formatRelativeDate } from '../src/services/githubApi';

export default function CommitScreen() {
  const { owner, name, sha } = useLocalSearchParams<{ owner: string; name: string; sha: string }>();
  const token = useAuthStore((s) => s.accessToken);
  const query = useQuery({ queryKey: ['repo-commit', owner, name, sha], enabled: Boolean(token && owner && name && sha), queryFn: () => getCommit(token as string, owner, name, sha) });
  const c = query.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: `Commit ${String(sha).slice(0, 7)}`, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      {query.isPending ? <Loading text="Loading commit…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {c ? (
        <>
          <View style={styles.card}>
            <Text style={styles.message} selectable>{c.commit.message}</Text>
            <View style={styles.who}>
              {c.author?.avatar_url ? <Image source={{ uri: c.author.avatar_url }} style={styles.avatar} /> : null}
              <Text style={styles.meta}>{c.author?.login || c.commit.author?.name || 'Unknown'} · {formatRelativeDate(c.commit.author?.date)} · {c.sha.slice(0, 7)}</Text>
            </View>
            {c.stats ? <Text style={styles.meta}>{c.files?.length ?? 0} files · <Text style={{ color: colors.success }}>+{c.stats.additions}</Text> <Text style={{ color: colors.danger }}>-{c.stats.deletions}</Text></Text> : null}
          </View>
          {c.files?.map((file) => <DiffFile key={file.filename} file={file} />)}
          <Button label="Open on GitHub" variant="ghost" icon={<ExternalLink color={colors.accent} size={15} />} onPress={() => Linking.openURL(c.html_url)} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  message: { color: colors.text, fontSize: 12, lineHeight: 18, fontWeight: '700' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 22, height: 22, borderRadius: 7 },
  meta: { color: colors.subtle, fontSize: 10 }
});
