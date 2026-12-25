import createClient from 'openapi-fetch';

import { API_URL } from './config';
import type { paths } from './schema';

/** Sin credenciales. Solo para `/auth/**`: lo demás va con `api`, de `./client`. */
export const apiPublica = createClient<paths>({ baseUrl: API_URL });
