import { QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/api/error';
import { SinSesionError } from '@/session/session';

const REINTENTOS = 2;

/** Sin sesión no hay nada que repetir. Un 4xx va a responder lo mismo otra vez; un fallo de red o un 5xx puede ser pasajero. */
export function debeReintentar(fallos: number, error: Error): boolean {
  if (error instanceof SinSesionError) return false;
  if (error instanceof ApiError && error.status < 500) return false;
  return fallos < REINTENTOS;
}

export function crearQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // Sin staleTime a propósito: al volver a la app todo se revalida, porque otro miembro
      // del hogar pudo consumir algo mientras tanto.
      queries: { retry: debeReintentar },
    },
  });
}
