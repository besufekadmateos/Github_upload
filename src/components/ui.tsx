import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { AlertCircle } from 'lucide-react-native';
import { colors } from '../theme/colors';

export function Button({ label, onPress, icon, variant = 'primary', disabled, busy, style }: {
  label: string; onPress: () => void; icon?: ReactNode; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; busy?: boolean; style?: ViewStyle;
}) {
  const isPrimary = variant === 'primary';
  const textColor = isPrimary ? '#11182D' : variant === 'danger' ? colors.danger : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [styles.button, isPrimary && styles.primary, variant === 'ghost' && styles.ghost, variant === 'danger' && styles.danger, (disabled || busy) && { opacity: 0.5 }, pressed && { opacity: 0.8 }, style]}
    >
      {busy ? <ActivityIndicator size="small" color={textColor} /> : icon}
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.muted}>{text}</Text></View>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errorBox}>
      <AlertCircle color={colors.danger} size={16} />
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.errorText}>{message}</Text>
        {onRetry ? <Pressable onPress={onRetry}><Text style={styles.retry}>Try again</Text></Pressable> : null}
      </View>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <View style={styles.empty}><Text style={styles.muted}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  button: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primary: { backgroundColor: '#B4BEFF' },
  ghost: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  danger: { backgroundColor: '#351F2A', borderWidth: 1, borderColor: '#663443' },
  buttonText: { fontSize: 11, fontWeight: '900' },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 30, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: '#28345D', borderColor: '#586AAB' },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  chipTextActive: { color: '#E1E5FF' },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 30 },
  muted: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  errorBox: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#351F2A', borderWidth: 1, borderColor: '#663443' },
  errorText: { color: '#FFC4CB', fontSize: 10, lineHeight: 15 },
  retry: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  empty: { padding: 24, alignItems: 'center', backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border }
});
