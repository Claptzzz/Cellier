type Sesion = typeof import('./session');
type Api = typeof import('@/api/client').api;

const almacen = (globalThis as unknown as { almacenSeguro: Map<string, string> }).almacenSeguro;
const guardado = () => JSON.parse(almacen.get('cellier.sesion') ?? 'null') as unknown;

const respuestaAuth = (n: number) => ({
  accessToken: `acceso-${n}`,
  refreshToken: `refresco-${n}`,
  expiresIn: 900,
  user: {},
});
const json = (status: number, cuerpo: unknown = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Lo que llegó al servidor, en orden: `health`, `refresh refresco-1`, `GET /api/v1/me acceso-1`. */
let llegadas: string[];
let salud: () => Promise<Response>;
let refresco: (token: string) => Promise<Response>;
let cierre: (token: string) => Promise<Response>;
let datos: (acceso: string, peticion: Request) => Promise<Response>;
let sesion: Sesion;
let api: Api;
let olvidarCuenta: typeof import('./google').olvidarCuenta;
let setItemAsync: typeof import('expo-secure-store').setItemAsync;

/** Como volver a abrir la app: memoria nueva y el mismo almacén. */
function abrirApp() {
  jest.isolateModules(() => {
    sesion = jest.requireActual<Sesion>('./session');
    api = jest.requireActual<typeof import('@/api/client')>('@/api/client').api;
    ({ olvidarCuenta } = jest.requireMock<typeof import('./google')>('./google'));
    ({ setItemAsync } = jest.requireMock<typeof import('expo-secure-store')>('expo-secure-store'));
  });
}

const sembrar = (caduca = Date.now() + 900_000) =>
  almacen.set(
    'cellier.sesion',
    JSON.stringify({ accessToken: 'acceso-1', refreshToken: 'refresco-1', caduca }),
  );
const pasar = (ms: number) => jest.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  jest.useFakeTimers();
  almacen.clear();
  llegadas = [];
  salud = async () => json(200);
  refresco = async () => json(200, respuestaAuth(2));
  cierre = async () => new Response(null, { status: 204 });
  datos = async () => json(200, { displayName: 'Ana' });
  globalThis.fetch = jest.fn(async (entrada: string | URL | Request) => {
    if (!(entrada instanceof Request)) {
      llegadas.push('health');
      return salud();
    }
    const { pathname } = new URL(entrada.url);
    const abortada = new Promise<never>((_, mal) =>
      entrada.signal.addEventListener('abort', () => mal(new Error('abortada'))),
    );
    if (pathname === '/api/v1/auth/refresh') {
      const { refreshToken } = (await entrada.clone().json()) as { refreshToken: string };
      llegadas.push(`refresh ${refreshToken}`);
      return Promise.race([refresco(refreshToken), abortada]);
    }
    if (pathname === '/api/v1/auth/logout') {
      const { refreshToken } = (await entrada.clone().json()) as { refreshToken: string };
      llegadas.push(`logout ${refreshToken}`);
      return Promise.race([cierre(refreshToken), abortada]);
    }
    if (pathname === '/api/v1/auth/google') {
      llegadas.push('google');
      return json(200, respuestaAuth(9));
    }
    const acceso = entrada.headers.get('Authorization')?.replace('Bearer ', '') ?? 'nada';
    llegadas.push(`${entrada.method} ${pathname} ${acceso}`);
    return datos(acceso, entrada);
  }) as typeof fetch;
  abrirApp();
});
afterEach(() => jest.useRealTimers());

const pedir = () => api.GET('/api/v1/me').then(({ response }) => response.status);

test('al abrir, "todavía no lo sé" no es "cerrada"', async () => {
  sembrar();
  expect(sesion.leerSesion()).toBe('cargando');
  await sesion.restaurarSesion();
  expect(sesion.leerSesion()).toBe('abierta');

  almacen.clear();
  abrirApp();
  await sesion.restaurarSesion();
  expect(sesion.leerSesion()).toBe('cerrada');
});

test('sin sesión no sale ninguna petición', async () => {
  await expect(pedir()).rejects.toMatchObject({ name: 'SinSesionError' });
  expect(llegadas).toEqual([]);
});

test('con el access token vigente se usa tal cual', async () => {
  sembrar();
  await expect(pedir()).resolves.toBe(200);
  expect(llegadas).toEqual(['GET /api/v1/me acceso-1']);
});

test('caducado: despierta al servidor, renueva y usa el nuevo', async () => {
  sembrar(Date.now() + 5_000);
  await expect(pedir()).resolves.toBe(200);
  expect(llegadas).toEqual(['health', 'refresh refresco-1', 'GET /api/v1/me acceso-2']);
  expect(guardado()).toMatchObject({ accessToken: 'acceso-2', refreshToken: 'refresco-2' });
});

test('el canje espera a que el servidor despierte', async () => {
  sembrar(0);
  let despertar: (r: Response) => void = () => {};
  salud = () => new Promise((bien) => (despertar = bien));
  const peticion = pedir();
  await pasar(28_000);
  expect(llegadas).toEqual(['health']);
  despertar(json(200));
  await expect(peticion).resolves.toBe(200);
});

test('guarda el par nuevo antes de usarlo', async () => {
  sembrar(0);
  let vistoAlUsarlo: unknown;
  datos = async () => {
    vistoAlUsarlo = guardado();
    return json(200);
  };
  jest.mocked(setItemAsync).mockImplementationOnce(async (clave, valor) => {
    await new Promise((seguir) => setTimeout(seguir, 500));
    almacen.set(clave, valor);
  });
  const peticion = pedir();
  await pasar(400);
  expect(llegadas).toEqual(['health', 'refresh refresco-1']);
  await pasar(200);
  await peticion;
  expect(vistoAlUsarlo).toMatchObject({ refreshToken: 'refresco-2' });
});

test('si no se puede guardar, no lo usa: repite el canje, que da el mismo par', async () => {
  sembrar(0);
  jest.mocked(setItemAsync).mockRejectedValueOnce(new Error('WriteException'));
  const peticion = pedir();
  await pasar(1_000);
  await expect(peticion).resolves.toBe(200);
  expect(llegadas).toEqual([
    'health',
    'refresh refresco-1',
    'refresh refresco-1',
    'GET /api/v1/me acceso-2',
  ]);
});

test('varias peticiones a la vez comparten un solo canje', async () => {
  sembrar(0);
  await expect(Promise.all([pedir(), pedir(), pedir()])).resolves.toEqual([200, 200, 200]);
  expect(llegadas.filter((l) => l.startsWith('refresh'))).toEqual(['refresh refresco-1']);
});

test('un 401 de la API renueva y repite la petición con su cuerpo', async () => {
  sembrar();
  const cuerpos: string[] = [];
  datos = async (acceso, peticion) => {
    cuerpos.push(await peticion.text());
    return json(acceso === 'acceso-1' ? 401 : 200);
  };
  const { response } = await api.PATCH('/api/v1/me', { body: { displayName: 'Ana' } });
  expect(response.status).toBe(200);
  expect(cuerpos).toEqual(['{"displayName":"Ana"}', '{"displayName":"Ana"}']);
  expect(llegadas).toEqual([
    'PATCH /api/v1/me acceso-1',
    'health',
    'refresh refresco-1',
    'PATCH /api/v1/me acceso-2',
  ]);
});

test('un 401 que llega tarde usa el par ya renovado, sin otro canje', async () => {
  sembrar();
  datos = async (acceso) => {
    if (acceso !== 'acceso-1') return json(200);
    // La segunda vuelve cuando la primera ya renovó.
    if (llegadas.length === 2) await new Promise((seguir) => setTimeout(seguir, 5_000));
    return json(401);
  };
  const dos = Promise.all([pedir(), pedir()]);
  await pasar(5_000);
  await expect(dos).resolves.toEqual([200, 200]);
  expect(llegadas.filter((l) => l.startsWith('refresh'))).toHaveLength(1);
});

test('si la API sigue respondiendo 401 con el token nuevo, no insiste ni cierra la sesión', async () => {
  sembrar();
  datos = async () => json(401);
  await expect(pedir()).resolves.toBe(401);
  expect(llegadas).toHaveLength(4);
  expect(sesion.leerSesion()).toBe('abierta');
});

test('solo un 401 del refresh cierra la sesión', async () => {
  sembrar(0);
  refresco = async () => json(401);
  await expect(pedir()).rejects.toMatchObject({ name: 'SinSesionError' });
  expect(sesion.leerSesion()).toBe('cerrada');
  expect(guardado()).toBeNull();
  expect(llegadas).toEqual(['health', 'refresh refresco-1']);
});

test.each<[string, () => Promise<Response>, number]>([
  ['sin red', async () => Promise.reject(new TypeError('Network request failed')), 3],
  ['sin respuesta', () => new Promise(() => {}), 3],
  ['un 503', async () => json(503), 3],
  ['un 400', async () => json(400), 1],
])('%s en el refresh conserva la sesión', async (_caso, falla, intentos) => {
  sembrar(0);
  const antes = guardado();
  refresco = falla;
  const inicio = Date.now();
  const peticion = pedir().catch((error: unknown) => error);
  await pasar(40_000);
  expect(await peticion).toBeInstanceOf(Error);
  expect(sesion.leerSesion()).toBe('abierta');
  expect(guardado()).toEqual(antes);
  // Siempre el mismo token.
  expect(llegadas).toEqual(['health', ...Array<string>(intentos).fill('refresh refresco-1')]);
  expect(Date.now() - inicio).toBeLessThan(60_000);

  refresco = async () => json(200, respuestaAuth(2));
  await expect(pedir()).resolves.toBe(200);
});

test('todos los intentos caben en la ventana de gracia', async () => {
  sembrar(0);
  refresco = () => new Promise(() => {});
  const inicio = Date.now();
  let fin = Infinity;
  void pedir().catch(() => (fin = Date.now()));
  await pasar(120_000);
  expect(fin - inicio).toBeLessThan(45_000);
});

test('si el servidor no despierta, no se canjea nada', async () => {
  sembrar(0);
  salud = async () => Promise.reject(new TypeError('Network request failed'));
  await expect(pedir()).rejects.toThrow('Network request failed');
  expect(llegadas).toEqual(['health']);
  expect(sesion.leerSesion()).toBe('abierta');
});

describe('cerrar sesión', () => {
  const pendientes = () => JSON.parse(almacen.get('cellier.revocaciones') ?? '[]') as string[];
  const sinRed = async () => Promise.reject(new TypeError('Network request failed'));

  beforeEach(async () => {
    sembrar();
    await sesion.restaurarSesion();
  });

  test('borra lo local, olvida la cuenta de Google y revoca en el servidor', async () => {
    await sesion.cerrarSesion();
    await pasar(0);
    expect(sesion.leerSesion()).toBe('cerrada');
    expect(guardado()).toBeNull();
    expect(olvidarCuenta).toHaveBeenCalledTimes(1);
    expect(llegadas).toEqual(['health', 'logout refresco-1']);
    expect(pendientes()).toEqual([]);
  });

  test('sin red se cierra igual y la revocación queda pendiente hasta que se pueda', async () => {
    salud = sinRed;
    await sesion.cerrarSesion();
    await pasar(0);
    expect(sesion.leerSesion()).toBe('cerrada');
    expect(guardado()).toBeNull();
    expect(pendientes()).toEqual(['refresco-1']);

    abrirApp();
    salud = async () => json(200);
    llegadas = [];
    await sesion.revocarPendientes();
    expect(llegadas).toEqual(['health', 'logout refresco-1']);
    expect(pendientes()).toEqual([]);
  });

  test.each<[string, () => Promise<Response>, string[]]>([
    ['un 503', async () => json(503), ['refresco-1']],
    ['un corte', sinRed, ['refresco-1']],
    ['un 400', async () => json(400), []],
  ])('con %s en el logout, lo pendiente es lo que toca', async (_caso, falla, quedan) => {
    cierre = falla;
    await sesion.cerrarSesion();
    await pasar(0);
    expect(pendientes()).toEqual(quedan);
  });

  test('un logout sin respuesta no bloquea los siguientes', async () => {
    cierre = () => new Promise(() => {});
    await sesion.cerrarSesion();
    await pasar(10_000);
    cierre = async () => new Response(null, { status: 204 });
    await sesion.revocarPendientes();
    expect(pendientes()).toEqual([]);
  });

  test('durante un canje: espera, no guarda el par nuevo y revoca los dos', async () => {
    sembrar(0);
    abrirApp();
    let responder: (r: Response) => void = () => {};
    refresco = () => new Promise((bien) => (responder = bien));
    const peticion = pedir().catch((error: unknown) => error);
    await pasar(0);
    await sesion.cerrarSesion();
    await pasar(1_000);
    expect(sesion.leerSesion()).toBe('cerrada');
    // Revocar ahora el token que se está canjeando lo convertiría en reuso.
    expect(llegadas).toEqual(['health', 'refresh refresco-1']);

    responder(json(200, respuestaAuth(2)));
    expect(await peticion).toMatchObject({ name: 'SinSesionError' });
    await pasar(0);
    expect(guardado()).toBeNull();
    expect(sesion.leerSesion()).toBe('cerrada');
    expect(llegadas.filter((l) => l.startsWith('logout'))).toEqual([
      'logout refresco-1',
      'logout refresco-2',
    ]);
  });

  test('entrar otra vez con un canje a medias no pierde la sesión nueva', async () => {
    sembrar(0);
    abrirApp();
    let responder: (r: Response) => void = () => {};
    refresco = () => new Promise((bien) => (responder = bien));
    const peticion = pedir().catch(() => {});
    await pasar(0);
    await sesion.cerrarSesion();
    const entrada = sesion.iniciarSesion('token-de-google');
    await pasar(1_000);
    expect(llegadas).not.toContain('google');
    responder(json(200, respuestaAuth(2)));
    await Promise.all([peticion, entrada]);
    await pasar(0);
    expect(sesion.leerSesion()).toBe('abierta');
    expect(guardado()).toMatchObject({ refreshToken: 'refresco-9' });
  });

  test('si la app muere mientras cierra, al abrirla no usa el token apuntado', async () => {
    almacen.set('cellier.revocaciones', '["refresco-1"]');
    abrirApp();
    await sesion.restaurarSesion();
    expect(sesion.leerSesion()).toBe('cerrada');
  });
});

test('iniciar sesión despierta al servidor, guarda el par y abre', async () => {
  await sesion.restaurarSesion();
  await sesion.iniciarSesion('token-de-google');
  expect(llegadas).toEqual(['health', 'google']);
  expect(guardado()).toMatchObject({ accessToken: 'acceso-9', refreshToken: 'refresco-9' });
  expect(sesion.leerSesion()).toBe('abierta');
});
