import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useYo } from '@/household/queries';
import { cerrarSesion } from '@/session/session';
import { espacio } from '@/theme/tokens';

/** Cerrar sesión se puede siempre, aunque la cuenta no haya cargado. */
export function AccountCard() {
  const { data: yo } = useYo();
  const [cerrando, setCerrando] = useState(false);
  return (
    <Card>
      <View style={styles.contenido}>
        {yo && (
          <View>
            <Text variant="enfasis">{yo.displayName}</Text>
            <Text tone="textMuted">{yo.email}</Text>
          </View>
        )}
        <Button
          variant="secondary"
          label="Cerrar sesión"
          loading={cerrando}
          onPress={() => {
            setCerrando(true);
            void cerrarSesion();
          }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ contenido: { gap: espacio[4] } });
