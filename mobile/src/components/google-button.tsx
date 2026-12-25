import { Image, Pressable, StyleSheet, useWindowDimensions } from 'react-native';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme/theme';
import { espacio, radio, TACTO } from '@/theme/tokens';

/**
 * Los colores los fija Google, no la paleta: developers.google.com/identity/branding-guidelines.
 * La G es la de su paquete oficial y no se puede recolorear.
 */
const GOOGLE = {
  claro: { fondo: '#FFFFFF', pulsado: '#F2F2F2', borde: '#747775', texto: '#1F1F1F' },
  oscuro: { fondo: '#131314', pulsado: '#2A2A2B', borde: '#8E918F', texto: '#E3E3E3' },
} as const;

export function GoogleButton({ onPress, busy }: { onPress: () => void; busy: boolean }) {
  const { esquema } = useTheme();
  const { fontScale } = useWindowDimensions();
  const colores = GOOGLE[esquema];
  const lado = Math.round(20 * fontScale);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continuar con Google"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.boton,
        { backgroundColor: pressed ? colores.pulsado : colores.fondo, borderColor: colores.borde },
      ]}
    >
      <Image source={require('../../assets/google-g.png')} style={{ width: lado, height: lado }} />
      <Text variant="enfasis" style={[styles.texto, { color: colores.texto }]}>
        Continuar con Google
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: {
    minHeight: TACTO,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacio[3],
    paddingHorizontal: espacio[3],
    paddingVertical: espacio[2],
    borderWidth: 1,
    borderRadius: radio.md,
  },
  texto: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
});
