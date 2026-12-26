import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { abrirWeb } from '@/api/web';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useHogarAbierto } from '@/household/current';
import { resumenDeHogar } from '@/household/describe';
import { useHogar, useYo } from '@/household/queries';
import { espacio } from '@/theme/tokens';

import { HouseholdSwitcher } from './household-switcher';
import { JoinCode } from './join-code';
import { LoadError } from './load-error';
import { Screen } from './screen';
import { AvisoServidor } from './server-status';

export function HouseholdHome() {
  const router = useRouter();
  const householdId = useHogarAbierto();
  const { data: yo } = useYo();
  const detalle = useHogar(householdId);
  const hogar = yo?.households.find(({ id }) => id === householdId);
  // Lo garantiza HouseholdGate; solo falta un instante, mientras te saca de aquí.
  if (!hogar) return null;
  const admin = hogar.role === 'ADMIN';

  return (
    <Screen tabs>
      <View style={styles.cabecera}>
        <HouseholdSwitcher hogar={hogar} />
        <Text tone="textMuted">{resumenDeHogar(hogar)}</Text>
      </View>
      <AvisoServidor />
      <Card>
        {detalle.data ? (
          <JoinCode code={detalle.data.joinCode} householdName={hogar.name} admin={admin} />
        ) : detalle.isError ? (
          <LoadError
            message="No pudimos cargar el código de ingreso."
            onRetry={() => void detalle.refetch()}
          />
        ) : (
          <View style={styles.esqueleto}>
            <Skeleton width="50%" label="Cargando el código de ingreso" />
            <Skeleton height={48} />
          </View>
        )}
      </Card>
      {/* La web no deja entrar a /manage a quien no administra. */}
      <Button
        link
        variant="secondary"
        icon="arrow-square-out"
        label={admin ? 'Gestionar el hogar' : 'Ver el hogar en la web'}
        onPress={() => abrirWeb(`/h/${householdId}/${admin ? 'manage' : 'home'}`)}
      />
      <Button
        variant="secondary"
        icon="gear"
        label="Ajustes"
        onPress={() => router.push('/settings')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cabecera: { gap: espacio[2] },
  esqueleto: { gap: espacio[2] },
});
