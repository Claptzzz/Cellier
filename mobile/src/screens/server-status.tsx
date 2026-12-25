import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { intentarDespertar, useServidor } from '@/server/wake';
import { useTheme } from '@/theme/theme';
import { espacio } from '@/theme/tokens';

/**
 * Solo habla si hay algo que esperar o que hacer: mientras comprueba, o si el servidor responde,
 * no pinta nada.
 *
 * La región viva es un grupo `accessible`: TalkBack no anuncia lo que cambia dentro de un View que
 * no lo es. «Reintentar» va fuera del grupo para que se pueda enfocar.
 */
export function AvisoServidor() {
  const estado = useServidor();
  const { colores } = useTheme();
  if (estado !== 'despertando' && estado !== 'sin-respuesta') return null;
  return (
    <View style={styles.aviso}>
      <View accessible accessibilityLiveRegion="polite">
        {estado === 'despertando' ? (
          <View style={styles.fila}>
            <ActivityIndicator size="small" color={colores.textMuted} />
            <View style={styles.texto}>
              <Text variant="enfasis">Despertando el servidor</Text>
              <Text tone="textMuted">Puede tardar medio minuto.</Text>
            </View>
          </View>
        ) : (
          <View style={styles.aviso}>
            <Badge tone="danger" label="El servidor no responde" />
            <Text tone="textMuted">Revisa tu conexión e inténtalo de nuevo.</Text>
          </View>
        )}
      </View>
      {estado === 'sin-respuesta' && (
        <Button variant="secondary" label="Reintentar" onPress={intentarDespertar} />
      )}
    </View>
  );
}

export function ServerStatus() {
  return (
    <SafeAreaView style={styles.pantalla}>
      <Text variant="titulo" accessibilityRole="header">
        Cellier
      </Text>
      <AvisoServidor />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, gap: espacio[3], padding: espacio[4] },
  aviso: { gap: espacio[2] },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio[3] },
  texto: { flexShrink: 1 },
});
