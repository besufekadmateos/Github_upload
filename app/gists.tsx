import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Globe2, Lock, Plus } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { SectionTitle } from '../src/components/SectionTitle';
import { Button, Empty, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { getTokenScopes } from '../src/services/githubService';
import { createGist, listGists } from '../src/services/repoService';
import { formatRelativeDate } from '../src/services/githubApi';

export default function GistsScreen() {
  const token = useAuthStore((s) => s.accessToken);
  const disconnect = useAuthStore((s) => s.disconnect);
  const queryClient = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [description, setDescription] = useState('');
  const [filename, setFilename] = useState('notes.md');
  const [content, setContent] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState('');

  const scopes = useQuery({ queryKey: ['token-scopes'], enabled: Boolean(token), queryFn: () => getTokenScopes(token as string), staleTime: 60000 });
  const missingScope = scopes.data !== undefined && scopes.data !== null && !scopes.data.includes('gist');
  const gists = useQuery({ queryKey: ['gists'], enabled: Boolean(token) && !missingScope, queryFn: () => listGists(token as string) });

  const create = useMutation({
    mutationFn: async () => {
      if (!filename.trim()) throw new Error('Enter a file name, for example notes.md.');
      if (!content.trim()) throw new Error('A gist needs some content.');
      return createGist(token as string, { description, public: isPublic, filename, content });
    },
    onSuccess: async (gist) => {
      await queryClient.invalidateQueries({ queryKey: ['gists'] });
      setComposing(false); setDescription(''); setContent(''); setError('');
      router.push({ pathname: '/gist', params: { id: gist.id } });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the gist.')
  });

  const reconnect = () => Alert.alert('Reconnect GitHub?', 'You will be signed out and taken to Settings. Connect again and approve the "gist" permission.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reconnect', onPress: () => { void disconnect().finally(() => router.push('/(tabs)/settings')); } }
  ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Gists', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Gists" subtitle="Small notes and code snippets you keep on GitHub." />

      {missingScope ? (
        <View style={styles.card}>
          <Text style={styles.meta}>Gists need the "gist" permission, which your current sign-in does not have.</Text>
          <Button label="Reconnect GitHub with gist permission" onPress={reconnect} />
        </View>
      ) : (
        <>
          {composing ? (
            <View style={styles.card}>
              <TextInput value={description} onChangeText={setDescription} placeholder="Description (optional)" placeholderTextColor={colors.subtle} style={styles.input} />
              <TextInput value={filename} onChangeText={setFilename} autoCapitalize="none" autoCorrect={false} placeholder="filename.ext" placeholderTextColor={colors.subtle} style={styles.input} />
              <TextInput value={content} onChangeText={setContent} multiline autoCapitalize="none" autoCorrect={false} placeholder="Content…" placeholderTextColor={colors.subtle} style={[styles.input, { minHeight: 140, paddingTop: 11, textAlignVertical: 'top', fontFamily: 'monospace' }]} />
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}><Text style={styles.title}>{isPublic ? 'Public gist' : 'Secret gist'}</Text><Text style={styles.meta}>{isPublic ? 'Listed on your profile and searchable.' : 'Not listed, but anyone with the link can see it.'}</Text></View>
                <Switch value={isPublic} onValueChange={setIsPublic} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={isPublic ? '#B4BEFF' : '#C5CCDA'} />
              </View>
              {error ? <ErrorBox message={error} /> : null}
              <View style={styles.row}>
                <Button label="Create gist" busy={create.isPending} onPress={() => { setError(''); create.mutate(); }} style={{ flex: 1 }} />
                <Button label="Cancel" variant="ghost" onPress={() => setComposing(false)} />
              </View>
            </View>
          ) : <Button label="New gist" variant="ghost" icon={<Plus color={colors.accent} size={15} />} onPress={() => setComposing(true)} />}

          {gists.isPending ? <Loading text="Loading gists…" /> : null}
          {gists.isError ? <ErrorBox message={gists.error.message} onRetry={() => gists.refetch()} /> : null}
          {gists.data?.length === 0 ? <Empty text="You have no gists yet." /> : null}
          {gists.data?.map((gist) => {
            const names = Object.keys(gist.files);
            return (
              <Pressable key={gist.id} onPress={() => router.push({ pathname: '/gist', params: { id: gist.id } })} style={[styles.card, styles.row]}>
                <FileText color={colors.accent} size={18} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.title} numberOfLines={1}>{gist.description || names[0] || 'Untitled gist'}</Text>
                  <Text style={styles.meta} numberOfLines={1}>{names.slice(0, 3).join(', ')}{names.length > 3 ? ` +${names.length - 3}` : ''} · {formatRelativeDate(gist.updated_at)}</Text>
                </View>
                {gist.public ? <Globe2 color={colors.success} size={15} /> : <Lock color={colors.warning} size={15} />}
              </Pressable>
            );
          })}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13, gap: 11 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 10, lineHeight: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
