import { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';

/**
 * Standard screen. The top inset is handled by SafeAreaView; the bottom inset is added to the scroll
 * padding so the last item is never hidden behind Android's navigation buttons or gesture bar.
 * (Tab screens already sit above the tab bar, which handles its own bottom inset.)
 */
export function Screen({
  children,
  contentStyle,
  scroll = true,
  tabScreen = false
}: {
  children: ReactNode;
  contentStyle?: ViewStyle;
  scroll?: boolean;
  tabScreen?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const bottomPad = 34 + (tabScreen ? 0 : insets.bottom);
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : <View style={{ flex: 1, paddingBottom: tabScreen ? 0 : insets.bottom }}>{children}</View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 20, paddingTop: 14, gap: 20 }
});
