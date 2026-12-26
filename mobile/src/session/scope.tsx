import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';

import { type Api, crearApi } from '@/api/client';
import { crearQueryClient } from '@/query/client';
import { conectarSesion } from '@/query/session';

import { leerSesionActual, type Sesion, useSesion } from './session';

type Ambito = { sesion: Sesion | null; api: Api; cliente: QueryClient };

const crearAmbito = (sesion: Sesion | null): Ambito => ({
  sesion,
  api: crearApi(sesion),
  cliente: crearQueryClient(),
});

export const ContextoApi = createContext<Api | null>(null);

/**
 * Lo que vive lo que dura una sesión: su cliente de la API y su caché. Al abrirse otra se crean
 * nuevos, así que lo que empezó la persona anterior solo puede tocar los suyos.
 */
export function SessionScope({ children }: { children: ReactNode }) {
  // Suscribe: cada sesión que se abre o se cierra vuelve a pintar esto.
  useSesion();
  const sesion = leerSesionActual();
  const [ambito, setAmbito] = useState(() => crearAmbito(sesion));
  // Mientras no haya otra se queda el de la cerrada, que ya no envía nada.
  if (sesion && sesion !== ambito.sesion) setAmbito(crearAmbito(sesion));

  const { api, cliente } = ambito;
  useEffect(() => conectarSesion(cliente), [cliente]);
  return (
    <ContextoApi value={api}>
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    </ContextoApi>
  );
}

/** El cliente de la sesión en la que se pintó la pantalla. */
export function useApi(): Api {
  const api = use(ContextoApi);
  if (!api) throw new Error('useApi necesita estar dentro de SessionScope.');
  return api;
}
