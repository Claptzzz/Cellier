import { useQuery } from '@tanstack/react-query';

import { api } from '@/api/client';
import { unwrap } from '@/api/error';
import type { components } from '@/api/schema';

export type Articulo = components['schemas']['PantryItem'];

/** La despensa entera, por nombre: la API no la pagina. */
export const useDespensa = (householdId: string) =>
  useQuery({
    queryKey: ['despensa', householdId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/households/{householdId}/pantry/items', {
          params: { path: { householdId } },
        }),
      ),
  });
