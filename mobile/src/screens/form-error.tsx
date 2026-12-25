import { StyleSheet, View } from 'react-native';

import { useAnunciar } from '@/components/ui/announce';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { espacio } from '@/theme/tokens';

/** Un fallo del envío, no de un campo. */
export function FormError({ message }: { message: string }) {
  useAnunciar(message);
  return (
    <View accessible style={styles.fila}>
      <Icon name="x-circle" tone="danger" />
      <Text tone="danger" style={styles.mensaje}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio[2] },
  mensaje: { flex: 1 },
});
