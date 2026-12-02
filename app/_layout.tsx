import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuthStore } from '../src/store/authStore';
import { usePrefsStore } from '../src/store/prefsStore';
import { clearQueryCache, restoreQueryCache, startQueryPersistence } from '../src/services/queryPersistence';

export default function RootLayout() {
  // Keep results in memory for a day so restored (offline) data is not discarded while no screen shows it.
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } } }));
  const [cacheReady, setCacheReady] = useState(false);
  const hydrateAuth = useAuthStore((state) => state.hydrate);
  const hydratePrefs = usePrefsStore((state) => state.hydrate);
  const authReady = useAuthStore((state) => state.isHydrated);
  const prefsReady = usePrefsStore((state) => state.hydrated);
  const offlineCache = usePrefsStore((state) => state.offlineCache);
  const token = useAuthStore((state) => state.accessToken);
  const login = useAuthStore((state) => state.user?.login);

  useEffect(() => {
    void hydrateAuth();
    void hydratePrefs();
  }, [hydrateAuth, hydratePrefs]);

  // Offline cache: restore saved results before the first screen, then keep saving while signed in.
  useEffect(() => {
    if (!authReady || !prefsReady) return;
    if (!token || !login) {
      queryClient.clear();            // never show another account's data
      void clearQueryCache();
      setCacheReady(true);
      return;
    }
    if (!offlineCache) {
      void clearQueryCache();
      setCacheReady(true);
      return;
    }
    let cancelled = false;
    let stop: (() => void) | undefined;
    const timeout = new Promise<number>((resolve) => setTimeout(() => resolve(0), 4000));
    void Promise.race([restoreQueryCache(queryClient, token, login), timeout]).finally(() => {
      if (cancelled) return;
      setCacheReady(true);
      stop = startQueryPersistence(queryClient, token, login);
    });
    return () => { cancelled = true; stop?.(); };
  }, [authReady, prefsReady, token, login, offlineCache, queryClient]);

  // Do not draw any screen until the saved sign-in has been restored, so the app never flashes a logged-out state.
  if (!authReady || !prefsReady || !cacheReady) {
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
        <Stack.Screen name="gists" options={{ headerShown: true, title: 'Gists' }} />
        <Stack.Screen name="gist" options={{ headerShown: true, title: 'Gist' }} />
        <Stack.Screen name="upload-versions" options={{ headerShown: true, title: 'Upload ZIP versions' }} />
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
