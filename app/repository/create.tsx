import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View, StyleSheet } from 'react-native';
import { Stack, router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Globe2, LockKeyhole, PlusCircle, ShieldCheck, X } from 'lucide-react-native';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { SurfaceCard } from '../../src/components/SurfaceCard';
import { Chip } from '../../src/components/ui';
import { colors } from '../../src/theme/colors';
import { useAuthStore } from '../../src/store/authStore';
import { createRepo, listGitignoreTemplates, listLicenseTemplates, listOrganizations } from '../../src/services/repoService';

const POPULAR_GITIGNORE = ['Node', 'Python', 'Android', 'Java', 'Swift', 'Go', 'Rust', 'Dart', 'Unity', 'VisualStudio'];

export default function CreateRepository() {
  const token = useAuthStore((state) => state.accessToken);
  const isConnected = useAuthStore((state) => state.isConnected);
  const me = useAuthStore((state) => state.user?.login);
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [topics, setTopics] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [initializeReadme, setInitializeReadme] = useState(true);
  const [owner, setOwner] = useState<string>('');            // '' = personal account
  const [gitignore, setGitignore] = useState('');
  const [gitignoreQuery, setGitignoreQuery] = useState('');
  const [license, setLicense] = useState('');
  const [uploadAfter, setUploadAfter] = useState(false);
  const [validationError, setValidationError] = useState('');

  const orgs = useQuery({ queryKey: ['create-orgs'], enabled: Boolean(token), queryFn: () => listOrganizations(token as string), staleTime: 300000 });
  const gitignores = useQuery({ queryKey: ['create-gitignores'], enabled: Boolean(token), queryFn: () => listGitignoreTemplates(token as string), staleTime: 3600000, retry: false });
  const licenses = useQuery({ queryKey: ['create-licenses'], enabled: Boolean(token), queryFn: () => listLicenseTemplates(token as string), staleTime: 3600000, retry: false });

  const gitignoreMatches = useMemo(() => {
    const all = gitignores.data ?? [];
    const q = gitignoreQuery.trim().toLowerCase();
    if (!q) return POPULAR_GITIGNORE.filter((item) => all.includes(item));
    return all.filter((item) => item.toLowerCase().includes(q)).slice(0, 10);
  }, [gitignores.data, gitignoreQuery]);

  const mutation = useMutation({
    mutationFn: () => createRepo(token as string, {
      owner: owner || undefined, name: name.trim(), description, private: isPrivate, auto_init: initializeReadme,
      gitignore_template: gitignore || undefined, license_template: license || undefined,
      topics: Array.from(new Set(topics.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))).slice(0, 20)
    }),
    onSuccess: async (repo) => {
      await queryClient.invalidateQueries({ queryKey: ['github-repositories'] });
      await queryClient.invalidateQueries({ queryKey: ['github-dashboard-repositories'] });
      if (uploadAfter) router.replace({ pathname: '/upload', params: { repo: repo.full_name } });
      else router.replace({ pathname: '/repository/[owner]/[name]', params: { owner: repo.owner.login, name: repo.name } });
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

  const forcedInit = Boolean(gitignore || license);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Create repository', headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.text, fontSize: 14 } }} />
      <SectionTitle title="Create a repository" subtitle="Set it up with a README, .gitignore and licence in one step." />
      <SurfaceCard style={styles.form}>
        {orgs.data?.length ? (
          <View style={styles.field}><Text style={styles.label}>OWNER</Text>
            <View style={styles.chips}>
              <Chip label={me ? `${me} (you)` : 'You'} active={owner === ''} onPress={() => setOwner('')} />
              {orgs.data.map((org) => <Chip key={org.login} label={org.login} active={owner === org.login} onPress={() => setOwner(org.login)} />)}
            </View>
          </View>
        ) : null}
        <View style={styles.field}><Text style={styles.label}>REPOSITORY NAME *</Text><TextInput value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} placeholder="my-awesome-project" placeholderTextColor={colors.subtle} style={styles.input} maxLength={100} /></View>
        <View style={styles.field}><Text style={styles.label}>DESCRIPTION</Text><TextInput value={description} onChangeText={setDescription} placeholder="What is this repository about?" placeholderTextColor={colors.subtle} style={[styles.input, styles.descriptionInput]} multiline maxLength={350} /></View>
        <View style={styles.field}><Text style={styles.label}>TOPICS (COMMA SEPARATED, OPTIONAL)</Text><TextInput value={topics} onChangeText={setTopics} autoCapitalize="none" placeholder="react-native, tools" placeholderTextColor={colors.subtle} style={styles.input} /></View>
        <View style={styles.field}><Text style={styles.label}>VISIBILITY</Text>
          <View style={styles.visibilityChoices}>
            <Pressable onPress={() => setIsPrivate(false)} style={[styles.visibilityChoice, !isPrivate && styles.visibilityChoiceActive]}><Globe2 color={!isPrivate ? colors.success : colors.muted} size={17} /><View style={{ flex: 1, gap: 2 }}><Text style={styles.choiceTitle}>Public</Text><Text style={styles.choiceDescription}>Anyone can see this repository</Text></View>{!isPrivate ? <Check color={colors.success} size={17} /> : null}</Pressable>
            <Pressable onPress={() => setIsPrivate(true)} style={[styles.visibilityChoice, isPrivate && styles.visibilityChoiceActive]}><LockKeyhole color={isPrivate ? colors.warning : colors.muted} size={17} /><View style={{ flex: 1, gap: 2 }}><Text style={styles.choiceTitle}>Private</Text><Text style={styles.choiceDescription}>Only you and collaborators can see it</Text></View>{isPrivate ? <Check color={colors.success} size={17} /> : null}</Pressable>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>.GITIGNORE TEMPLATE (OPTIONAL)</Text>
          {gitignore ? (
            <View style={styles.chips}><Pressable onPress={() => setGitignore('')} style={styles.selected}><Text style={styles.selectedText}>{gitignore}</Text><X color={colors.accent} size={13} /></Pressable></View>
          ) : (
            <>
              <TextInput value={gitignoreQuery} onChangeText={setGitignoreQuery} autoCapitalize="none" autoCorrect={false} placeholder="Search templates (Node, Python, Android…)" placeholderTextColor={colors.subtle} style={styles.input} />
              <View style={styles.chips}>{gitignoreMatches.map((item) => <Chip key={item} label={item} onPress={() => { setGitignore(item); setGitignoreQuery(''); }} />)}</View>
              {gitignores.isError ? <Text style={styles.choiceDescription}>Templates could not be loaded. You can add a .gitignore after creating the repository.</Text> : null}
            </>
          )}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>LICENCE (OPTIONAL)</Text>
          <View style={styles.chips}>
            <Chip label="None" active={license === ''} onPress={() => setLicense('')} />
            {licenses.data?.map((item) => <Chip key={item.key} label={item.spdx_id || item.name} active={license === item.key} onPress={() => setLicense(item.key)} />)}
          </View>
          {license ? <Text style={styles.choiceDescription}>{licenses.data?.find((item) => item.key === license)?.name}</Text> : null}
        </View>

        <View style={styles.switchRow}><View style={{ flex: 1, gap: 4 }}><Text style={styles.choiceTitle}>Initialize with README</Text><Text style={styles.choiceDescription}>{forcedInit ? 'On automatically because a .gitignore or licence needs a first commit.' : 'Create the first commit so the repository is ready to use.'}</Text></View><Switch value={initializeReadme || forcedInit} disabled={forcedInit} onValueChange={setInitializeReadme} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={initializeReadme || forcedInit ? '#B4BEFF' : '#C5CCDA'} /></View>
        <View style={styles.switchRow}><View style={{ flex: 1, gap: 4 }}><Text style={styles.choiceTitle}>Upload files right after creating</Text><Text style={styles.choiceDescription}>Opens the upload screen with this repository selected.</Text></View><Switch value={uploadAfter} onValueChange={setUploadAfter} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={uploadAfter ? '#B4BEFF' : '#C5CCDA'} /></View>
      </SurfaceCard>
      <View style={styles.permissionNote}><ShieldCheck color={colors.success} size={17} /><Text style={styles.permissionText}>GitHub will create this repository in {owner ? `the ${owner} organization` : 'your account'}. Your app uses the permissions you approved when connecting.</Text></View>
      {validationError || mutation.isError ? <View style={styles.errorBox}><Text style={styles.errorText}>{validationError || (mutation.error instanceof Error ? mutation.error.message : 'Repository creation failed.')}</Text></View> : null}
      <Pressable onPress={submit} disabled={mutation.isPending} style={({ pressed }) => [styles.createButton, mutation.isPending && styles.disabled, pressed && { opacity: 0.8 }]}>
        {mutation.isPending ? <ActivityIndicator color="#11182D" size="small" /> : <PlusCircle color="#11182D" size={18} />}
        <Text style={styles.createButtonText}>{mutation.isPending ? 'Creating repository…' : 'Create repository'}</Text>
      </Pressable>
      <Text style={styles.footer}>You can change repository settings later in the repository's Settings tab.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 17 }, field: { gap: 8 }, label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, input: { minHeight: 45, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, color: colors.text, fontSize: 11 }, descriptionInput: { minHeight: 82, paddingTop: 12, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  selected: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 30, backgroundColor: '#28345D', borderWidth: 1, borderColor: '#586AAB' },
  selectedText: { color: '#E1E5FF', fontSize: 10, fontWeight: '800' },
  visibilityChoices: { gap: 8 }, visibilityChoice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 11, backgroundColor: colors.background }, visibilityChoiceActive: { borderColor: '#586AAB', backgroundColor: '#202B4A' }, choiceTitle: { color: colors.text, fontSize: 10, fontWeight: '800' }, choiceDescription: { color: colors.muted, fontSize: 9, lineHeight: 14 }, switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  permissionNote: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 12 }, permissionText: { color: colors.muted, fontSize: 9, lineHeight: 15, flex: 1 }, errorBox: { backgroundColor: '#351F2A', borderWidth: 1, borderColor: '#663443', borderRadius: 11, padding: 12 }, errorText: { color: '#FFC4CB', fontSize: 10, lineHeight: 15 }, createButton: { minHeight: 48, backgroundColor: '#B4BEFF', borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }, createButtonText: { color: '#11182D', fontSize: 11, fontWeight: '900' }, disabled: { opacity: 0.55 }, footer: { color: colors.subtle, fontSize: 9, textAlign: 'center' }
});
