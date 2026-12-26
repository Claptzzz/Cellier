import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio, TACTO } from '@/theme/tokens';

import { Icon } from './icon';
import { Text } from './text';

type RadioRowProps = { title: string; detail?: string; checked: boolean; onPress: () => void };

/** Una opción de un `radiogroup`. La elegida lleva visto además de fondo: el color no basta. */
export function RadioRow({ title, detail, checked, onPress }: RadioRowProps) {
  const { colores } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.fila,
        {
          backgroundColor: checked
            ? colores.accentWeak
            : pressed
              ? colores.surfaceSunken
              : 'transparent',
        },
      ]}
    >
      <View style={styles.textos}>
        <Text variant="enfasis">{title}</Text>
        {detail && <Text tone="textMuted">{detail}</Text>}
      </View>
      {checked && <Icon name="check" tone="accent" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fila: {
    minHeight: TACTO,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacio[3],
    paddingHorizontal: espacio[3],
    paddingVertical: espacio[2],
    borderRadius: radio.md,
  },
  textos: { flex: 1 },
});
