import { useQuery } from '@tanstack/react-query';

import { unwrap } from '@/api/error';
import type { components } from '@/api/schema';
import { useApi } from '@/session/scope';

export type Articulo = components['schemas']['PantryItem'];

/** La despensa entera, por nombre: la API no la pagina. */
export function useDespensa(householdId: string) {
  const api = useApi();
  return useQuery({
    queryKey: ['despensa', householdId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/households/{householdId}/pantry/items', {
          params: { path: { householdId } },
        }),
      ),
  });
}
