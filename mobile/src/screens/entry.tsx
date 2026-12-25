import { Redirect, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAnunciar } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { hogarInicial } from '@/household/last';
import { useMisSolicitudes, useYo } from '@/household/queries';
import { useEspera } from '@/household/waiting';
import { espacio } from '@/theme/tokens';

import { AccountCard } from './account-card';
import { LoadError } from './load-error';
import { Screen } from './screen';
import { AvisoServidor } from './server-status';
import { Accepted, WaitingRoom } from './waiting-room';

/**
 * Decide a dónde va quien abre la app. «No tienes hogar» solo se dice sabiéndolo: con los hogares y
 * las solicitudes ya cargados.
 */
export function Entry() {
  const router = useRouter();
  const yo = useYo();
  const inicial = yo.data ? hogarInicial(yo.data) : null;
  const solicitudes = useMisSolicitudes(yo.data !== undefined && inicial === null);
  const { pendientes, aceptada, rechazada, rechazoNuevo } = useEspera(
    yo.data?.households ?? [],
    solicitudes.data ?? [],
  );
  useAnunciar(
    aceptada
      ? `Te aceptaron en ${aceptada.householdName}. Ya puedes entrar.`
      : rechazoNuevo && `No aceptaron tu solicitud para entrar a ${rechazada?.householdName}.`,
  );

  // Si te aceptaron mientras mirabas, entras tú con el botón.
  if (inicial && !aceptada) {
    return <Redirect href={{ pathname: '/h/[householdId]/home', params: { householdId: inicial } }} />;
  }
  return (
    <Screen>
      <Text variant="titulo" accessibilityRole="header">
        Cellier
      </Text>
      <AvisoServidor />
      <Card>
        {yo.data && aceptada ? (
          <Accepted userId={yo.data.id} solicitud={aceptada} />
        ) : solicitudes.data ? (
          <View style={styles.sala}>
            {rechazada && (
              <View style={styles.bloque}>
                <Text variant="enfasis" accessibilityRole="header">
                  No aceptaron tu solicitud
                </Text>
                <Text tone="textMuted">
                  {`Quien administra ${rechazada.householdName} la rechazó.`}
                </Text>
              </View>
            )}
            {pendientes.length > 0 ? (
              <WaitingRoom pendientes={pendientes} sinNoticias={solicitudes.isError} />
            ) : (
              <View style={styles.bloque}>
                {!rechazada && <Text variant="enfasis">Todavía no tienes un hogar</Text>}
                <Text tone="textMuted">
                  {rechazada
                    ? 'Puedes crear un hogar, o pedir entrar con otro código.'
                    : 'Crea el tuyo, o entra en uno que ya existe con su código.'}
                </Text>
                <Button block label="Crear un hogar" onPress={() => router.push('/create')} />
                <Button
                  block
                  variant="secondary"
                  label="Unirse con un código"
                  onPress={() => router.push('/join')}
                />
              </View>
            )}
          </View>
        ) : yo.isError ? (
          <LoadError message="No pudimos cargar tus hogares." onRetry={() => void yo.refetch()} />
        ) : solicitudes.isError ? (
          <LoadError
            message="No pudimos comprobar si tienes solicitudes enviadas."
            onRetry={() => void solicitudes.refetch()}
          />
        ) : (
          <View style={styles.bloque}>
            <Skeleton width="50%" label="Cargando tus hogares" />
            <Skeleton width="75%" />
          </View>
        )}
      </Card>
      <AccountCard />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sala: { gap: espacio[4] },
  bloque: { gap: espacio[2] },
});
