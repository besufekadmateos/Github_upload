import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAuthStore } from '../src/store/authStore';

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  const hydrateAuth = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    void hydrateAuth();
  }, [hydrateAuth]);

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#090D16' } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="repository/create" options={{ headerShown: true, title: 'Create repository' }} />
        <Stack.Screen name="repository/[owner]/[name]" options={{ headerShown: true, title: 'Repository' }} />
        <Stack.Screen name="upload/index" options={{ headerShown: true, title: 'Upload project' }} />
      </Stack>
    </QueryClientProvider>
  );
}
