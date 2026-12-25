import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio } from '@/theme/tokens';

/** Apoyada en el estante: un canto duro de 1px, nunca una sombra difusa. */
export function Card({ children, padded = true }: { children: ReactNode; padded?: boolean }) {
  const { colores, sombras } = useTheme();
  return (
    <View
      style={[
        styles.tarjeta,
        padded && styles.relleno,
        {
          backgroundColor: colores.surfaceRaised,
          borderColor: colores.border,
          boxShadow: sombras.canto,
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: { borderWidth: 1, borderRadius: radio.lg },
  relleno: { padding: espacio[4] },
});
