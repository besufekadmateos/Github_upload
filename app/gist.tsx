import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Screen } from '../src/components/Screen';
import { Button, ErrorBox, Loading } from '../src/components/ui';
import { colors } from '../src/theme/colors';
import { useAuthStore } from '../src/store/authStore';
import { deleteGist, getGist, updateGist } from '../src/services/repoService';

export default function GistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const key = ['gist', id];
  const [editing, setEditing] = useState<string | null>(null);   // file being edited
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newContent, setNewContent] = useState('');
  const [description, setDescription] = useState<string | null>(null);
  const [error, setError] = useState('');

  const gist = useQuery({ queryKey: key, enabled: Boolean(token && id), queryFn: () => getGist(token as string, id) });
  const done = async () => { setEditing(null); setAdding(false); setNewName(''); setNewContent(''); setDescription(null); setError(''); await queryClient.invalidateQueries({ queryKey: key }); await queryClient.invalidateQueries({ queryKey: ['gists'] }); };
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong.');

  const save = useMutation({
    mutationFn: async (input: Parameters<typeof updateGist>[2]) => updateGist(token as string, id, input),
    onSuccess: done, onError: fail
  });
  const removeGist = useMutation({
    mutationFn: () => deleteGist(token as string, id),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['gists'] }); router.back(); },
    onError: fail
  });

  const askDeleteGist = () => Alert.alert('Delete this gist?', 'This cannot be undone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeGist.mutate() }]);
  const askDeleteFile = (name: string) => Alert.alert('Delete file?', `"${name}" will be removed from the gist.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { setError(''); save.mutate({ files: { [name]: null } }); } }]);

  const g = gist.data;
  const files = g ? Object.values(g.files) : [];

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Gist', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      {gist.isPending ? <Loading text="Loading gist…" /> : null}
      {gist.isError ? <ErrorBox message={gist.error.message} onRetry={() => gist.refetch()} /> : null}
      {g ? (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>DESCRIPTION</Text>
            <TextInput value={description ?? g.description ?? ''} onChangeText={setDescription} placeholder="Add a description" placeholderTextColor={colors.subtle} style={styles.input} />
            {description !== null && description !== (g.description ?? '') ? <Button label="Save description" busy={save.isPending} onPress={() => { setError(''); save.mutate({ description }); }} /> : null}
            <Text style={styles.meta}>{g.public ? 'Public' : 'Secret'} gist · {files.length} file{files.length === 1 ? '' : 's'}</Text>
          </View>

          {files.map((file) => (
            <View key={file.filename} style={styles.card}>
              <View style={styles.row}>
                <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>{file.filename}</Text>
                {file.language ? <Text style={styles.meta}>{file.language}</Text> : null}
              </View>
              {editing === file.filename ? (
                <>
                  <TextInput value={draft} onChangeText={setDraft} multiline autoCapitalize="none" autoCorrect={false} style={[styles.input, { minHeight: 180, paddingTop: 11, textAlignVertical: 'top', fontFamily: 'monospace' }]} />
                  <View style={styles.row}>
                    <Button label="Save file" busy={save.isPending} onPress={() => { setError(''); save.mutate({ files: { [file.filename]: { content: draft } } }); }} style={{ flex: 1 }} />
                    <Button label="Cancel" variant="ghost" onPress={() => setEditing(null)} />
                  </View>
                </>
              ) : (
                <>
                  {file.truncated ? <Text style={styles.warn}>This file is large and shown truncated. Open it on GitHub to edit it safely.</Text> : null}
                  <View style={styles.code}><Text selectable style={styles.codeText}>{(file.content ?? '').slice(0, 20000) || '(empty file)'}</Text></View>
                  <View style={styles.row}>
                    <Button label="Edit" variant="ghost" icon={<Pencil color={colors.accent} size={14} />} disabled={Boolean(file.truncated)} onPress={() => { setDraft(file.content ?? ''); setEditing(file.filename); }} style={{ flex: 1, minHeight: 38 }} />
                    {files.length > 1 ? <Button label="Delete file" variant="danger" icon={<Trash2 color={colors.danger} size={14} />} onPress={() => askDeleteFile(file.filename)} style={{ flex: 1, minHeight: 38 }} /> : null}
                  </View>
                </>
              )}
            </View>
          ))}

          {adding ? (
            <View style={styles.card}>
              <TextInput value={newName} onChangeText={setNewName} autoCapitalize="none" autoCorrect={false} placeholder="new-file.ext" placeholderTextColor={colors.subtle} style={styles.input} />
              <TextInput value={newContent} onChangeText={setNewContent} multiline autoCapitalize="none" autoCorrect={false} placeholder="Content…" placeholderTextColor={colors.subtle} style={[styles.input, { minHeight: 120, paddingTop: 11, textAlignVertical: 'top', fontFamily: 'monospace' }]} />
              <View style={styles.row}>
                <Button label="Add file" busy={save.isPending} onPress={() => { if (!newName.trim() || !newContent.trim()) { setError('Enter a file name and some content.'); return; } setError(''); save.mutate({ files: { [newName.trim()]: { content: newContent } } }); }} style={{ flex: 1 }} />
                <Button label="Cancel" variant="ghost" onPress={() => setAdding(false)} />
              </View>
            </View>
          ) : <Button label="Add a file" variant="ghost" icon={<Plus color={colors.accent} size={15} />} onPress={() => setAdding(true)} />}

          {error ? <ErrorBox message={error} /> : null}
          <Button label="Open on GitHub" variant="ghost" icon={<ExternalLink color={colors.accent} size={14} />} onPress={() => Linking.openURL(g.html_url)} />
          <Button label="Delete gist" variant="danger" icon={<Trash2 color={colors.danger} size={14} />} busy={removeGist.isPending} onPress={askDeleteGist} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 13, gap: 11 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 10 },
  warn: { color: colors.warning, fontSize: 10, fontWeight: '700' },
  code: { backgroundColor: colors.background, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 11 },
  codeText: { color: '#D6DCF0', fontSize: 10, lineHeight: 15, fontFamily: 'monospace' },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
