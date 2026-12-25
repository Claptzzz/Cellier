import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useServidor } from '@/server/wake';
import { espacio } from '@/theme/tokens';

/** Si el servidor no responde, el que reintenta es AvisoServidor: aquí no se repite el botón. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const servidor = useServidor();
  return (
    <View style={styles.bloque}>
      <View accessible accessibilityLiveRegion="polite">
        <Text>{message}</Text>
      </View>
      {servidor === 'listo' && (
        <Button variant="secondary" label="Volver a cargar" onPress={onRetry} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ bloque: { gap: espacio[2] } });
