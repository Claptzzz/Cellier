import { useEffect } from 'react';
import { type DimensionValue, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/theme';
import { radio } from '@/theme/tokens';

type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  /** Uno por pantalla: el resto pasa null, o el lector diría "Cargando" por cada línea. */
  label?: string | null;
};

/**
 * "Todavía no lo sé": ocupa el sitio del contenido mientras llega. Nunca significa "vacío".
 * Va en `border` y no en `surfaceSunken`, que en oscuro no se distingue del fondo.
 */
export function Skeleton({ width = '100%', height = 16, label = null }: SkeletonProps) {
  const { colores } = useTheme();
  const quieto = useReducedMotion();
  const opacidad = useSharedValue(1);

  useEffect(() => {
    if (quieto) return;
    opacidad.set(withRepeat(withTiming(0.5, { duration: 700 }), -1, true));
    return () => cancelAnimation(opacidad);
  }, [opacidad, quieto]);
  const animado = useAnimatedStyle(() => ({ opacity: opacidad.get() }));

  return (
    <Animated.View
      testID="skeleton"
      accessible={label !== null}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label === null ? 'no-hide-descendants' : 'yes'}
      style={[styles.base, { width, height, backgroundColor: colores.border }, animado]}
    />
  );
}

const styles = StyleSheet.create({ base: { borderRadius: radio.sm } });
