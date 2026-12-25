import createClient from 'openapi-fetch';

import { API_URL } from './config';
import type { paths } from './schema';

/** Cliente tipado con docs/openapi.json. Los tipos se regeneran con `npm run api:gen`. */
export const api = createClient<paths>({ baseUrl: API_URL });
