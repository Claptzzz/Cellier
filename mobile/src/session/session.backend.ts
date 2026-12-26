import { ENTRADA_MAXIMA_BYTES } from './tokens';

/**
 * Las reglas de docs/reglas-sesion.md con el código de la app contra un backend de verdad, con
 * el perfil `test` y la ventana de 60 s. Se ejecuta con `npm run test:backend`.
 */
type App = {
  sesion: typeof import('./session');
  /** El cliente de la sesión guardada. */
  api: () => Promise<import('@/api/client').Api>;
  secureStore: typeof import('expo-secure-store');
};
type Par = { accessToken: string; refreshToken: string; caduca: number };

const URL_API = process.env.EXPO_PUBLIC_API_URL;
const { almacenSeguro: almacen, fetchDeVerdad } = globalThis as unknown as {
  almacenSeguro: Map<string, string>;
  fetchDeVerdad: typeof fetch;
};

function abrirApp(): App {
  let app: App | undefined;
  jest.isolateModules(() => {
    const sesion = jest.requireActual<App['sesion']>('./session');
    const { crearApi } = jest.requireActual<typeof import('@/api/client')>('@/api/client');
    app = {
      sesion,
      api: async () => {
        await sesion.restaurarSesion();
        return crearApi(sesion.leerSesionActual());
      },
      secureStore: jest.requireMock<App['secureStore']>('expo-secure-store'),
    };
  });
  if (!app) throw new Error('No se pudo cargar la app.');
  return app;
}

const publicar = (ruta: string, cuerpo: object) =>
  fetch(`${URL_API}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });

/** Cuentas nuevas en cada corrida, para no heredar sesiones de la anterior. */
const correo = (caso: string) => `${caso}-${Date.now()}@e2e.cellier.test`;

async function entrar(email: string) {
  const respuesta = await publicar('/api/v1/auth/test/login', { email, displayName: 'Ana Rivas' });
  if (!respuesta.ok) {
    throw new Error(`El login de pruebas respondió ${respuesta.status}. ¿Está el perfil "test"?`);
  }
  return (await respuesta.json()) as Parameters<App['sesion']['abrirSesion']>[0];
}

const guardado = () => JSON.parse(almacen.get('cellier.sesion') ?? 'null') as Par;
/** Obliga a renovar sin esperar los 15 minutos. */
const caducar = () =>
  almacen.set('cellier.sesion', JSON.stringify({ ...guardado(), caduca: 0 }));

/** La app canjea y muere antes de guardar: devuelve el par que recibió y perdió. */
async function canjearYMorir(): Promise<Par> {
  const { api, secureStore } = abrirApp();
  const perdido = new Promise<Par>((visto) => {
    jest.mocked(secureStore.setItemAsync).mockImplementationOnce((_clave, valor) => {
      visto(JSON.parse(valor) as Par);
      return new Promise(() => {});
    });
  });
  void api().then((cliente) => cliente.GET('/api/v1/me'));
  return perdido;
}

beforeAll(() => {
  globalThis.fetch = fetchDeVerdad;
});
beforeEach(() => almacen.clear());

test('la entrada real cabe con margen en el límite', async () => {
  await abrirApp().sesion.abrirSesion(await entrar(correo('tamano')));
  const bytes = Buffer.byteLength(almacen.get('cellier.sesion') ?? '');
  process.stdout.write(`Entrada de ${bytes} bytes.\n`);
  expect(bytes).toBeGreaterThan(300);
  expect(bytes).toBeLessThanOrEqual(ENTRADA_MAXIMA_BYTES);
});

test('renueva una vez para varias peticiones a la vez', async () => {
  const email = correo('varias');
  await abrirApp().sesion.abrirSesion(await entrar(email));
  caducar();
  const antes = guardado();
  const api = await abrirApp().api();
  const respuestas = await Promise.all([1, 2, 3].map(() => api.GET('/api/v1/me')));
  expect(respuestas.map(({ data }) => data?.email)).toEqual(Array(3).fill(email));
  expect(guardado().refreshToken).not.toBe(antes.refreshToken);
});

test('dentro de la ventana, el refresh repetido recupera el mismo par', async () => {
  const email = correo('dentro');
  await abrirApp().sesion.abrirSesion(await entrar(email));
  caducar();
  const viejo = guardado();
  const perdido = await canjearYMorir();
  expect(perdido.refreshToken).not.toBe(viejo.refreshToken);
  expect(guardado()).toEqual(viejo);

  const app = abrirApp();
  const { data } = await (await app.api()).GET('/api/v1/me');
  expect(data?.email).toBe(email);
  expect(guardado().accessToken).toBe(perdido.accessToken);
  expect(guardado().refreshToken).toBe(perdido.refreshToken);
  expect(app.sesion.leerSesion()).toBe('abierta');
});

describe('cerrar sesión revoca el refresh token en el servidor', () => {
  // Preguntar por un token revocado cierra las demás sesiones: por eso es lo último del test.
  const refrescar = async (refreshToken: string) =>
    (await publicar('/api/v1/auth/refresh', { refreshToken })).status;

  test('con red, en el momento', async () => {
    const { sesion } = abrirApp();
    await sesion.abrirSesion(await entrar(correo('cierre')));
    const { refreshToken } = guardado();
    await sesion.cerrarSesion();
    await sesion.revocarPendientes();
    expect(almacen.size).toBe(0);
    expect(await refrescar(refreshToken)).toBe(401);
  });

  test('sin red, en el siguiente arranque con red', async () => {
    const { sesion } = abrirApp();
    await sesion.abrirSesion(await entrar(correo('cierre-sin-red')));
    const { refreshToken } = guardado();
    globalThis.fetch = () => Promise.reject(new TypeError('Network request failed'));
    try {
      await sesion.cerrarSesion();
      await sesion.revocarPendientes();
    } finally {
      globalThis.fetch = fetchDeVerdad;
    }
    expect([...almacen.keys()]).toEqual(['cellier.revocaciones']);

    await abrirApp().sesion.revocarPendientes();
    expect(almacen.size).toBe(0);
    expect(await refrescar(refreshToken)).toBe(401);
  });
});

test('fuera de la ventana cierra la familia, y la app vuelve al login', async () => {
  const email = correo('fuera');
  const otroDispositivo = await entrar(email);
  await abrirApp().sesion.abrirSesion(await entrar(email));
  caducar();
  const perdido = await canjearYMorir();
  await new Promise((seguir) => setTimeout(seguir, 61_000));

  const app = abrirApp();
  await expect(app.api().then((api) => api.GET('/api/v1/me'))).rejects.toMatchObject({ name: 'SinSesionError' });
  expect(app.sesion.leerSesion()).toBe('cerrada');
  expect(almacen.size).toBe(0);

  for (const { refreshToken } of [perdido, otroDispositivo]) {
    expect((await publicar('/api/v1/auth/refresh', { refreshToken })).status).toBe(401);
  }
}, 80_000);
