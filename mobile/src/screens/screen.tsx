import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { espacio } from '@/theme/tokens';

type ScreenProps = {
  children: ReactNode;
  /** Debajo está la barra de pestañas, que ya deja libre el área de los gestos. */
  tabs?: boolean;
};

/** El marco de una pantalla con sesión: márgenes, áreas seguras y desplazamiento. */
export function Screen({ children, tabs = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { top } = insets;
  const bottom = tabs ? 0 : insets.bottom;
  return (
    // Android ya no encoge la ventana al abrir el teclado: sin esto tapa el final y no se llega a él.
    <KeyboardAvoidingView behavior="padding" style={styles.marco}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.pantalla,
          { paddingTop: top + espacio[4], paddingBottom: bottom + espacio[4] },
        ]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  marco: { flex: 1 },
  pantalla: { flexGrow: 1, gap: espacio[4], paddingHorizontal: espacio[4] },
});
