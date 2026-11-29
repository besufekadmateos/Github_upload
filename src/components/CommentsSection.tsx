import { useState } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Trash2 } from 'lucide-react-native';
import { colors } from './../theme/colors';
import { Button, Empty, ErrorBox, Loading } from './ui';
import { commentOnIssue, deleteIssueComment, listIssueComments } from '../services/repoService';
import { formatRelativeDate } from '../services/githubApi';
import { useAuthStore } from '../store/authStore';

/** Comment thread + composer shared by issues and pull requests (GitHub treats both as issues). */
export function CommentsSection({ token, owner, name, number }: { token: string; owner: string; name: string; number: number }) {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.user?.login);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const key = ['repo-comments', owner, name, number];
  const query = useQuery({ queryKey: key, queryFn: () => listIssueComments(token, owner, name, number) });

  const post = useMutation({
    mutationFn: async () => {
      if (!text.trim()) throw new Error('Write a comment first.');
      await commentOnIssue(token, owner, name, number, text);
    },
    onSuccess: async () => { setText(''); setError(''); await queryClient.invalidateQueries({ queryKey: key }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not post the comment.')
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteIssueComment(token, owner, name, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not delete the comment.')
  });

  const askDelete = (id: number) => Alert.alert('Delete comment?', 'This removes your comment from GitHub.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(id) }
  ]);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>COMMENTS{query.data ? ` · ${query.data.length}` : ''}</Text>
      {query.isPending ? <Loading text="Loading comments…" /> : null}
      {query.isError ? <ErrorBox message={query.error.message} onRetry={() => query.refetch()} /> : null}
      {query.data?.length === 0 ? <Empty text="No comments yet." /> : null}
      {query.data?.map((comment) => (
        <View key={comment.id} style={styles.card}>
          <View style={styles.head}>
            {comment.user?.avatar_url ? <Image source={{ uri: comment.user.avatar_url }} style={styles.avatar} /> : null}
            <Pressable onPress={() => Linking.openURL(comment.html_url)} style={{ flex: 1 }}>
              <Text style={styles.author}>{comment.user?.login ?? 'unknown'} <Text style={styles.meta}>· {formatRelativeDate(comment.created_at)}</Text></Text>
            </Pressable>
            {me && comment.user?.login === me ? <Pressable onPress={() => askDelete(comment.id)} hitSlop={8}><Trash2 color={colors.danger} size={15} /></Pressable> : null}
          </View>
          <Text selectable style={styles.body}>{comment.body}</Text>
        </View>
      ))}
      <View style={styles.card}>
        <TextInput value={text} onChangeText={setText} multiline placeholder="Add a comment…" placeholderTextColor={colors.subtle} style={styles.input} />
        {error ? <ErrorBox message={error} /> : null}
        <Button label="Comment" icon={<Send color="#11182D" size={14} />} busy={post.isPending} onPress={() => { setError(''); post.mutate(); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 9 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 22, height: 22, borderRadius: 7 },
  author: { color: colors.text, fontSize: 11, fontWeight: '800' },
  meta: { color: colors.subtle, fontSize: 9, fontWeight: '500' },
  body: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  input: { minHeight: 80, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, padding: 11, color: colors.text, fontSize: 11, textAlignVertical: 'top' }
});
