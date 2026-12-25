import type { QueryClient } from '@tanstack/react-query';

import { suscribirAcceso } from '@/household/access';
import { CLAVE_YO } from '@/household/queries';
import { leerServidor, suscribirServidor } from '@/server/wake';
import { leerSesion, revocarPendientes, suscribirSesion } from '@/session/session';

/**
 * Lo que tiene que pasar en toda la app, y no en una pantalla:
 * - al cerrarse la sesión se olvidan los datos, que son de esa persona;
 * - cuando el servidor vuelve a responder, se repite lo que falló y se mandan los cierres de
 *   sesión que quedaron pendientes;
 * - ante un 403 o un 404 en un hogar, se vuelve a preguntar a cuáles se pertenece.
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
  const soltarAcceso = suscribirAcceso(
    () => void queryClient.invalidateQueries({ queryKey: CLAVE_YO }),
  );
  return () => {
    soltarAcceso();
    soltarSesion();
    soltarServidor();
  };
}
