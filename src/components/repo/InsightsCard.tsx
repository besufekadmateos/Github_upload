import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { getCommitActivity, listContributors } from '../../services/repoService';

/** Contributors and 52-week commit activity for the Overview tab. Fails quietly: it is optional info. */
export function InsightsCard({ token, owner, name }: { token: string; owner: string; name: string }) {
  const people = useQuery({ queryKey: ['repo-contributors', owner, name], queryFn: () => listContributors(token, owner, name), retry: false });
  const activity = useQuery({ queryKey: ['repo-activity', owner, name], queryFn: () => getCommitActivity(token, owner, name), retry: false, refetchInterval: (q) => (q.state.data === null ? 4000 : false) });

  const weeks = activity.data ?? [];
  const max = Math.max(1, ...weeks);
  if (people.isError && activity.isError) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.label}>COMMIT ACTIVITY · LAST 52 WEEKS</Text>
      {weeks.length ? (
        <>
          <View style={styles.bars}>
            {weeks.map((count, index) => <View key={index} style={[styles.bar, { height: Math.max(2, (count / max) * 44), opacity: count ? 1 : 0.35 }]} />)}
          </View>
          <Text style={styles.meta}>{weeks.reduce((a, b) => a + b, 0)} commits · busiest week {max}</Text>
        </>
      ) : <Text style={styles.meta}>{activity.isError ? 'Activity is unavailable.' : 'GitHub is still computing activity…'}</Text>}

      {people.data?.length ? (
        <>
          <Text style={[styles.label, { marginTop: 4 }]}>TOP CONTRIBUTORS</Text>
          {people.data.slice(0, 6).map((p) => (
            <Pressable key={p.login} onPress={() => Linking.openURL(p.html_url)} style={styles.person}>
              <Image source={{ uri: p.avatar_url }} style={styles.avatar} />
              <Text style={styles.name}>{p.login}</Text>
              <Text style={styles.meta}>{p.contributions} commits</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  bars: { height: 46, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, backgroundColor: colors.accent, borderRadius: 2 },
  meta: { color: colors.subtle, fontSize: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 24, height: 24, borderRadius: 8, backgroundColor: colors.surfaceRaised },
  name: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '700' }
});
