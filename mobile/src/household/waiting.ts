import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import type { Api } from '@/api/client';
import { ApiError, unwrap } from '@/api/error';
import type { components } from '@/api/schema';
import { conTope } from '@/api/timeout';
import { despertarServidor } from '@/server/wake';

type Esquemas = components['schemas'];
export type Solicitud = Esquemas['MyJoinRequest'];

const TOPE_MS = 30_000;

export type Espera = {
  pendientes: Solicitud[];
  /** Se vio pendiente en esta pantalla y ya eres miembro. */
  aceptada: Solicitud | undefined;
  rechazada: Solicitud | undefined;
  /** El rechazo llegó con la pantalla delante, así que hay que decirlo en voz alta. */
  rechazoNuevo: boolean;
};

/**
 * En qué va lo que esperabas. Que te aceptaron lo dicen tus hogares, no el estado `APPROVED`: ese
 * sobrevive a una expulsión, y las dos respuestas pueden llegar en cualquier orden.
 */
export function useEspera(
  /** `undefined` mientras no se sepa: hasta entonces no se espera nada. */
  households: readonly Esquemas['HouseholdSummary'][] | undefined,
  solicitudes: readonly Solicitud[],
): Espera {
  const [vistas, setVistas] = useState<Solicitud[]>([]);
  const pendientes = solicitudes.filter(({ status }) => status === 'PENDING');
  const esMio = ({ householdId }: Solicitud) => households?.some(({ id }) => id === householdId) ?? false;
  // Pendiente de un hogar que ya es tuyo: la lista guardada es vieja, y no estabas esperando.
  const nuevas = pendientes.filter(
    (solicitud) =>
      households !== undefined && !esMio(solicitud) && !vistas.some(({ id }) => id === solicitud.id),
  );
  if (nuevas.length > 0) setVistas([...vistas, ...nuevas]);

  const seVio = ({ id }: Solicitud) => vistas.some((vista) => vista.id === id);
  // Vienen de la más reciente a la más antigua: un rechazo viejo ya no es noticia.
  const rechazada = solicitudes.find(
    (solicitud, orden) => solicitud.status === 'REJECTED' && (orden === 0 || seVio(solicitud)),
  );
  return {
    pendientes: pendientes.filter((solicitud) => !esMio(solicitud)),
    aceptada: vistas.find(esMio),
    rechazada,
    rechazoNuevo: rechazada !== undefined && seVio(rechazada),
  };
}

/** Si queda algo por saber: alguna sin respuesta, o un rechazo que es lo último que pasó. */
export const hayQueVer = (solicitudes: readonly Solicitud[]) =>
  solicitudes[0]?.status === 'REJECTED' || solicitudes.some(({ status }) => status === 'PENDING');

/** Repetirla es seguro. Que ya estuviera resuelta no es un fallo: la lista fresca dirá cómo. */
export async function retirarSolicitud(
  api: Api,
  joinRequestId: string,
): Promise<'retirada' | 'ya resuelta'> {
  await despertarServidor();
  try {
    await conTope(TOPE_MS, (signal) =>
      unwrap(
        api.DELETE('/api/v1/join-requests/{joinRequestId}', {
          params: { path: { joinRequestId } },
          signal,
        }),
      ),
    );
    return 'retirada';
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
      return 'ya resuelta';
    }
    throw error;
  }
}

/** Sin esperar a la lista fresca, que puede fallar. */
export function marcarRetirada(cliente: QueryClient, clave: readonly string[], id: string): void {
  cliente.setQueryData<Solicitud[]>(clave, (antes) =>
    antes?.map((solicitud) =>
      solicitud.id === id ? { ...solicitud, status: 'CANCELLED' } : solicitud,
    ),
  );
}
