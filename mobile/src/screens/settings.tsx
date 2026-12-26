import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { RadioRow } from '@/components/ui/radio-row';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useYo } from '@/household/queries';
import { MODOS, useTheme } from '@/theme/theme';
import { espacio } from '@/theme/tokens';

import { AccountCard } from './account-card';
import { LoadError } from './load-error';
import { Screen } from './screen';
import { ScreenHeader } from './screen-header';
import { AvisoServidor } from './server-status';

const OPCIONES = {
  claro: { title: 'Claro' },
  oscuro: { title: 'Oscuro' },
  sistema: { title: 'Sistema', detail: 'Igual que el teléfono' },
} as const;

export function Settings() {
  const { modo, setModo } = useTheme();
  const yo = useYo();
  return (
    <Screen>
      <ScreenHeader title="Ajustes" />
      <AvisoServidor />
      <View style={styles.seccion}>
        <Text variant="enfasis" accessibilityRole="header">
          Tema
        </Text>
        <Card>
          <View accessibilityRole="radiogroup" accessibilityLabel="Tema" style={styles.opciones}>
            {MODOS.map((opcion) => (
              <RadioRow
                key={opcion}
                {...OPCIONES[opcion]}
                checked={opcion === modo}
                onPress={() => setModo(opcion)}
              />
            ))}
          </View>
        </Card>
        {/* La web guarda el suyo en la cuenta; este no viaja. */}
        <Text variant="nota" tone="textMuted">
          Solo cambia la app en este teléfono.
        </Text>
      </View>
      <View style={styles.seccion}>
        <Text variant="enfasis" accessibilityRole="header">
          Tu cuenta
        </Text>
        {!yo.data &&
          (yo.isError ? (
            <LoadError message="No pudimos cargar tu cuenta." onRetry={() => void yo.refetch()} />
          ) : (
            <Skeleton width="50%" label="Cargando tu cuenta" />
          ))}
        <AccountCard />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  seccion: { gap: espacio[2] },
  opciones: { gap: espacio[1] },
});
