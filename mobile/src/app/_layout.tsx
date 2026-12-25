import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ToastHost } from '@/components/ui/toast';
import { crearQueryClient } from '@/query/client';
import { conectarFoco } from '@/query/focus';
import { mantenerDespierto } from '@/server/wake';
import { restaurarSesion } from '@/session/session';
import { ThemeProvider, useTheme } from '@/theme/theme';

function Pantallas() {
  const { colores } = useTheme();
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.surface } }}
    >
      <Stack.Screen name="index" />
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/ui" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(crearQueryClient);
  // Lo primero, sin esperar a ninguna pantalla: el servidor puede estar dormido.
  useEffect(() => mantenerDespierto(), []);
  useEffect(() => void restaurarSesion(), []);
  useEffect(() => conectarFoco(), []);

  return (
    <GestureHandlerRootView style={styles.raiz}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <BottomSheetModalProvider>
            <Pantallas />
          </BottomSheetModalProvider>
          <ToastHost />
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ raiz: { flex: 1 } });
