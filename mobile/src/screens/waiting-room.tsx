import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAnunciar } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { showToast } from '@/components/ui/toast';
import { recordarHogar } from '@/household/last';
import { CLAVE_SOLICITUDES } from '@/household/queries';
import { type Espera, marcarRetirada, retirarSolicitud, type Solicitud } from '@/household/waiting';
import { useServidor } from '@/server/wake';
import { useApi } from '@/session/scope';
import { espacio } from '@/theme/tokens';

import { FormError } from './form-error';

function Pendiente({ solicitud }: { solicitud: Solicitud }) {
  const api = useApi();
  const cliente = useQueryClient();
  const servidor = useServidor();
  const retirar = useMutation({
    mutationFn: () => retirarSolicitud(api, solicitud.id),
    onSuccess: (resultado) => {
      if (resultado === 'ya resuelta') return;
      marcarRetirada(cliente, CLAVE_SOLICITUDES, solicitud.id);
      showToast('ok', { title: 'Solicitud retirada' });
    },
    // También al fallar: pudo llegar y perderse la respuesta.
    onSettled: () => cliente.invalidateQueries({ queryKey: CLAVE_SOLICITUDES }),
  });
  return (
    <View style={styles.bloque}>
      <Text>{`Pediste entrar a ${solicitud.householdName}. Quien lo administra tiene que aceptarte.`}</Text>
      {retirar.isError && servidor !== 'sin-respuesta' && (
        <FormError message="No pudimos retirar la solicitud. Revisa tu conexión e inténtalo de nuevo." />
      )}
      <Button
        variant="secondary"
        label="Retirar solicitud"
        loading={retirar.isPending}
        onPress={() => retirar.mutate()}
      />
    </View>
  );
}

export function WaitingRoom({
  pendientes,
  sinNoticias,
  nota = 'Puedes cerrar la app. Al volver verás si te respondieron.',
}: {
  pendientes: Solicitud[];
  /** La última consulta falló: lo que se ve puede ser viejo. */
  sinNoticias: boolean;
  nota?: string;
}) {
  const servidor = useServidor();
  return (
    <View style={styles.sala}>
      <Text variant="enfasis" accessibilityRole="header">
        {pendientes.length > 1 ? 'Tus solicitudes esperan respuesta' : 'Tu solicitud espera respuesta'}
      </Text>
      {pendientes.map((solicitud) => (
        <Pendiente key={solicitud.id} solicitud={solicitud} />
      ))}
      <Text tone="textMuted">
        {sinNoticias && servidor === 'listo'
          ? 'No pudimos comprobar si te respondieron. Lo intentaremos otra vez en unos segundos.'
          : nota}
      </Text>
    </View>
  );
}

/** La respuesta llega sola, sin que nadie toque nada: hay que decirla. */
export function useAnunciarRespuesta({ aceptada, rechazada, rechazoNuevo }: Espera): void {
  useAnunciar(
    aceptada
      ? `Te aceptaron en ${aceptada.householdName}. Ya puedes entrar.`
      : rechazoNuevo && `No aceptaron tu solicitud para entrar a ${rechazada?.householdName}.`,
  );
}

export function Rejected({ solicitud }: { solicitud: Solicitud }) {
  return (
    <View style={styles.bloque}>
      <Text variant="enfasis" accessibilityRole="header">
        No aceptaron tu solicitud
      </Text>
      <Text tone="textMuted">{`Quien administra ${solicitud.householdName} la rechazó.`}</Text>
    </View>
  );
}

/** No entra sola: cambiaría la pantalla bajo el dedo. */
export function Accepted({ userId, solicitud }: { userId: string; solicitud: Solicitud }) {
  const router = useRouter();
  const { householdId, householdName } = solicitud;
  return (
    <View style={styles.bloque}>
      <Text variant="enfasis" accessibilityRole="header">
        Te aceptaron
      </Text>
      <Text tone="textMuted">{`Ya eres parte de ${householdName}.`}</Text>
      <Button
        block
        label={`Entrar a ${householdName}`}
        onPress={() => {
          recordarHogar(userId, householdId);
          // Sin dejar debajo el hogar en el que estabas.
          if (router.canDismiss()) router.dismissAll();
          router.replace({ pathname: '/h/[householdId]/pantry', params: { householdId } });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sala: { gap: espacio[4] },
  bloque: { gap: espacio[2] },
});
