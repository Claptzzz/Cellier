import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme } from '@/theme/theme';
import { textos, type TonoTexto, type VarianteTexto } from '@/theme/tokens';

export type TextProps = RNTextProps & {
  variant?: VarianteTexto;
  tone?: TonoTexto;
};

/** Todo texto de la app pasa por aquí: así ninguno se queda con Roboto. */
export function Text({ variant = 'cuerpo', tone = 'text', style, ...resto }: TextProps) {
  const { colores } = useTheme();
  return <RNText {...resto} style={[textos[variant], { color: colores[tone] }, style]} />;
}
