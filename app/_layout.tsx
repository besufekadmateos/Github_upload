import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuthStore } from '../src/store/authStore';
import { usePrefsStore } from '../src/store/prefsStore';

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  const hydrateAuth = useAuthStore((state) => state.hydrate);
  const hydratePrefs = usePrefsStore((state) => state.hydrate);
  const authReady = useAuthStore((state) => state.isHydrated);

  useEffect(() => {
    void hydrateAuth();
    void hydratePrefs();
  }, [hydrateAuth, hydratePrefs]);

  // Do not draw any screen until the saved sign-in has been restored, so the app never flashes a logged-out state.
  if (!authReady) {
    return (
      <View style={{ flex: 1, backgroundColor: '#090D16', alignItems: 'center', justifyContent: 'center' }}>
        <StatusBar style="light" />
        <ActivityIndicator color="#B4BEFF" />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#090D16' } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="repository/create" options={{ headerShown: true, title: 'Create repository' }} />
        <Stack.Screen name="repository/[owner]/[name]" options={{ headerShown: true, title: 'Repository' }} />
        <Stack.Screen name="upload/index" options={{ headerShown: true, title: 'Upload project' }} />
        <Stack.Screen name="upload-file" options={{ headerShown: true, title: 'Upload a file' }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
        <Stack.Screen name="starred" options={{ headerShown: true, title: 'Starred' }} />
        <Stack.Screen name="compare" options={{ headerShown: true, title: 'Compare' }} />
        <Stack.Screen name="issue" options={{ headerShown: true, title: 'Issue' }} />
        <Stack.Screen name="commit" options={{ headerShown: true, title: 'Commit' }} />
        <Stack.Screen name="pull" options={{ headerShown: true, title: 'Pull request' }} />
        <Stack.Screen name="history" options={{ headerShown: true, title: 'Upload history' }} />
      </Stack>
    </QueryClientProvider>
  );
}
