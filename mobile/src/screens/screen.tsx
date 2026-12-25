import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { espacio } from '@/theme/tokens';

/** El marco de una pantalla con sesión: márgenes, áreas seguras y desplazamiento. */
export function Screen({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={[
        styles.pantalla,
        { paddingTop: top + espacio[4], paddingBottom: bottom + espacio[4] },
      ]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flexGrow: 1, gap: espacio[4], paddingHorizontal: espacio[4] },
});
