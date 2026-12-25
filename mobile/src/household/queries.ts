import { useQuery } from '@tanstack/react-query';

import { api } from '@/api/client';
import { unwrap } from '@/api/error';

export const CLAVE_YO = ['me'];
export const CLAVE_SOLICITUDES = ['solicitudes'];

/** El perfil trae los hogares, y es la única fuente que dice a cuáles perteneces. */
export const useYo = () =>
  useQuery({ queryKey: CLAVE_YO, queryFn: () => unwrap(api.GET('/api/v1/me')) });

export const useHogar = (householdId: string) =>
  useQuery({
    queryKey: ['hogar', householdId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/households/{householdId}', { params: { path: { householdId } } })),
  });

/** Una `APPROVED` no prueba que sigas en el hogar: sobrevive a una expulsión. Eso lo dice `useYo`. */
export const useMisSolicitudes = (enabled: boolean) =>
  useQuery({
    queryKey: CLAVE_SOLICITUDES,
    queryFn: () => unwrap(api.GET('/api/v1/join-requests/mine')),
    enabled,
  });
