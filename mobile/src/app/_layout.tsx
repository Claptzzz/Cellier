import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { BehindSheet } from '@/components/ui/behind-sheet';
import { ToastHost } from '@/components/ui/toast';
import { crearQueryClient } from '@/query/client';
import { conectarFoco } from '@/query/focus';
import { conectarSesion } from '@/query/session';
import { mantenerDespierto } from '@/server/wake';
import { restaurarSesion, useSesion } from '@/session/session';
import { ThemeProvider, useTheme } from '@/theme/theme';

function Pantallas() {
  const { colores } = useTheme();
  const sesion = useSesion();
  // Todavía no se sabe: ni el login ni la app, para no enseñar un momento la que no toca.
  if (sesion === 'cargando') {
    return <View style={[styles.raiz, { backgroundColor: colores.surface }]} />;
  }
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.surface } }}
    >
      <Stack.Protected guard={sesion === 'abierta'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="h/[householdId]" />
        <Stack.Screen name="create" />
        <Stack.Screen name="join" />
        <Stack.Screen name="another" />
        <Stack.Screen name="requests" />
      </Stack.Protected>
      <Stack.Protected guard={sesion === 'cerrada'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/ui" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(crearQueryClient);
  // Antes que el ping, para enterarse de cuándo responde.
  useEffect(() => conectarSesion(queryClient), [queryClient]);
  // Sin esperar a ninguna pantalla: el servidor puede estar dormido.
  useEffect(() => mantenerDespierto(), []);
  useEffect(() => void restaurarSesion(), []);
  useEffect(() => conectarFoco(), []);

  return (
    <GestureHandlerRootView style={styles.raiz}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <BottomSheetModalProvider>
            <BehindSheet>
              <Pantallas />
            </BehindSheet>
          </BottomSheetModalProvider>
          <ToastHost />
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ raiz: { flex: 1 } });
