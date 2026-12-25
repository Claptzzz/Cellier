import * as Haptics from 'expo-haptics';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, familia, radio, TACTO, tamano } from '@/theme/tokens';

import { Icon } from './icon';
import { acotar, formatearEditable, leerCantidad, redondear } from './quantity';
import { Text } from './text';

/**
 * Un cambio de cantidad, diciendo CÓMO se hizo: la API trata distinto las dos escrituras (D2).
 * Un toque en − o + es relativo y compone con el de otro miembro; un número escrito a mano es
 * absoluto y depende de lo que se tenía delante.
 */
export type QuantityChange = {
  readonly value: number;
  /** Cuánto se sumó o restó de verdad, o null si el número se escribió a mano. */
  readonly delta: number | null;
};

type QuantityStepperProps = {
  /** Qué se está contando: "Cantidad de leche". */
  label: string;
  value: number;
  unit: string;
  onChange: (cambio: QuantityChange) => void;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
};

/** El número central deja de crecer aquí: más grande, los dos botones se salen de la fila. */
const ESCALA_MAXIMA = 1.5;
const ANCHO_CENTRO = 84;

export function QuantityStepper({
  label,
  value,
  unit,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  disabled = false,
}: QuantityStepperProps) {
  const { colores } = useTheme();
  const { fontScale } = useWindowDimensions();
  const campo = useRef<ComponentRef<typeof TextInput>>(null);
  // null = nadie está escribiendo, y se muestra `value`. Así un valor corregido desde fuera
  // (la respuesta del servidor, un conflicto) se ve siempre, sin pisar a quien escribe.
  const [borrador, setBorrador] = useState<string | null>(null);
  const [enfocado, setEnfocado] = useState(false);
  const escala = Math.min(Math.max(fontScale, 1), ESCALA_MAXIMA);

  const escrito = borrador === null ? null : leerCantidad(borrador);

  const confirmar = () => {
    setBorrador(null);
    if (escrito === null) return;
    const siguiente = acotar(escrito, min, max);
    if (siguiente !== value) onChange({ value: siguiente, delta: null });
  };

  const mover = (paso: number) => {
    const base = escrito ?? value;
    const siguiente = acotar(base + paso, min, max);
    // Con un número a medio escribir, el resultado parte de él: es una escritura absoluta.
    const aMano = base !== value;
    setBorrador(null);
    campo.current?.blur();
    if (siguiente === value) return;
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick).catch(() => {});
    // El delta real y no el pedido: quitar 1 con 0,5 en la mano quita 0,5.
    onChange({ value: siguiente, delta: aMano ? null : redondear(siguiente - value) });
  };

  const actual = escrito ?? value;
  const boton = (icono: 'minus' | 'plus', nombre: string, paso: number, tope: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={nombre}
      accessibilityState={{ disabled: disabled || tope }}
      disabled={disabled || tope}
      onPress={() => mover(paso)}
      style={({ pressed }) => [
        styles.boton,
        icono === 'minus' ? styles.izquierda : styles.derecha,
        pressed && { backgroundColor: colores.surfaceSunken },
        (disabled || tope) && styles.apagado,
      ]}
    >
      <Icon name={icono} />
    </Pressable>
  );

  const cantidad = `${formatearEditable(step)} ${unit}`;
  return (
    <View
      style={[
        styles.grupo,
        { borderColor: colores.borderStrong, backgroundColor: colores.surfaceRaised },
      ]}
    >
      {boton('minus', `Quitar ${cantidad}. ${label}`, -step, actual <= min)}
      <View
        style={[
          styles.centro,
          {
            width: ANCHO_CENTRO * escala,
            minHeight: TACTO * escala,
            borderColor: colores.border,
            outlineColor: colores.accent,
            outlineWidth: enfocado ? 2 : 0,
          },
        ]}
      >
        <TextInput
          ref={campo}
          accessibilityLabel={`${label}, en ${unit}`}
          accessibilityState={{ disabled }}
          editable={!disabled}
          inputMode="decimal"
          selectTextOnFocus
          maxFontSizeMultiplier={ESCALA_MAXIMA}
          value={borrador ?? formatearEditable(value)}
          onChangeText={setBorrador}
          onFocus={() => setEnfocado(true)}
          onBlur={() => {
            setEnfocado(false);
            confirmar();
          }}
          selectionColor={colores.accent}
          cursorColor={colores.accent}
          style={[
            styles.campo,
            { color: colores.text, paddingBottom: espacio[3] * escala },
            disabled && styles.apagado,
          ]}
        />
        {/* Encima del campo, así que no puede quedarse con los toques. */}
        <View
          style={styles.unidad}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Text
            variant="nota"
            tone="textMuted"
            numberOfLines={1}
            maxFontSizeMultiplier={ESCALA_MAXIMA}
            style={[styles.unidadTexto, disabled && styles.apagado]}
          >
            {unit}
          </Text>
        </View>
      </View>
      {boton('plus', `Agregar ${cantidad}. ${label}`, step, actual >= max)}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radio.md,
  },
  boton: {
    minWidth: TACTO,
    minHeight: TACTO,
    alignItems: 'center',
    justifyContent: 'center',
  },
  izquierda: { borderTopLeftRadius: radio.md - 1, borderBottomLeftRadius: radio.md - 1 },
  derecha: { borderTopRightRadius: radio.md - 1, borderBottomRightRadius: radio.md - 1 },
  centro: { borderLeftWidth: 1, borderRightWidth: 1, outlineStyle: 'solid' },
  campo: {
    flex: 1,
    paddingTop: 0,
    paddingHorizontal: espacio[1],
    textAlign: 'center',
    fontFamily: familia.cifras,
    fontWeight: '500',
    fontSize: tamano.control,
  },
  unidad: { position: 'absolute', left: 0, right: 0, bottom: 2 },
  unidadTexto: { textAlign: 'center', fontSize: tamano.xs, lineHeight: 14 },
  apagado: { opacity: 0.45 },
});
