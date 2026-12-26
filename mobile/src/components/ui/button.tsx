import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio, TACTO, type TonoTexto } from '@/theme/tokens';

import { Icon, type IconName } from './icon';
import { Text } from './text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

type ButtonProps = {
  /** Verbo y resultado: "Guardar cambios", no "Enviar". */
  label: string;
  /** Lo que dice TalkBack, si lo visible no basta. Tiene que contener `label`. */
  spoken?: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  /** Lleva fuera de la app: TalkBack lo anuncia como enlace. */
  link?: boolean;
  /** Ocupa todo el ancho. */
  block?: boolean;
};

export function Button({
  label,
  spoken = label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  block = false,
  link = false,
}: ButtonProps) {
  const { colores } = useTheme();
  const inerte = disabled || loading;
  const tono: TonoTexto =
    variant === 'primary' ? 'accentContrast' : variant === 'danger' ? 'dangerContrast' : 'text';
  const relleno = {
    primary: colores.accent,
    danger: colores.danger,
    secondary: colores.surfaceRaised,
    ghost: 'transparent',
  }[variant];
  const solido = variant === 'primary' || variant === 'danger';

  return (
    <Pressable
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: inerte, busy: loading }}
      disabled={inerte}
      onPress={onPress}
      style={({ pressed }) => [
        styles.boton,
        block && styles.bloque,
        {
          backgroundColor: pressed && !solido ? colores.surfaceSunken : relleno,
          borderColor: variant === 'secondary' ? colores.borderStrong : 'transparent',
        },
        pressed && styles.pulsado,
        pressed && solido && styles.pulsadoSolido,
        disabled && styles.apagado,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colores[tono]} />
      ) : (
        icon && <Icon name={icon} size={18} tone={tono} />
      )}
      <Text variant="enfasis" tone={tono} style={styles.etiqueta}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: {
    minHeight: TACTO,
    maxWidth: '100%',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacio[2],
    paddingHorizontal: espacio[4],
    paddingVertical: espacio[2],
    borderWidth: 1,
    borderRadius: radio.md,
  },
  bloque: { alignSelf: 'stretch' },
  pulsado: { transform: [{ translateY: 1 }] },
  pulsadoSolido: { opacity: 0.85 },
  apagado: { opacity: 0.45 },
  // Encoge y parte línea: con la fuente al máximo, truncar esconde qué hace el botón.
  etiqueta: { flexShrink: 1, textAlign: 'center' },
});
