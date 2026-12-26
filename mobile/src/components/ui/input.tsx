import { useId, useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, familia, radio, TACTO, tamano } from '@/theme/tokens';

import { useAnunciar } from './announce';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { Text } from './text';

type InputProps = Omit<
  TextInputProps,
  'style' | 'placeholderTextColor' | 'accessibilityLabel' | 'editable'
> & {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** Para valores que se copian signo a signo, como un código de ingreso. */
  mono?: boolean;
  /** Pone un botón para vaciarlo cuando tiene algo. Su nombre: «Borrar la búsqueda». */
  clear?: { label: string; onPress: () => void };
};

export function Input({
  label,
  hint,
  error,
  required = true,
  disabled = false,
  mono = false,
  clear,
  onFocus,
  onBlur,
  ...campo
}: InputProps) {
  const { colores } = useTheme();
  const [enfocado, setEnfocado] = useState(false);
  const id = useId();
  useAnunciar(error);
  const nombre = required ? label : `${label} (opcional)`;

  return (
    <View style={styles.grupo}>
      <Text variant="etiqueta" nativeID={id}>
        {label}
        {!required && (
          <Text variant="nota" tone="textMuted">
            {' '}
            (opcional)
          </Text>
        )}
      </Text>
      {/* El borde y el foco van en el contenedor: Android no pinta outline en un TextInput. */}
      <View
        style={[
          styles.marco,
          {
            backgroundColor: disabled ? colores.surfaceSunken : colores.surfaceRaised,
            borderColor: error ? colores.danger : colores.borderStrong,
            // outline y no un borde más grueso: no mueve el texto al enfocar.
            outlineColor: colores.accent,
            outlineWidth: enfocado ? 2 : 0,
          },
          disabled && styles.apagado,
        ]}
      >
        <TextInput
          {...campo}
          accessibilityLabel={nombre}
          // Vacío, TalkBack dice el ejemplo en vez de accessibilityLabel. Con esto dice la etiqueta.
          accessibilityLabelledBy={id}
          accessibilityHint={error ?? hint}
          accessibilityState={{ disabled }}
          editable={!disabled}
          placeholderTextColor={colores.textMuted}
          selectionColor={colores.accent}
          cursorColor={colores.accent}
          onFocus={(evento) => {
            setEnfocado(true);
            onFocus?.(evento);
          }}
          onBlur={(evento) => {
            setEnfocado(false);
            onBlur?.(evento);
          }}
          style={[styles.campo, mono && styles.mono, { color: colores.text }]}
        />
        {clear && !!campo.value && <IconButton name="x" {...clear} />}
      </View>
      {error ? (
        <View style={styles.error}>
          {/* Sin el icono, en gris un error y una pista son la misma línea. */}
          <Icon name="warning-circle" size={16} tone="danger" />
          <Text variant="nota" tone="danger" style={styles.errorTexto}>
            {error}
          </Text>
        </View>
      ) : (
        hint && (
          <Text variant="nota" tone="textMuted">
            {hint}
          </Text>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: { gap: espacio[1] },
  marco: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radio.sm, outlineStyle: 'solid' },
  campo: {
    flex: 1,
    minHeight: TACTO,
    paddingHorizontal: espacio[3],
    paddingVertical: espacio[2],
    fontFamily: familia.cuerpo,
    fontSize: tamano.control,
  },
  error: { flexDirection: 'row', alignItems: 'center', gap: espacio[1] },
  errorTexto: { flexShrink: 1 },
  mono: { fontFamily: familia.cifras, fontWeight: '500', letterSpacing: 2 },
  apagado: { opacity: 0.45 },
});
