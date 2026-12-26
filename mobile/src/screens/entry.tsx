import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';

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
import { StartOptions } from './start-options';
import { Accepted, Rejected, useAnunciarRespuesta, WaitingRoom } from './waiting-room';

/**
 * Decide a dónde va quien abre la app. «No tienes hogar» solo se dice sabiéndolo: con los hogares y
 * las solicitudes ya cargados.
 */
export function Entry() {
  const yo = useYo();
  const inicial = yo.data ? hogarInicial(yo.data) : null;
  const solicitudes = useMisSolicitudes({
    enabled: yo.data !== undefined && inicial === null,
    sondear: true,
  });
  const espera = useEspera(yo.data?.households, solicitudes.data ?? []);
  const { pendientes, aceptada, rechazada } = espera;
  useAnunciarRespuesta(espera);

  // Si te aceptaron mientras mirabas, entras tú con el botón.
  if (inicial && !aceptada) {
    return <Redirect href={{ pathname: '/h/[householdId]/pantry', params: { householdId: inicial } }} />;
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
            {rechazada && <Rejected solicitud={rechazada} />}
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
                <StartOptions />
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
