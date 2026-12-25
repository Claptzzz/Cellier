import createClient from 'openapi-fetch';

import { ApiError, unwrap } from './error';
import type { paths } from './schema';

function clienteQueResponde(status: number, cuerpo?: unknown) {
  const fetch = jest.fn(
    async (_peticion: Request) =>
      new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  return { fetch, api: createClient<paths>({ baseUrl: 'https://api.test', fetch }) };
}

test('devuelve los datos y llama a la ruta de la especificación', async () => {
  const { api, fetch } = clienteQueResponde(200, { status: 'UP' });
  await expect(unwrap(api.GET('/api/v1/health'))).resolves.toEqual({ status: 'UP' });
  expect(fetch.mock.calls[0]?.[0].url).toBe('https://api.test/api/v1/health');
});

test('un 401 rechaza con el estado y el detalle del servidor', async () => {
  const { api } = clienteQueResponde(401, { title: 'No autenticado', detail: 'Falta el token.' });
  const error = await unwrap(api.GET('/api/v1/households')).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 401, message: 'Falta el token.' });
});

test('un error sin cuerpo también rechaza', async () => {
  const { api } = clienteQueResponde(503);
  await expect(unwrap(api.GET('/api/v1/health'))).rejects.toMatchObject({ status: 503 });
});
