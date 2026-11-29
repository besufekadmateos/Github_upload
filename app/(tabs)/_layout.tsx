import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, GitFork, FolderGit2, Settings } from 'lucide-react-native';
import { colors } from '../../src/theme/colors';

const active = colors.accent;
const inactive = '#748198';

export default function TabLayout() {
  // On Android the system navigation bar (buttons or gesture pill) overlaps the app edge-to-edge,
  // so the tab bar must grow by the bottom inset and keep its icons above it.
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0E1624',
          borderTopColor: '#202D42',
          borderTopWidth: 1,
          height: 58 + bottom,
          paddingTop: 8,
          paddingBottom: bottom,
          elevation: 0
        },
        tabBarActiveTintColor: active,
        tabBarInactiveTintColor: inactive,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700', marginTop: 2 }
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: ({ color, size }) => <Home color={color} size={size} /> }} />
      <Tabs.Screen name="repositories" options={{ title: 'Repositories', tabBarIcon: ({ color, size }) => <GitFork color={color} size={size} /> }} />
      <Tabs.Screen name="projects" options={{ title: 'Projects', tabBarIcon: ({ color, size }) => <FolderGit2 color={color} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }} />
    </Tabs>
  );
}
