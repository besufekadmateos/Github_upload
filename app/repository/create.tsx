import { useState } from 'react';
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View, StyleSheet } from 'react-native';
import { Stack, router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Globe2, LockKeyhole, PlusCircle, ShieldCheck } from 'lucide-react-native';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { SurfaceCard } from '../../src/components/SurfaceCard';
import { colors } from '../../src/theme/colors';
import { createRepository } from '../../src/services/githubApi';
import { useAuthStore } from '../../src/store/authStore';

export default function CreateRepository() {
  const token = useAuthStore((state) => state.accessToken);
  const isConnected = useAuthStore((state) => state.isConnected);
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [initializeReadme, setInitializeReadme] = useState(true);
  const [validationError, setValidationError] = useState('');

  const mutation = useMutation({
    mutationFn: () => createRepository(token as string, { name: name.trim(), description, private: isPrivate, auto_init: initializeReadme }),
    onSuccess: async (repo) => {
      await queryClient.invalidateQueries({ queryKey: ['github-repositories', token] });
      await queryClient.invalidateQueries({ queryKey: ['github-dashboard-repositories', token] });
      router.replace({ pathname: '/repository/[owner]/[name]', params: { owner: repo.owner.login, name: repo.name } });
    }
  });

  const submit = () => {
    setValidationError('');
    if (!isConnected || !token) { setValidationError('Connect your GitHub account before creating a repository.'); return; }
    if (!name.trim()) { setValidationError('Repository name is required.'); return; }
    if (!/^[A-Za-z0-9._-]+$/.test(name.trim())) { setValidationError('Use only letters, numbers, dots, hyphens, and underscores in the repository name.'); return; }
    if (name.trim() === '.' || name.trim() === '..') { setValidationError('Choose a different repository name.'); return; }
    mutation.mutate();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Create repository', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Create a repository" subtitle="Create a new repository directly in your connected GitHub account." />
      <SurfaceCard style={styles.form}>
        <View style={styles.field}><Text style={styles.label}>REPOSITORY NAME *</Text><TextInput value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} placeholder="my-awesome-project" placeholderTextColor={colors.subtle} style={styles.input} maxLength={100} /></View>
        <View style={styles.field}><Text style={styles.label}>DESCRIPTION</Text><TextInput value={description} onChangeText={setDescription} placeholder="What is this repository about?" placeholderTextColor={colors.subtle} style={[styles.input, styles.descriptionInput]} multiline maxLength={350} /></View>
        <View style={styles.field}><Text style={styles.label}>VISIBILITY</Text>
          <View style={styles.visibilityChoices}>
            <Pressable onPress={() => setIsPrivate(false)} style={[styles.visibilityChoice, !isPrivate && styles.visibilityChoiceActive]}><Globe2 color={!isPrivate ? colors.success : colors.muted} size={17} /><View style={{ flex: 1, gap: 2 }}><Text style={styles.choiceTitle}>Public</Text><Text style={styles.choiceDescription}>Anyone can see this repository</Text></View>{!isPrivate ? <Check color={colors.success} size={17} /> : null}</Pressable>
            <Pressable onPress={() => setIsPrivate(true)} style={[styles.visibilityChoice, isPrivate && styles.visibilityChoiceActive]}><LockKeyhole color={isPrivate ? colors.warning : colors.muted} size={17} /><View style={{ flex: 1, gap: 2 }}><Text style={styles.choiceTitle}>Private</Text><Text style={styles.choiceDescription}>Only you and collaborators can see it</Text></View>{isPrivate ? <Check color={colors.success} size={17} /> : null}</Pressable>
          </View>
        </View>
        <View style={styles.switchRow}><View style={{ flex: 1, gap: 4 }}><Text style={styles.choiceTitle}>Initialize with README</Text><Text style={styles.choiceDescription}>Create the first commit so the repository is ready to use.</Text></View><Switch value={initializeReadme} onValueChange={setInitializeReadme} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={initializeReadme ? '#B4BEFF' : '#C5CCDA'} /></View>
      </SurfaceCard>
      <View style={styles.permissionNote}><ShieldCheck color={colors.success} size={17} /><Text style={styles.permissionText}>GitHub will create this repository in your account. Your app uses the permissions you approved when connecting.</Text></View>
      {validationError || mutation.isError ? <View style={styles.errorBox}><Text style={styles.errorText}>{validationError || (mutation.error instanceof Error ? mutation.error.message : 'Repository creation failed.')}</Text></View> : null}
      <Pressable onPress={submit} disabled={mutation.isPending} style={({ pressed }) => [styles.createButton, mutation.isPending && styles.disabled, pressed && { opacity: 0.8 }]}>
        {mutation.isPending ? <ActivityIndicator color="#11182D" size="small" /> : <PlusCircle color="#11182D" size={18} />}
        <Text style={styles.createButtonText}>{mutation.isPending ? 'Creating repository…' : 'Create repository'}</Text>
      </Pressable>
      <Text style={styles.footer}>You can change repository settings later on GitHub.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 17 }, field: { gap: 8 }, label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, input: { minHeight: 45, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, color: colors.text, fontSize: 11 }, descriptionInput: { minHeight: 82, paddingTop: 12, textAlignVertical: 'top' },
  visibilityChoices: { gap: 8 }, visibilityChoice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 11, backgroundColor: colors.background }, visibilityChoiceActive: { borderColor: '#586AAB', backgroundColor: '#202B4A' }, choiceTitle: { color: colors.text, fontSize: 10, fontWeight: '800' }, choiceDescription: { color: colors.muted, fontSize: 9, lineHeight: 14 }, switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  permissionNote: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 12 }, permissionText: { color: colors.muted, fontSize: 9, lineHeight: 15, flex: 1 }, errorBox: { backgroundColor: '#351F2A', borderWidth: 1, borderColor: '#663443', borderRadius: 11, padding: 12 }, errorText: { color: '#FFC4CB', fontSize: 10, lineHeight: 15 }, createButton: { minHeight: 48, backgroundColor: '#B4BEFF', borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }, createButtonText: { color: '#11182D', fontSize: 11, fontWeight: '900' }, disabled: { opacity: 0.55 }, footer: { color: colors.subtle, fontSize: 9, textAlign: 'center' }
});
