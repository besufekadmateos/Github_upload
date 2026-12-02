import { useState } from 'react';
import { Alert, Image, StyleSheet, Text, TextInput, View, Pressable } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, UserMinus, UserPlus } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Chip, Empty, ErrorBox, Loading } from '../ui';
import { Collaborator, RepoRole, cancelInvitation, listCollaborators, listInvitations, removeCollaborator, setCollaborator } from '../../services/repoService';
import { formatRelativeDate } from '../../services/githubApi';

type Props = { token: string; owner: string; name: string; me?: string };

const ROLES: Array<[RepoRole, string]> = [['pull', 'Read'], ['triage', 'Triage'], ['push', 'Write'], ['maintain', 'Maintain'], ['admin', 'Admin']];
const roleOf = (c: Collaborator): RepoRole => c.permissions?.admin ? 'admin' : c.permissions?.maintain ? 'maintain' : c.permissions?.push ? 'push' : c.permissions?.triage ? 'triage' : 'pull';
const roleLabel = (role: string) => ROLES.find(([key]) => key === role)?.[1] ?? role;

export function AccessTab({ token, owner, name, me }: Props) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<RepoRole>('push');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const people = useQuery({ queryKey: ['repo-collaborators', owner, name], queryFn: () => listCollaborators(token, owner, name) });
  const invites = useQuery({ queryKey: ['repo-invitations', owner, name], queryFn: () => listInvitations(token, owner, name), retry: false });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['repo-collaborators', owner, name] });
    await queryClient.invalidateQueries({ queryKey: ['repo-invitations', owner, name] });
  };
  const fail = (e: unknown) => { setNotice(''); setError(e instanceof Error ? e.message : 'Something went wrong.'); };

  const invite = useMutation({
    mutationFn: async () => {
      const u = username.trim().replace(/^@/, '');
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(u)) throw new Error('Enter a valid GitHub username.');
      await setCollaborator(token, owner, name, u, role);
      return u;
    },
    onSuccess: async (u) => { setUsername(''); setError(''); setNotice(`Invitation sent to ${u}. They must accept it on GitHub.`); await refresh(); },
    onError: fail
  });
  const changeRole = useMutation({
    mutationFn: ({ login, next }: { login: string; next: RepoRole }) => setCollaborator(token, owner, name, login, next),
    onSuccess: async () => { setError(''); setNotice('Role updated.'); await refresh(); },
    onError: fail
  });
  const remove = useMutation({
    mutationFn: (login: string) => removeCollaborator(token, owner, name, login),
    onSuccess: async () => { setError(''); setNotice('Collaborator removed.'); await refresh(); },
    onError: fail
  });
  const cancel = useMutation({
    mutationFn: (id: number) => cancelInvitation(token, owner, name, id),
    onSuccess: async () => { setError(''); setNotice('Invitation cancelled.'); await refresh(); },
    onError: fail
  });

  const askRemove = (login: string) => Alert.alert('Remove collaborator?', `${login} will lose access to this repository.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { setError(''); remove.mutate(login); } }]);
  const askRole = (login: string, current: RepoRole, next: RepoRole) => {
    if (next === current) return;
    Alert.alert('Change role?', `${login}: ${roleLabel(current)} → ${roleLabel(next)}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Change', onPress: () => { setError(''); changeRole.mutate({ login, next }); } }]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <Text style={styles.label}>INVITE A COLLABORATOR</Text>
        <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="GitHub username" placeholderTextColor={colors.subtle} style={styles.input} />
        <View style={styles.chips}>{ROLES.map(([key, label]) => <Chip key={key} label={label} active={role === key} onPress={() => setRole(key)} />)}</View>
        <Text style={styles.meta}>Triage and Maintain exist for organization repositories; on personal repositories every collaborator has write access.</Text>
        <Button label="Send invitation" icon={<UserPlus color="#11182D" size={15} />} busy={invite.isPending} onPress={() => { setError(''); setNotice(''); invite.mutate(); }} />
      </View>

      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {error ? <ErrorBox message={error} /> : null}

      <Text style={styles.label}>PEOPLE WITH ACCESS</Text>
      {people.isPending ? <Loading text="Loading collaborators…" /> : null}
      {people.isError ? <ErrorBox message={people.error.message} onRetry={() => people.refetch()} /> : null}
      {people.data?.length === 0 ? <Empty text="No collaborators." /> : null}
      {people.data?.map((person) => {
        const current = roleOf(person);
        const isOwnerRow = person.login.toLowerCase() === owner.toLowerCase();
        return (
          <View key={person.login} style={styles.card}>
            <View style={styles.row}>
              <Image source={{ uri: person.avatar_url }} style={styles.avatar} />
              <View style={{ flex: 1 }}><Text style={styles.title}>{person.login}{person.login === me ? ' (you)' : ''}</Text><Text style={styles.meta}>{isOwnerRow ? 'Owner' : roleLabel(current)}</Text></View>
              {!isOwnerRow && person.login !== me ? <Pressable onPress={() => askRemove(person.login)} hitSlop={8}><UserMinus color={colors.danger} size={17} /></Pressable> : null}
            </View>
            {!isOwnerRow && person.login !== me ? <View style={styles.chips}>{ROLES.map(([key, label]) => <Chip key={key} label={label} active={current === key} onPress={() => askRole(person.login, current, key)} />)}</View> : null}
          </View>
        );
      })}

      {invites.data?.length ? <Text style={styles.label}>PENDING INVITATIONS</Text> : null}
      {invites.data?.map((inv) => (
        <View key={inv.id} style={[styles.card, styles.row]}>
          <Clock color={colors.warning} size={16} />
          <View style={{ flex: 1 }}><Text style={styles.title}>{inv.invitee?.login ?? 'Invited user'}</Text><Text style={styles.meta}>{inv.permissions} · invited {formatRelativeDate(inv.created_at)}</Text></View>
          <Pressable onPress={() => { setError(''); cancel.mutate(inv.id); }} hitSlop={8}><Text style={styles.cancel}>Cancel</Text></Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  avatar: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.surfaceRaised },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 9, lineHeight: 14 },
  ok: { color: colors.success, fontSize: 10, fontWeight: '700' },
  cancel: { color: colors.danger, fontSize: 10, fontWeight: '800' },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
