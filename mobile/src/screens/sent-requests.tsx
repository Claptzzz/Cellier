import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useMisSolicitudes, useYo } from '@/household/queries';
import { useEspera } from '@/household/waiting';
import { espacio } from '@/theme/tokens';

import { LoadError } from './load-error';
import { Screen } from './screen';
import { ScreenHeader } from './screen-header';
import { AvisoServidor } from './server-status';
import { Accepted, Rejected, useAnunciarRespuesta, WaitingRoom } from './waiting-room';

/** La espera de quien ya tiene algún hogar. Sin ninguno, la enseña la entrada. */
export function SentRequests() {
  const yo = useYo();
  const solicitudes = useMisSolicitudes({ enabled: yo.data !== undefined, sondear: true });
  const espera = useEspera(yo.data?.households, solicitudes.data ?? []);
  const { pendientes, aceptada, rechazada } = espera;
  useAnunciarRespuesta(espera);

  return (
    <Screen>
      <ScreenHeader title="Solicitudes enviadas" />
      <AvisoServidor />
      <Card>
        {yo.data && solicitudes.data ? (
          <View style={styles.sala}>
            {aceptada && <Accepted userId={yo.data.id} solicitud={aceptada} />}
            {rechazada && <Rejected solicitud={rechazada} />}
            {pendientes.length > 0 && (
              <WaitingRoom
                pendientes={pendientes}
                sinNoticias={solicitudes.isError}
                nota="Si te aceptan, el hogar aparecerá en «Tus hogares»."
              />
            )}
            {!aceptada && !rechazada && pendientes.length === 0 && (
              <Text>No tienes solicitudes esperando respuesta.</Text>
            )}
          </View>
        ) : yo.isError || solicitudes.isError ? (
          <LoadError
            message="No pudimos cargar tus solicitudes."
            onRetry={() => void (yo.data ? solicitudes : yo).refetch()}
          />
        ) : (
          <Skeleton width="75%" label="Cargando tus solicitudes" />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ sala: { gap: espacio[4] } });
