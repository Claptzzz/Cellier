import type { QueryClient } from '@tanstack/react-query';

import { leerServidor, suscribirServidor } from '@/server/wake';
import { leerSesion, revocarPendientes, suscribirSesion } from '@/session/session';

/**
 * Lo que tiene que pasar en toda la app, y no en una pantalla:
 * - al cerrarse la sesión se olvidan los datos, que son de esa persona;
 * - cuando el servidor vuelve a responder, se repite lo que falló y se mandan los cierres de
 *   sesión que quedaron pendientes.
 */
export function conectarSesion(queryClient: QueryClient): () => void {
  const soltarSesion = suscribirSesion(() => {
    if (leerSesion() === 'cerrada') queryClient.clear();
  });
  const soltarServidor = suscribirServidor(() => {
    if (leerServidor() !== 'listo') return;
    void revocarPendientes();
    void queryClient.refetchQueries({
      type: 'active',
      predicate: ({ state }) => state.status === 'error',
    });
  });
  return () => {
    soltarSesion();
    soltarServidor();
  };
}
