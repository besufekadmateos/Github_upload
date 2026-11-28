import { ReactNode } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

export function EmptyState({
  icon,
  title,
  description,
  footer
}: {
  icon: ReactNode;
  title: string;
  description: string;
  footer?: string;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.icon}>{icon}</View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 11
  },
  icon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: { color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 19, textAlign: 'center' },
  footer: { color: colors.subtle, fontSize: 10, textAlign: 'center', marginTop: 4 }
});
