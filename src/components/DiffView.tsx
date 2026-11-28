import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { colors } from '../theme/colors';
import type { ChangedFile } from '../services/repoService';

const STATUS_COLOR: Record<string, string> = { added: colors.success, removed: colors.danger, modified: colors.warning, renamed: colors.accent };

export function DiffFile({ file }: { file: ChangedFile }) {
  const [open, setOpen] = useState(false);
  const lines = (file.patch ?? '').split('\n');
  const shown = lines.slice(0, 400);
  return (
    <View style={styles.card}>
      <Pressable onPress={() => setOpen(!open)} style={styles.head}>
        {open ? <ChevronDown color={colors.muted} size={15} /> : <ChevronRight color={colors.muted} size={15} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name} numberOfLines={1}>{file.filename}</Text>
          <Text style={[styles.meta, { color: STATUS_COLOR[file.status] ?? colors.muted }]}>{file.status} · <Text style={{ color: colors.success }}>+{file.additions}</Text> <Text style={{ color: colors.danger }}>-{file.deletions}</Text></Text>
        </View>
      </Pressable>
      {open ? (
        file.patch ? (
          <View style={styles.patch}>
            {shown.map((line, index) => (
              <Text key={index} style={[styles.line, line.startsWith('+') && styles.add, line.startsWith('-') && styles.del, line.startsWith('@@') && styles.hunk]}>{line || ' '}</Text>
            ))}
            {lines.length > shown.length ? <Text style={styles.meta}>… diff truncated, open on GitHub for the rest</Text> : null}
          </View>
        ) : <Text style={[styles.meta, { padding: 12 }]}>No text diff available (binary or very large file).</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11 },
  name: { color: colors.text, fontSize: 11, fontWeight: '700' },
  meta: { color: colors.subtle, fontSize: 9 },
  patch: { backgroundColor: colors.background, paddingVertical: 6 },
  line: { color: '#C9D1E6', fontSize: 9, lineHeight: 14, fontFamily: 'monospace', paddingHorizontal: 10 },
  add: { backgroundColor: '#12301F', color: '#9BE7B8' },
  del: { backgroundColor: '#3A1B24', color: '#F3A3AD' },
  hunk: { color: colors.accent, backgroundColor: '#1A2340' }
});
