import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { unwrap } from '@/api/error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useServidor } from '@/server/wake';
import { cerrarSesion } from '@/session/session';
import { espacio } from '@/theme/tokens';

import { AvisoServidor } from './server-status';

/** Provisional: en M2 su sitio lo toman los hogares. */
export function Account() {
  const { top, bottom } = useSafeAreaInsets();
  const servidor = useServidor();
  const [cerrando, setCerrando] = useState(false);
  const yo = useQuery({ queryKey: ['me'], queryFn: () => unwrap(api.GET('/api/v1/me')) });

  return (
    <ScrollView
      contentContainerStyle={[
        styles.pantalla,
        { paddingTop: top + espacio[4], paddingBottom: bottom + espacio[4] },
      ]}
    >
      <Text variant="titulo" accessibilityRole="header">
        Cellier
      </Text>
      <Card>
        {yo.data ? (
          <View>
            <Text variant="enfasis">{yo.data.displayName}</Text>
            <Text tone="textMuted">{yo.data.email}</Text>
          </View>
        ) : yo.isPending ? (
          <View style={styles.esqueleto}>
            <Skeleton width="50%" label="Cargando tu cuenta" />
            <Skeleton width="75%" />
          </View>
        ) : (
          <View style={styles.esqueleto}>
            <Text accessibilityLiveRegion="polite">No pudimos cargar tu cuenta.</Text>
            {/* Si el servidor no responde, el que reintenta es AvisoServidor. */}
            {servidor === 'listo' && (
              <Button variant="secondary" label="Volver a cargar" onPress={() => void yo.refetch()} />
            )}
          </View>
        )}
      </Card>
      <AvisoServidor />
      <Button
        variant="secondary"
        label="Cerrar sesión"
        loading={cerrando}
        onPress={() => {
          setCerrando(true);
          void cerrarSesion();
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flexGrow: 1, gap: espacio[4], paddingHorizontal: espacio[4] },
  esqueleto: { gap: espacio[2] },
});
