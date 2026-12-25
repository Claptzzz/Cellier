import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio, tamano } from '@/theme/tokens';

import { Icon, type IconName } from './icon';
import { Text } from './text';

type EmptyStateProps = {
  title: string;
  description: string;
  icon?: IconName;
  /** El control para salir del vacío. */
  children?: ReactNode;
};

/** Solo cuando se sabe que no hay nada. Mientras carga va un Skeleton. */
export function EmptyState({ title, description, icon = 'tray', children }: EmptyStateProps) {
  const { colores } = useTheme();
  return (
    <View style={styles.bloque}>
      <View style={[styles.icono, { backgroundColor: colores.surfaceSunken }]}>
        <Icon name={icon} size={24} tone="textMuted" />
      </View>
      <Text variant="titulo" accessibilityRole="header" style={styles.titulo}>
        {title}
      </Text>
      <Text tone="textMuted" style={styles.centrado}>
        {description}
      </Text>
      {children && <View style={styles.accion}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  bloque: {
    alignItems: 'center',
    gap: espacio[3],
    paddingHorizontal: espacio[6],
    paddingVertical: espacio[12],
  },
  icono: { padding: espacio[3], borderRadius: radio.lg },
  titulo: { fontSize: tamano.lg, lineHeight: 26, textAlign: 'center' },
  centrado: { textAlign: 'center' },
  accion: { marginTop: espacio[2] },
});
