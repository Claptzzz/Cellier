import { queryOptions, useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';

import type { Api } from '@/api/client';
import { unwrap } from '@/api/error';
import type { components } from '@/api/schema';
import { useApi } from '@/session/scope';

type Solicitud = components['schemas']['MyJoinRequest'];

export const CLAVE_YO = ['me'];
export const CLAVE_SOLICITUDES = ['solicitudes'];

/** El perfil trae los hogares, y es la única fuente que dice a cuáles perteneces. */
const consultaYo = (api: Api) =>
  queryOptions({
    queryKey: CLAVE_YO,
    queryFn: () => unwrap(api.GET('/api/v1/me')),
  });
export const useYo = () => useQuery(consultaYo(useApi()));

export function useHogar(householdId: string) {
  const api = useApi();
  return useQuery({
    queryKey: ['hogar', householdId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/households/{householdId}', { params: { path: { householdId } } })),
  });
}

/** Cada cuánto se pregunta si ya respondieron. */
export const SONDEO_MS = 15_000;

const hayPendientes = (solicitudes: Solicitud[] | undefined) =>
  solicitudes?.some(({ status }) => status === 'PENDING') ?? false;

/**
 * Una `APPROVED` no prueba que sigas en el hogar: sobrevive a una expulsión. Eso lo dice `useYo`.
 *
 * Con `sondear`, mientras haya una pendiente se vuelve a preguntar, pero solo con la pantalla a la vista y la app
 * en primer plano: cada consulta mantiene encendido el servidor, y eso gasta la cuota de Azure.
 */
export function useMisSolicitudes({ enabled, sondear }: { enabled: boolean; sondear: boolean }) {
  const api = useApi();
  const aLaVista = useIsFocused();
  return useQuery({
    queryKey: CLAVE_SOLICITUDES,
    queryFn: async ({ client }) => {
      const antes = client.getQueryData<Solicitud[]>(CLAVE_SOLICITUDES);
      const ahora = await unwrap(api.GET('/api/v1/join-requests/mine'));
      // Recién aceptada: los hogares frescos llegan antes que esta respuesta, para no decir ni un
      // momento que no tienes ninguno. Se cancela lo que esté en vuelo, que pudo salir antes.
      const aceptada = ahora.some(
        ({ id, status }) =>
          status === 'APPROVED' && antes?.some((s) => s.id === id && s.status === 'PENDING'),
      );
      if (aceptada) {
        await client.cancelQueries({ queryKey: CLAVE_YO });
        await client.fetchQuery(consultaYo(api));
      }
      return ahora;
    },
    enabled,
    refetchInterval: ({ state }) => sondear && aLaVista && hayPendientes(state.data) && SONDEO_MS,
  });
}
