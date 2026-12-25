import { useQuery } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { unwrap } from '@/api/error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { espacio } from '@/theme/tokens';

export function useSalud() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => unwrap(api.GET('/api/v1/health', { signal })),
  });
}

/** Tres estados: "todavía no lo sé" no es "no responde", y el servidor tarda en despertar. */
export function EstadoServidor() {
  const salud = useSalud();
  if (salud.isPending) return <Badge label="Comprobando el servidor" />;
  if (salud.isError) return <Badge tone="danger" label="El servidor no responde" />;
  return <Badge tone="ok" label="El servidor responde" />;
}

export function ServerStatus() {
  const salud = useSalud();
  return (
    <SafeAreaView style={styles.pantalla}>
      <Text variant="titulo" accessibilityRole="header">
        Cellier
      </Text>
      <EstadoServidor />
      {salud.isError && <Button label="Volver a comprobar" onPress={() => void salud.refetch()} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, gap: espacio[3], padding: espacio[4] },
});
