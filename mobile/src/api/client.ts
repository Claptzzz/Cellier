import createClient from 'openapi-fetch';

import { revisarAcceso } from '@/household/access';
import { servidorRespondio } from '@/server/wake';
import { fetchDe, type Sesion } from '@/session/session';

import { API_URL } from './config';
import type { paths } from './schema';

export type Api = ReturnType<typeof crearApi>;

/**
 * Cliente tipado con docs/openapi.json, atado a una sesión: manda su access token y lo renueva
 * cuando hace falta. Los tipos se regeneran con `npm run api:gen`.
 *
 * No hay uno global a propósito. Las pantallas lo piden con `useApi()` y se lo pasan a quien haga
 * las peticiones: así, algo de varios pasos o en cola sigue siendo de quien lo empezó.
 */
export function crearApi(sesion: Sesion | null) {
  const api = createClient<paths>({ baseUrl: API_URL, fetch: fetchDe(sesion) });
  api.use({
    onResponse({ request, response }) {
      servidorRespondio(response.status);
      revisarAcceso(request.url, response.status);
    },
  });
  return api;
}
