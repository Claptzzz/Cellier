import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { espacio } from '@/theme/tokens';

/** Cabecera de una pantalla a la que se entra desde otra. */
export function ScreenHeader({ title }: { title: string }) {
  const router = useRouter();
  return (
    <View style={styles.fila}>
      <IconButton
        name="arrow-left"
        label="Volver"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <Text variant="titulo" accessibilityRole="header" style={styles.titulo}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // El icono se alinea con el margen; su área táctil sobresale.
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio[1], marginLeft: -espacio[3] },
  titulo: { flex: 1 },
});
