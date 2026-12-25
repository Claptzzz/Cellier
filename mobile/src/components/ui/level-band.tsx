import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/theme';
import { radio } from '@/theme/tokens';

export type LevelState = 'ok' | 'warn' | 'danger' | 'empty';

const ESTADO: Record<LevelState, string> = {
  ok: 'nivel suficiente',
  warn: 'nivel bajo',
  danger: 'agotado o vencido',
  empty: 'sin existencias',
};

type LevelBandProps = {
  /** Nombre del artículo, para la etiqueta accesible. */
  item: string;
  state: LevelState;
  /**
   * Porcentaje respecto del nivel objetivo, o null si el hogar no lo definió. Sin objetivo no
   * hay proporción que dibujar: 0 diría "no queda nada" cuando lo cierto es que no se sabe.
   */
  level: number | null;
};

/**
 * El elemento firma: la altura dice cuánto queda y el color, el estado. El canal de fondo es
 * lo que permite leer la proporción. Nunca va en el reporte de compras, donde el denominador
 * es otro.
 */
export function LevelBand({ item, state, level }: LevelBandProps) {
  const { colores } = useTheme();
  const vacio = state === 'empty';
  const porcentaje = vacio ? 0 : level === null ? 100 : Math.min(100, Math.max(0, level));
  // Sin objetivo, neutro y nunca ok: no puede verse mejor surtido que uno medido al 75%.
  const color = level === null || vacio ? colores.borderStrong : colores[state];

  const altura = useSharedValue(porcentaje);
  useEffect(() => {
    // Reanimated se salta la animación si el sistema pide reducir el movimiento.
    altura.set(withTiming(porcentaje, { duration: 200, easing: Easing.out(Easing.exp) }));
  }, [altura, porcentaje]);
  const animado = useAnimatedStyle(() => ({ height: `${altura.get()}%` }));

  const estado =
    level === null
      ? `${vacio ? 'sin existencias' : 'hay existencias'}, sin nivel objetivo definido`
      : `${Math.round(porcentaje)}% restante, ${ESTADO[state]}`;
  return (
    <View
      testID="level-band"
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${item}: ${estado}`}
      style={[styles.canal, { backgroundColor: colores.surfaceSunken }]}
    >
      {!vacio && (
        <Animated.View
          testID="level-band-fill"
          style={[styles.relleno, { backgroundColor: color }, animado]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  canal: {
    width: 4,
    minHeight: 32,
    alignSelf: 'stretch',
    overflow: 'hidden',
    borderRadius: radio.pill,
  },
  // Absoluto: en el flujo, un alto en % dentro de una fila de alto automático la estira sin fin.
  // El mínimo distingue "queda poquísimo" de "no hay".
  relleno: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 4,
    borderRadius: radio.pill,
  },
});
