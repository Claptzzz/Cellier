import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import * as Clipboard from 'expo-clipboard';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Linking, Platform, Share } from 'react-native';

import type { components } from '@/api/schema';
import { showToast } from '@/components/ui/toast';
import { crearQueryClient } from '@/query/client';
import { conectarSesion } from '@/query/session';
import { despertarServidor } from '@/server/wake';
import { abrirSesion } from '@/session/session';
import { ThemeProvider } from '@/theme/theme';

import { CreateHousehold } from './create-household';
import { Entry } from './entry';
import { HouseholdGate } from './household-gate';
import { HouseholdHome } from './household-home';
import { JoinHousehold } from './join-household';

type Esquemas = components['schemas'];
type Hogar = Esquemas['HouseholdSummary'];
type Respuesta = { status: number; body: unknown };
type Ruta = Respuesta | 'sin red' | ((cuerpo: unknown) => Respuesta | 'sin red');

jest.mock('@/components/ui/toast', () => ({ showToast: jest.fn() }));

const AVISO = 'No existe ese hogar, o ya no perteneces a él.';
const hogar = (id: string, name: string, role: Hogar['role'] = 'MEMBER'): Hogar => ({
  id,
  name,
  role,
  memberCount: 2,
});
const RIVAS = hogar('rivas', 'Casa Rivas');
const DEPA = hogar('depa', 'Depa Ñuñoa', 'ADMIN');

/** El servidor de mentira: cada ruta responde lo que haya aquí cuando se le pregunta. */
let servidor: Record<string, Ruta>;
let pedidas: string[];
let cliente: ReturnType<typeof crearQueryClient>;
let desconectar: () => void;

const ok = (body: unknown): Respuesta => ({ status: 200, body });
const perfil = (id: string, ...households: Hogar[]) =>
  ok({ id, displayName: 'Ana', email: 'ana@e2e.cellier.test', households });
const detalle = (h: Hogar) => ok({ ...h, joinCode: 'K7M2QP9X', createdAt: '2026-12-25T12:00:00Z' });
const solicitud = (status: string) =>
  ok([{ id: 's', householdId: 'rivas', householdName: 'Casa Rivas', status }]);

beforeEach(async () => {
  Storage.clearSync();
  jest.mocked(showToast).mockClear();
  pedidas = [];
  servidor = {
    '/actuator/health': ok({}),
    '/api/v1/me': perfil('ana', RIVAS, DEPA),
    '/api/v1/households/rivas': detalle(RIVAS),
    '/api/v1/households/depa': detalle(DEPA),
    '/api/v1/join-requests/mine': ok([]),
  };
  globalThis.fetch = jest.fn(async (entrada: Request | string) => {
    const { url, method } = typeof entrada === 'string' ? { url: entrada, method: 'GET' } : entrada;
    const ruta = (method === 'GET' ? '' : `${method} `) + new URL(url).pathname;
    pedidas.push(ruta);
    const destino = servidor[ruta];
    const respuesta =
      typeof destino === 'function'
        ? destino(typeof entrada === 'string' || method === 'GET' ? null : await entrada.json())
        : destino;
    if (!respuesta) throw new Error(`El test no esperaba ${ruta}`);
    if (respuesta === 'sin red') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(respuesta.body), {
      status: respuesta.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  await despertarServidor();
  await abrirSesion({
    accessToken: 'acceso',
    refreshToken: 'refresco',
    expiresIn: 900,
  } as Esquemas['AuthResponse']);
  cliente = crearQueryClient();
  // Los reintentos solo harían esperar.
  cliente.setDefaultOptions({ queries: { retry: false } });
  desconectar = conectarSesion(cliente);
});
afterEach(() => {
  jest.useRealTimers();
  desconectar();
  cliente.clear();
});

// renderRouter pone temporizadores falsos.
const asentar = async () => {
  for (let vuelta = 0; vuelta < 10; vuelta++) {
    await act(() => jest.advanceTimersByTimeAsync(20));
  }
};

let ruta: () => string;
async function abrir(initialUrl = '/') {
  ({ getPathname: ruta } = await renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={cliente}>
          <ThemeProvider>
            <Stack screenOptions={{ headerShown: false }} />
          </ThemeProvider>
        </QueryClientProvider>
      ),
      index: Entry,
      'h/[householdId]/_layout': HouseholdGate,
      'h/[householdId]/home': HouseholdHome,
      create: CreateHousehold,
      join: JoinHousehold,
    },
    { initialUrl },
  ));
  await asentar();
}
const avisos = () => jest.mocked(showToast).mock.calls.map(([, { title }]) => title);

describe('a dónde lleva la entrada', () => {
  test('sin hogar ni solicitud pendiente, a crear o unirse; una ya resuelta no cuenta', async () => {
    servidor['/api/v1/me'] = perfil('ana');
    servidor['/api/v1/join-requests/mine'] = solicitud('APPROVED');
    await abrir();
    expect(ruta()).toBe('/');
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Unirse con un código' }));
    await asentar();
    expect(ruta()).toBe('/join');
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    await asentar();
    await fireEvent.press(screen.getByRole('button', { name: 'Crear un hogar' }));
    await asentar();
    expect(ruta()).toBe('/create');
  });

  test('con una solicitud pendiente, dice cuál espera', async () => {
    servidor['/api/v1/me'] = perfil('ana');
    servidor['/api/v1/join-requests/mine'] = solicitud('PENDING');
    await abrir();
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
    expect(screen.getByText(/Pediste entrar a Casa Rivas/)).toBeTruthy();
    expect(screen.queryByText('Todavía no tienes un hogar')).toBeNull();
  });

  test.each(['/api/v1/me', '/api/v1/join-requests/mine'])(
    'si falla %s, no dice que no tienes hogar',
    async (rota) => {
      servidor['/api/v1/me'] = perfil('ana');
      servidor[rota] = { status: 500, body: {} };
      await abrir();
      expect(screen.queryByText('Todavía no tienes un hogar')).toBeNull();
      expect(screen.getByRole('button', { name: 'Volver a cargar' })).toBeTruthy();
      // Y se puede seguir: al volver, sale lo que corresponde.
      servidor[rota] = rota.endsWith('me') ? perfil('ana', RIVAS) : ok([]);
      await fireEvent.press(screen.getByRole('button', { name: 'Volver a cargar' }));
      await asentar();
      expect(ruta()).toBe(rota.endsWith('me') ? '/h/rivas/home' : '/');
    },
  );

  test('con hogares, al último que usó esa persona y no al de otra cuenta', async () => {
    await abrir('/h/depa/home');
    expect(ruta()).toBe('/h/depa/home');
    cliente.clear();
    await abrir();
    expect(ruta()).toBe('/h/depa/home');
    cliente.clear();
    servidor['/api/v1/me'] = perfil('beto', RIVAS, DEPA);
    await abrir();
    expect(ruta()).toBe('/h/rivas/home');
    expect(avisos()).toEqual([]);
  });
});

describe('perder el acceso con el hogar abierto', () => {
  test.each([403, 404])('un %i del hogar avisa y pasa a otro', async (status) => {
    await abrir('/h/rivas/home');
    expect(screen.getByText('Casa Rivas')).toBeTruthy();
    servidor['/api/v1/me'] = perfil('ana', DEPA);
    servidor['/api/v1/households/rivas'] = { status, body: { detail: AVISO } };
    // Solo se repite la petición del hogar: es su respuesta la que tiene que sacar de aquí.
    await act(async () => void cliente.refetchQueries({ queryKey: ['hogar', 'rivas'] }));
    await asentar();
    expect(ruta()).toBe('/h/depa/home');
    expect(avisos()).toEqual([AVISO]);
  });

  test('si no queda ninguno, a la entrada', async () => {
    await abrir('/h/rivas/home');
    servidor['/api/v1/me'] = perfil('ana');
    servidor['/api/v1/households/rivas'] = { status: 404, body: {} };
    await act(async () => void cliente.refetchQueries({ queryKey: ['hogar', 'rivas'] }));
    await asentar();
    expect(ruta()).toBe('/');
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
  });

  test('si el servidor confirma que sigues siendo miembro, no te echa', async () => {
    await abrir('/h/rivas/home');
    servidor['/api/v1/households/rivas'] = { status: 403, body: {} };
    pedidas = [];
    await act(async () => void cliente.refetchQueries({ queryKey: ['hogar', 'rivas'] }));
    await asentar();
    // Preguntó una vez, y no se quedó preguntando en bucle.
    expect(pedidas.filter((p) => p === '/api/v1/me')).toHaveLength(1);
    expect(ruta()).toBe('/h/rivas/home');
    expect(avisos()).toEqual([]);
  });

  test('un hogar ajeno en la ruta recorre el mismo camino, sin pedir nada de él', async () => {
    await abrir('/h/ajeno/home');
    expect(ruta()).toBe('/h/rivas/home');
    expect(avisos()).toEqual([AVISO]);
    expect(pedidas).not.toContain('/api/v1/households/ajeno');
  });

  test('si no se puede confirmar con datos frescos, tampoco avisa', async () => {
    // Lo guardado todavía no incluye un hogar en el que te acaban de aceptar.
    cliente.setQueryData(['me'], (perfil('ana', DEPA) as Respuesta).body);
    servidor['/api/v1/me'] = 'sin red';
    await abrir('/h/rivas/home');
    expect(ruta()).toBe('/h/rivas/home');
    expect(avisos()).toEqual([]);
  });

  test('sin red no se sabe: no avisa ni cambia de hogar', async () => {
    servidor['/api/v1/me'] = 'sin red';
    await abrir('/h/rivas/home');
    expect(ruta()).toBe('/h/rivas/home');
    expect(avisos()).toEqual([]);
    expect(screen.getByText('No pudimos cargar tus hogares.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();
  });
});

describe('la pantalla del hogar', () => {
  test.each([
    [RIVAS, 'Ver el hogar en la web', '/h/rivas/home', /quien administra el hogar/],
    [DEPA, 'Gestionar el hogar', '/h/depa/manage', /tendrás que aceptar/],
  ] as const)('$name: enlace según el rol, y código para compartir', async (h, enlace, web, nota) => {
    const abrirEnlace = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const compartir = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await abrir(`/h/${h.id}/home`);
    await fireEvent.press(screen.getByRole('link', { name: enlace }));
    expect(abrirEnlace).toHaveBeenLastCalledWith(`https://api.test${web}`);
    expect(screen.getByText(nota)).toBeTruthy();
    expect(screen.getByLabelText('Código de ingreso: K 7 M 2 Q P 9 X')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Compartir código' }));
    expect(compartir).toHaveBeenLastCalledWith({
      message: `Entra a ${h.name} en Cellier con el código K7M2QP9X`,
    });
  });
});

describe('copiar el código', () => {
  const version = Platform.Version;
  const enAndroid = (api: number) => Object.defineProperty(Platform, 'Version', { get: () => api });
  afterEach(() => enAndroid(Number(version)));

  test.each([
    [32, ['Código copiado']],
    [33, []],
  ])('en la API %i copia solo el código, y avisa si no lo hace el sistema', async (api, dichos) => {
    enAndroid(api);
    await abrir('/h/rivas/home');
    await pulsar('Copiar código');
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('K7M2QP9X');
    expect(avisos()).toEqual(dichos);
  });

  test('si falla, lo dice', async () => {
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error('x'));
    await abrir('/h/rivas/home');
    await pulsar('Copiar código');
    expect(avisos()).toEqual(['No se pudo copiar']);
  });
});

const pulsar = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await asentar();
};
const envios = (r: string) => pedidas.filter((p) => p === `POST ${r}`).length;

describe('crear un hogar', () => {
  /** Los hogares que de verdad hay en el servidor. */
  let guardados: Hogar[];
  let respondeAlta: 'bien' | 'se pierde la respuesta' | 'no llega';
  /** Con la red cortada tampoco se puede comprobar. */
  let cortada: boolean;
  const seCreo = () => guardados.length;

  beforeEach(async () => {
    guardados = [];
    respondeAlta = 'bien';
    cortada = false;
    // Cada test es otra persona: la duda de un envío perdido sobrevive a la pantalla.
    const persona = `ana-${Math.random()}`;
    servidor['/actuator/health'] = () => (cortada ? 'sin red' : ok({}));
    servidor['/api/v1/me'] = () => (cortada ? 'sin red' : perfil(persona, ...guardados));
    servidor['POST /api/v1/households'] = (cuerpo) => {
      if (respondeAlta === 'no llega') return 'sin red';
      const nuevo = hogar(`h${guardados.length}`, (cuerpo as { name: string }).name, 'ADMIN');
      guardados.push(nuevo);
      servidor[`/api/v1/households/${nuevo.id}`] = detalle(nuevo);
      if (respondeAlta === 'bien') return { ...detalle(nuevo), status: 201 };
      return 'sin red';
    };
    await abrir('/create');
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), '  Casa Rivas ');
  });

  test('lleva al hogar nuevo, con su código', async () => {
    await pulsar('Crear hogar');
    expect(guardados[0]?.name).toBe('Casa Rivas');
    expect(ruta()).toBe('/h/h0/home');
    expect(screen.getByLabelText(/^Código de ingreso: K 7/)).toBeTruthy();
    expect(avisos()).toEqual(['Tu hogar está listo']);
  });

  test('sin nombre no envía nada', async () => {
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), '   ');
    await pulsar('Crear hogar');
    expect(screen.getByText('Ponle un nombre a tu hogar.')).toBeTruthy();
    expect(envios('/api/v1/households')).toBe(0);
  });

  test('si se pierde la respuesta, encuentra el que se creó y no envía otro', async () => {
    respondeAlta = 'se pierde la respuesta';
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/h/h0/home');
    expect(envios('/api/v1/households')).toBe(1);
  });

  test('si se corta la red del todo, lo dice; al reintentar comprueba antes de crear', async () => {
    const alta = servidor['POST /api/v1/households'] as (cuerpo: unknown) => Respuesta;
    servidor['POST /api/v1/households'] = (cuerpo) => {
      alta(cuerpo);
      cortada = true;
      return 'sin red';
    };
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/create');
    expect(screen.getByText(/no sabemos si el hogar se creó/)).toBeTruthy();
    // Otro intento sin red no borra la duda.
    await pulsar('Crear hogar');
    expect(screen.getByText(/no sabemos si el hogar se creó/)).toBeTruthy();

    // Salir de la pantalla y volver no hace que se olvide.
    await pulsar('Volver');
    cortada = false;
    await abrir('/create');
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), 'Casa Rivas');
    await pulsar('Crear hogar');
    expect(seCreo()).toBe(1);
    expect(envios('/api/v1/households')).toBe(1);
    expect(ruta()).toBe('/h/h0/home');
  });

  test('si el envío no llegó, no lo da por hecho y se puede repetir', async () => {
    respondeAlta = 'no llega';
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/create');
    expect(screen.getByText(/No pudimos crear el hogar/)).toBeTruthy();
    respondeAlta = 'bien';
    await pulsar('Crear hogar');
    expect(seCreo()).toBe(1);
    expect(ruta()).toBe('/h/h0/home');
  });

  test('un hogar creado aparte entre dos intentos no se confunde con el envío perdido', async () => {
    respondeAlta = 'no llega';
    await pulsar('Crear hogar');
    guardados.push(hogar('web', 'Creado en la web', 'ADMIN'));
    respondeAlta = 'bien';
    await pulsar('Crear hogar');
    expect(guardados.map(({ name }) => name)).toEqual(['Creado en la web', 'Casa Rivas']);
  });

  test('uno que ya tenías con el mismo nombre tampoco se confunde con el envío perdido', async () => {
    guardados.push(hogar('viejo', 'Casa Rivas', 'ADMIN'));
    respondeAlta = 'no llega';
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/create');
    respondeAlta = 'bien';
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/h/h1/home');
  });

  test('si la red se corta justo después de crearlo, igual entra', async () => {
    const alta = servidor['POST /api/v1/households'] as (cuerpo: unknown) => Respuesta;
    servidor['POST /api/v1/households'] = (cuerpo) => {
      const respuesta = alta(cuerpo);
      cortada = true;
      return respuesta;
    };
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/h/h0/home');
    expect(screen.getByText('Casa Rivas')).toBeTruthy();
  });

  test('desde otro hogar, abre el nuevo, y «atrás» no vuelve al anterior', async () => {
    guardados.push(RIVAS);
    servidor['/api/v1/households/rivas'] = detalle(RIVAS);
    await abrir('/h/rivas/home');
    await act(() => router.push('/create'));
    await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), 'Depa');
    await pulsar('Crear hogar');
    expect(ruta()).toBe('/h/h1/home');
    expect(router.canGoBack()).toBe(false);
  });

  test('dos toques seguidos envían uno', async () => {
    const boton = screen.getByRole('button', { name: 'Crear hogar' });
    await act(async () => {
      void fireEvent.press(boton);
      void fireEvent.press(boton);
    });
    await asentar();
    expect(envios('/api/v1/households')).toBe(1);
  });
});

describe('unirse por código', () => {
  const campo = () => screen.getByLabelText('Código de ingreso');
  const RUTA = '/api/v1/join-requests';
  let enviado: unknown;
  beforeEach(async () => {
    servidor['/api/v1/me'] = perfil('ana');
    servidor[`POST ${RUTA}`] = (cuerpo) => {
      enviado = cuerpo;
      servidor[`${RUTA}/mine`] = solicitud('PENDING');
      return { status: 201, body: { id: 's', householdName: 'Casa Rivas', status: 'PENDING' } };
    };
    // Desde la entrada, que se queda debajo con lo que sabía antes de enviar.
    await abrir();
    await pulsar('Unirse con un código');
  });

  test('pegar el mensaje compartido basta; al enviar, la entrada dice que espera', async () => {
    await fireEvent.changeText(campo(), 'Entra a CASA RIVAS en Cellier con el código K7M2QP9X');
    expect(campo().props.value).toBe('K7M2QP9X');
    await pulsar('Enviar solicitud');
    expect(enviado).toEqual({ joinCode: 'K7M2QP9X' });
    expect(ruta()).toBe('/');
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
    expect(avisos()).toEqual(['Solicitud enviada']);
  });

  test.each([
    ['k7m2 qp9', /tiene 8 caracteres/],
    ['K7M2QP9O', /nunca lleva 0, O, 1, I ni L/],
    ['K7M2-QP9', /Solo letras sin tilde/],
  ])('mal escrito (%s): lo explica y no lo envía', async (escrito, texto) => {
    await fireEvent.changeText(campo(), escrito);
    await pulsar('Enviar solicitud');
    expect(screen.getByText(texto)).toBeTruthy();
    expect(envios(RUTA)).toBe(0);
  });

  test.each([
    [404, 'No hay ningún hogar con ese código de ingreso.'],
    [409, 'Ya perteneces a ese hogar.'],
  ])('un %i enseña lo que dice el servidor, y se borra al corregir', async (status, detail) => {
    servidor[`POST ${RUTA}`] = (cuerpo) => {
      enviado = cuerpo;
      return { status, body: { status, detail } };
    };
    await fireEvent.changeText(campo(), 'k7m2qp9x');
    await pulsar('Enviar solicitud');
    expect(enviado).toEqual({ joinCode: 'K7M2QP9X' });
    expect(ruta()).toBe('/join');
    expect(screen.getByText(detail)).toBeTruthy();
    await fireEvent.changeText(campo(), 'K7M2QP9');
    expect(screen.queryByText(detail)).toBeNull();
  });

  test('sin respuesta, lo dice y conserva el código', async () => {
    servidor[`POST ${RUTA}`] = 'sin red';
    await fireEvent.changeText(campo(), 'K7M2QP9X');
    await pulsar('Enviar solicitud');
    expect(screen.getByText(/No pudimos enviar la solicitud/)).toBeTruthy();
    expect(campo().props.value).toBe('K7M2QP9X');
  });
});
