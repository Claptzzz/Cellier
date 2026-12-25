import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme/theme';
import { radio, TACTO } from '@/theme/tokens';

import { Icon, type IconName } from './icon';

type IconButtonProps = {
  name: IconName;
  /** Obligatorio: sin texto visible es lo único que anuncia un lector de pantalla. */
  label: string;
  onPress: () => void;
  variant?: 'ghost' | 'solid';
  disabled?: boolean;
};

export function IconButton({
  name,
  label,
  onPress,
  variant = 'ghost',
  disabled = false,
}: IconButtonProps) {
  const { colores } = useTheme();
  const solido = variant === 'solid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.boton,
        {
          borderColor: solido ? colores.borderStrong : 'transparent',
          backgroundColor: pressed
            ? colores.surfaceSunken
            : solido
              ? colores.surfaceRaised
              : 'transparent',
        },
        disabled && styles.apagado,
      ]}
    >
      <Icon name={name} tone={solido ? 'text' : 'textMuted'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: {
    minWidth: TACTO,
    minHeight: TACTO,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radio.sm,
  },
  apagado: { opacity: 0.45 },
});
