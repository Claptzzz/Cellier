import createClient from 'openapi-fetch';

import { revisarAcceso } from '@/household/access';
import { fetchConSesion } from '@/session/session';

import { API_URL } from './config';
import type { paths } from './schema';

/**
 * Cliente tipado con docs/openapi.json, con la sesión puesta: manda el access token y lo renueva
 * cuando hace falta. Los tipos se regeneran con `npm run api:gen`.
 */
export const api = createClient<paths>({ baseUrl: API_URL, fetch: fetchConSesion });

api.use({
  onResponse({ request, response }) {
    revisarAcceso(request.url, response.status);
  },
});
