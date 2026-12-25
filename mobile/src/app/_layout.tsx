import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { crearQueryClient } from '@/query/client';
import { conectarFoco } from '@/query/focus';

export default function RootLayout() {
  const [queryClient] = useState(crearQueryClient);
  useEffect(() => conectarFoco(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </QueryClientProvider>
  );
}
