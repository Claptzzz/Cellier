import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio, tamano, type TonoTexto } from '@/theme/tokens';

import { Icon, type IconName } from './icon';
import { Text } from './text';

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

/**
 * Cada estado lleva un icono de SILUETA propia, porque en gris y con deuteranopía los tres
 * tonos son iguales. neutral y accent no son estados: rotulan categorías y van sin icono.
 */
const TONOS = {
  neutral: { texto: 'textMuted', fondo: 'surfaceSunken', icono: null },
  accent: { texto: 'accent', fondo: 'accentWeak', icono: null },
  ok: { texto: 'ok', fondo: 'okWeak', icono: 'check' },
  warn: { texto: 'warn', fondo: 'warnWeak', icono: 'warning' },
  danger: { texto: 'danger', fondo: 'dangerWeak', icono: 'x-circle' },
} as const satisfies Record<
  BadgeTone,
  { texto: TonoTexto; fondo: string; icono: IconName | null }
>;

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const { colores } = useTheme();
  const { texto, fondo, icono } = TONOS[tone];
  return (
    <View
      style={[
        styles.pildora,
        {
          backgroundColor: colores[fondo],
          borderColor: tone === 'neutral' ? colores.border : 'transparent',
        },
      ]}
    >
      {icono && <Icon name={icono} size={13} tone={texto} />}
      <Text variant="etiqueta" tone={texto} style={styles.texto}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pildora: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacio[1],
    paddingHorizontal: espacio[2],
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: radio.pill,
  },
  texto: { flexShrink: 1, fontSize: tamano.xs },
});
