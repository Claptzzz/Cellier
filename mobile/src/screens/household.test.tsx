import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import * as Clipboard from 'expo-clipboard';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AccessibilityInfo, Linking, Platform, Share, StyleSheet } from 'react-native';

import { type Api, crearApi } from '@/api/client';
import type { components } from '@/api/schema';
import { showToast } from '@/components/ui/toast';
import { crearQueryClient } from '@/query/client';
import { conectarSesion } from '@/query/session';
import { despertarServidor } from '@/server/wake';
import { ContextoApi } from '@/session/scope';
import { abrirSesion, leerSesion, leerSesionActual } from '@/session/session';
import { colores } from '@/theme/colors';
import { ThemeProvider } from '@/theme/theme';

import { CreateHousehold } from './create-household';
import { Entry } from './entry';
import { HouseholdGate } from './household-gate';
import { HouseholdHome } from './household-home';
import { AnotherHousehold } from './another-household';
import { HouseholdTabs } from './household-tabs';
import { JoinHousehold } from './join-household';
import { Pantry } from './pantry';
import { SentRequests } from './sent-requests';
import { Settings } from './settings';

type Esquemas = components['schemas'];
type Hogar = Esquemas['HouseholdSummary'];
type Respuesta = { status: number; body: unknown };
type Ruta = Respuesta | 'sin red' | ((cuerpo: unknown) => Respuesta | 'sin red' | Promise<Respuesta>);

jest.mock('@/components/ui/toast', () => ({ showToast: jest.fn() }));
jest.mock('@/components/ui/bottom-sheet', () => ({
  BottomSheet: ({ open, children }: { open: boolean; children: unknown }) => (open ? children : null),
}));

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
let api: Api;
let cliente: ReturnType<typeof crearQueryClient>;
let desconectar: () => void;

const ok = (body: unknown): Respuesta => ({ status: 200, body });
const perfil = (id: string, ...households: Hogar[]) =>
  ok({ id, displayName: 'Ana', email: 'ana@e2e.cellier.test', households });
const detalle = (h: Hogar) => ok({ ...h, joinCode: 'K7M2QP9X', createdAt: '2026-12-25T12:00:00Z' });
const pedida = (status: string, id = 's', householdId = 'rivas', householdName = 'Casa Rivas') => ({
  id,
  householdId,
  householdName,
  status,
});
const solicitud = (status: string) => ok([pedida(status)]);

beforeEach(async () => {
  Storage.clearSync();
  // Una revocación pendiente la heredaría el test siguiente.
  (globalThis as unknown as { almacenSeguro: Map<string, string> }).almacenSeguro.clear();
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
    // La despensa se prueba en pantry.test.tsx.
    const destino = servidor[ruta] ?? (ruta.endsWith('/pantry/items') ? ok([]) : undefined);
    const respuesta =
      typeof destino === 'function'
        ? await destino(typeof entrada === 'string' || method !== 'POST' ? null : await entrada.json())
        : destino;
    if (!respuesta) throw new Error(`El test no esperaba ${ruta}`);
    if (respuesta === 'sin red') throw new TypeError('Network request failed');
    return new Response(respuesta.status === 204 ? null : JSON.stringify(respuesta.body), {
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
  api = crearApi(leerSesionActual());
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
        <ContextoApi value={api}>
          <QueryClientProvider client={cliente}>
            <ThemeProvider>
              <Stack screenOptions={{ headerShown: false }} />
            </ThemeProvider>
          </QueryClientProvider>
        </ContextoApi>
      ),
      index: Entry,
      'h/[householdId]/_layout': HouseholdGate,
      'h/[householdId]/(tabs)/_layout': HouseholdTabs,
      'h/[householdId]/(tabs)/pantry': Pantry,
      'h/[householdId]/(tabs)/home': HouseholdHome,
      create: CreateHousehold,
      join: JoinHousehold,
      another: AnotherHousehold,
      requests: SentRequests,
      settings: Settings,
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
      expect(ruta()).toBe(rota.endsWith('me') ? '/h/rivas/pantry' : '/');
    },
  );

  test('con hogares, al último que usó esa persona y no al de otra cuenta', async () => {
    await abrir('/h/depa/home');
    expect(ruta()).toBe('/h/depa/home');
    cliente.clear();
    await abrir();
    expect(ruta()).toBe('/h/depa/pantry');
    cliente.clear();
    servidor['/api/v1/me'] = perfil('beto', RIVAS, DEPA);
    await abrir();
    expect(ruta()).toBe('/h/rivas/pantry');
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
    expect(ruta()).toBe('/h/depa/pantry');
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
    expect(ruta()).toBe('/h/rivas/pantry');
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

describe('ajustes', () => {
  const elegido = () =>
    screen
      .getAllByRole('radio')
      .filter((f) => (f.props.accessibilityState as { checked: boolean }).checked)
      .map((f) => f.props.accessibilityLabel as string);

  test('se abren desde Hogar, y «Volver» regresa ahí', async () => {
    await abrir('/h/rivas/home');
    // Cerrar sesión se mudó: no queda en los dos sitios.
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    await pulsar('Ajustes');
    expect(ruta()).toBe('/settings');
    expect(screen.getByText('ana@e2e.cellier.test')).toBeTruthy();
    await pulsar('Volver');
    expect(ruta()).toBe('/h/rivas/home');
  });

  test('el tema elegido se marca, se aplica al momento y sigue al reabrir', async () => {
    await abrir('/settings');
    expect(elegido()).toEqual(['Sistema. Igual que el teléfono']);
    await fireEvent.press(screen.getByRole('radio', { name: 'Oscuro' }));
    await asentar();
    expect(elegido()).toEqual(['Oscuro']);
    expect(StyleSheet.flatten(screen.getByText('Ajustes').props.style)).toMatchObject({
      color: colores.oscuro.text,
    });
    await abrir('/settings');
    expect(elegido()).toEqual(['Oscuro']);
  });

  test('cierra la sesión', async () => {
    await abrir('/settings');
    await pulsar('Cerrar sesión');
    expect(leerSesion()).toBe('cerrada');
  });

  test('si la cuenta no carga, lo dice, y aun así se puede cerrar sesión', async () => {
    servidor['/api/v1/me'] = { status: 500, body: {} };
    await abrir('/settings');
    expect(screen.getByText('No pudimos cargar tu cuenta.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();
    servidor['/api/v1/me'] = perfil('ana', RIVAS);
    await pulsar('Volver a cargar');
    expect(screen.getByText('ana@e2e.cellier.test')).toBeTruthy();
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

  test('lleva al hogar nuevo con su código a la vista; al reabrir la app, a su despensa', async () => {
    await pulsar('Crear hogar');
    expect(guardados[0]?.name).toBe('Casa Rivas');
    expect(ruta()).toBe('/h/h0/home');
    expect(screen.getByLabelText(/^Código de ingreso: K 7/)).toBeTruthy();
    expect(avisos()).toEqual(['Tu hogar está listo']);
    await abrir('/');
    expect(ruta()).toBe('/h/h0/pantry');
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
    await act(() => router.back());
    expect(ruta()).toBe('/h/h1/pantry');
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

describe('la sala de espera', () => {
  const MIAS = '/api/v1/join-requests/mine';
  const RETIRAR = 'DELETE /api/v1/join-requests/s';
  const pasar = async (ms: number) => {
    await act(() => jest.advanceTimersByTimeAsync(ms));
    await asentar();
  };
  const consultas = () => pedidas.filter((p) => p === MIAS).length;
  let dicho: jest.SpyInstance;
  const anuncios = () => dicho.mock.calls.map(([texto]) => texto as string);

  beforeEach(async () => {
    dicho = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
    servidor['/api/v1/me'] = perfil('ana');
    servidor[MIAS] = solicitud('PENDING');
    await abrir();
    pedidas = [];
  });
  afterEach(() => focusManager.setFocused(undefined));

  const aceptar = () => {
    servidor['/api/v1/me'] = perfil('ana', RIVAS);
    servidor[MIAS] = solicitud('APPROVED');
  };

  test('pregunta cada 15 s, y deja de hacerlo cuando ya hay respuesta', async () => {
    await pasar(14_000);
    expect(consultas()).toBe(0);
    await pasar(1_500);
    expect(consultas()).toBe(1);
    await pasar(15_000);
    expect(consultas()).toBe(2);
    servidor[MIAS] = solicitud('REJECTED');
    await pasar(15_000);
    expect(consultas()).toBe(3);
    await pasar(60_000);
    expect(consultas()).toBe(3);
  });

  test('en segundo plano no pregunta; al volver, enseguida', async () => {
    await act(async () => focusManager.setFocused(false));
    await pasar(120_000);
    expect(pedidas).toEqual([]);
    aceptar();
    await act(async () => focusManager.setFocused(true));
    await asentar();
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('con otra pantalla encima tampoco pregunta', async () => {
    await act(() => router.push('/create'));
    await pasar(60_000);
    expect(consultas()).toBe(0);
  });

  test('al aceptarte lo dice, no salta sola, y entra con el botón', async () => {
    aceptar();
    await pasar(16_000);
    expect(ruta()).toBe('/');
    expect(anuncios()).toEqual(['Te aceptaron en Casa Rivas. Ya puedes entrar.']);
    await pulsar('Entrar a Casa Rivas');
    expect(ruta()).toBe('/h/rivas/pantry');
    expect(router.canGoBack()).toBe(false);
  });

  test.each([
    ['/api/v1/me', MIAS],
    [MIAS, '/api/v1/me'],
  ])('si %s llega antes que %s, tampoco salta ni dice que no tienes hogar', async (_antes, lenta) => {
    await act(async () => focusManager.setFocused(false));
    aceptar();
    const respuesta = servidor[lenta] as Respuesta;
    const real = globalThis.fetch;
    globalThis.fetch = jest.fn(async (entrada: Request | string) => {
      const url = typeof entrada === 'string' ? entrada : entrada.url;
      if (url.endsWith(lenta)) {
        pedidas.push(lenta);
        await new Promise((seguir) => setTimeout(seguir, 3_000));
        return new Response(JSON.stringify(respuesta.body), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return real(entrada);
    }) as typeof fetch;
    await act(async () => focusManager.setFocused(true));
    for (let vuelta = 0; vuelta < 40; vuelta++) {
      await act(() => jest.advanceTimersByTimeAsync(200));
      expect(ruta()).toBe('/');
      expect(screen.queryByText('Todavía no tienes un hogar')).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('al rechazarte lo dice y deja seguir', async () => {
    servidor[MIAS] = solicitud('REJECTED');
    await pasar(16_000);
    expect(anuncios()).toEqual(['No aceptaron tu solicitud para entrar a Casa Rivas.']);
    expect(screen.getByText('Quien administra Casa Rivas la rechazó.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear un hogar' })).toBeTruthy();
    await pulsar('Unirse con un código');
    expect(ruta()).toBe('/join');
  });

  test('al abrir la app, un rechazo se ve; si después pediste otra cosa, ya no', async () => {
    cliente.clear();
    servidor[MIAS] = solicitud('REJECTED');
    await abrir();
    await pasar(1_000);
    expect(screen.getByText('No aceptaron tu solicitud')).toBeTruthy();
    expect(anuncios()).toEqual([]);
    cliente.clear();
    servidor[MIAS] = ok([pedida('CANCELLED', 't', 'depa', 'Depa'), pedida('REJECTED')]);
    await abrir();
    expect(screen.queryByText('No aceptaron tu solicitud')).toBeNull();
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
  });

  test('aceptada pero ya expulsada: no ofrece entrar', async () => {
    servidor[MIAS] = solicitud('APPROVED');
    await pasar(16_000);
    expect(screen.queryByRole('button', { name: /^Entrar a/ })).toBeNull();
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
    expect(anuncios()).toEqual([]);
  });

  test('si una consulta falla, no pierde la espera: lo dice y sigue preguntando', async () => {
    servidor[MIAS] = { status: 500, body: {} };
    await pasar(16_000);
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
    expect(screen.getByText(/No pudimos comprobar si te respondieron/)).toBeTruthy();
    aceptar();
    await pasar(16_000);
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('si el servidor vuelve, el sondeo quita el aviso de que no responde', async () => {
    servidor['/actuator/health'] = 'sin red';
    servidor[MIAS] = 'sin red';
    await act(async () => despertarServidor().catch(() => {}));
    await pasar(16_000);
    expect(screen.getByText('El servidor no responde')).toBeTruthy();
    // Un 5xx puede ser el proxy, con el servidor todavía caído.
    servidor[MIAS] = { status: 503, body: {} };
    await pasar(15_000);
    expect(screen.getByText('El servidor no responde')).toBeTruthy();
    servidor[MIAS] = solicitud('PENDING');
    await pasar(15_000);
    expect(screen.queryByText('El servidor no responde')).toBeNull();
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
  });

  test('si no puede confirmar los hogares, sigue esperando y lo vuelve a intentar', async () => {
    aceptar();
    servidor['/api/v1/me'] = { status: 500, body: {} };
    await pasar(16_000);
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
    aceptar();
    await pasar(16_000);
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('con varias pendientes, retira la que se pide', async () => {
    const otra = pedida('PENDING', 't', 'depa', 'Depa');
    servidor[MIAS] = ok([pedida('PENDING'), otra]);
    servidor[RETIRAR] = () => {
      servidor[MIAS] = ok([pedida('CANCELLED'), otra]);
      return { status: 204, body: null };
    };
    await pasar(16_000);
    expect(screen.getByText('Tus solicitudes esperan respuesta')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Retirar solicitud' })[0]!);
    await asentar();
    expect(pedidas.filter((p) => p.startsWith('DELETE'))).toEqual([RETIRAR]);
    expect(screen.queryByText(/Pediste entrar a Casa Rivas/)).toBeNull();
    expect(screen.getByText(/Pediste entrar a Depa/)).toBeTruthy();
  });

  test('retirar vuelve a empezar, aunque después no se pueda recargar la lista', async () => {
    servidor[RETIRAR] = () => {
      servidor[MIAS] = 'sin red';
      return { status: 204, body: null };
    };
    await pulsar('Retirar solicitud');
    expect(avisos()).toEqual(['Solicitud retirada']);
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
    expect(screen.queryByText('Tu solicitud espera respuesta')).toBeNull();
  });

  test('si la aceptaron justo antes de retirarla, enseña que te aceptaron', async () => {
    servidor[RETIRAR] = () => {
      aceptar();
      return { status: 409, body: { detail: 'Esa solicitud ya está resuelta.' } };
    };
    await pulsar('Retirar solicitud');
    expect(avisos()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('si ya estaba resuelta y no se puede recargar, no dice que falló retirarla', async () => {
    servidor[RETIRAR] = () => {
      servidor[MIAS] = 'sin red';
      return { status: 409, body: { detail: 'Esa solicitud ya está resuelta.' } };
    };
    await pulsar('Retirar solicitud');
    expect(screen.queryByText(/No pudimos retirar/)).toBeNull();
    expect(screen.getByText(/No pudimos comprobar si te respondieron/)).toBeTruthy();
  });

  test('unos hogares pedidos antes de que te aceptaran no tapan la respuesta', async () => {
    await pasar(14_000);
    let primera = true;
    servidor['/api/v1/me'] = () => {
      if (!primera) return perfil('ana', RIVAS);
      primera = false;
      return new Promise((seguir) => setTimeout(() => seguir(perfil('ana')), 5_000));
    };
    await act(async () => void cliente.invalidateQueries({ queryKey: ['me'] }));
    servidor[MIAS] = solicitud('APPROVED');
    await pasar(10_000);
    expect(screen.getByRole('button', { name: 'Entrar a Casa Rivas' })).toBeTruthy();
  });

  test('sin respuesta al retirar, lo dice; si sí había llegado, sale de la espera', async () => {
    servidor[RETIRAR] = 'sin red';
    await pulsar('Retirar solicitud');
    expect(screen.getByText(/No pudimos retirar la solicitud/)).toBeTruthy();
    expect(screen.getByText('Tu solicitud espera respuesta')).toBeTruthy();
    servidor[RETIRAR] = () => {
      servidor[MIAS] = solicitud('CANCELLED');
      return 'sin red';
    };
    await pulsar('Retirar solicitud');
    expect(screen.getByText('Todavía no tienes un hogar')).toBeTruthy();
  });
});

describe('cambiar de hogar', () => {
  const MIAS = '/api/v1/join-requests/mine';
  const TERCERO = hogar('playa', 'Casa de la playa');
  const abrirHoja = (nombre = 'Casa Rivas') => pulsar(`${nombre}. Cambiar de hogar`);
  const elegir = async (name: RegExp) => {
    await fireEvent.press(screen.getByRole('radio', { name }));
    await asentar();
  };
  const pasar = async (ms: number) => {
    await act(() => jest.advanceTimersByTimeAsync(ms));
    await asentar();
  };
  const pidio = (ruta: string) => pedidas.filter((p) => p === ruta).length;
  let dicho: jest.SpyInstance;
  beforeEach(() => {
    dicho = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
  });

  test('la hoja lista tus hogares y marca solo el abierto', async () => {
    await abrir('/h/rivas/home');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await abrirHoja();
    const filas = screen.getAllByRole('radio');
    expect(filas.map((f) => f.props.accessibilityLabel as string)).toEqual([
      'Casa Rivas. 2 personas · eres miembro',
      'Depa Ñuñoa. 2 personas · lo administras',
    ]);
    expect(filas.map((f) => (f.props.accessibilityState as { checked: boolean }).checked)).toEqual([
      true,
      false,
    ]);
    expect(screen.getAllByTestId('icon-check', { includeHiddenElements: true })).toHaveLength(1);
  });

  test('cambia, lo dice, «atrás» no vuelve al anterior y al reabrir sigue ahí', async () => {
    await abrir();
    expect(ruta()).toBe('/h/rivas/pantry');
    await abrirHoja();
    await elegir(/^Depa/);
    expect(ruta()).toBe('/h/depa/pantry');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(router.canGoBack()).toBe(false);
    await pasar(1_000);
    expect(dicho.mock.calls).toEqual([['Ahora estás en Depa Ñuñoa.']]);
    cliente.clear();
    await abrir();
    expect(ruta()).toBe('/h/depa/pantry');
  });

  test('tocar el que ya está abierto solo cierra la hoja', async () => {
    await abrir('/h/rivas/home');
    await abrirHoja();
    await elegir(/^Casa Rivas/);
    expect(ruta()).toBe('/h/rivas/home');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await pasar(1_000);
    expect(dicho).not.toHaveBeenCalled();
  });

  test('al abrirla vuelve a pedir la lista: un hogar nuevo aparece', async () => {
    await abrir('/h/rivas/home');
    servidor['/api/v1/me'] = perfil('ana', RIVAS, DEPA, TERCERO);
    await abrirHoja();
    expect(screen.getByRole('radio', { name: /^Casa de la playa/ })).toBeTruthy();
  });

  test('desde la hoja se llega a crear y a unirse', async () => {
    await abrir('/h/rivas/home');
    await abrirHoja();
    await pulsar('Crear o unirse a otro hogar');
    expect(ruta()).toBe('/another');
    await pulsar('Unirse con un código');
    expect(ruta()).toBe('/join');
    await pulsar('Volver');
    await pulsar('Crear un hogar');
    expect(ruta()).toBe('/create');
    await pulsar('Volver');
    await pulsar('Volver');
    expect(ruta()).toBe('/h/rivas/home');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  test.each([
    ['PENDING', true],
    ['REJECTED', true],
    ['APPROVED', false],
    ['CANCELLED', false],
  ])('«Solicitudes enviadas» con una %s: %s', async (status, sale) => {
    servidor[MIAS] = ok([pedida(status, 's', 'playa', 'Casa de la playa')]);
    await abrir('/h/rivas/home');
    await abrirHoja();
    const boton = screen.queryByRole('button', { name: 'Solicitudes enviadas' });
    expect(boton !== null).toBe(sale);
    expect(screen.queryByText(/No pudimos comprobar/)).toBeNull();
  });

  test('si no se pudieron cargar las solicitudes, lo dice', async () => {
    servidor[MIAS] = { status: 500, body: {} };
    await abrir('/h/rivas/home');
    await abrirHoja();
    expect(screen.getByText(/No pudimos comprobar si tienes solicitudes/)).toBeTruthy();
  });

  test('el hogar abierto no sondea; la pantalla de solicitudes sí', async () => {
    servidor[MIAS] = ok([pedida('PENDING', 's', 'playa', 'Casa de la playa')]);
    await abrir('/h/rivas/home');
    pedidas = [];
    await pasar(60_000);
    expect(pidio(MIAS)).toBe(0);
    await abrirHoja();
    await pulsar('Solicitudes enviadas');
    expect(ruta()).toBe('/requests');
    expect(screen.getByText(/aparecerá en «Tus hogares»/)).toBeTruthy();
    pedidas = [];
    await pasar(16_000);
    expect(pidio(MIAS)).toBe(1);

    servidor['/api/v1/me'] = perfil('ana', RIVAS, DEPA, TERCERO);
    servidor['/api/v1/households/playa'] = detalle(TERCERO);
    servidor[MIAS] = ok([pedida('APPROVED', 's', 'playa', 'Casa de la playa')]);
    await pasar(16_000);
    expect(ruta()).toBe('/requests');
    expect(dicho.mock.calls).toEqual([['Te aceptaron en Casa de la playa. Ya puedes entrar.']]);
    await pulsar('Entrar a Casa de la playa');
    expect(ruta()).toBe('/h/playa/pantry');
    expect(router.canGoBack()).toBe(false);
  });

  test('retirar la última deja la pantalla diciendo que no hay ninguna', async () => {
    servidor[MIAS] = ok([pedida('PENDING', 's', 'playa', 'Casa de la playa')]);
    servidor['DELETE /api/v1/join-requests/s'] = () => {
      servidor[MIAS] = ok([pedida('CANCELLED', 's', 'playa', 'Casa de la playa')]);
      return { status: 204, body: null };
    };
    await abrir('/requests');
    await pulsar('Retirar solicitud');
    expect(screen.getByText('No tienes solicitudes esperando respuesta.')).toBeTruthy();
  });

  test('sin poder cargarlas, no dice que no hay ninguna', async () => {
    servidor[MIAS] = { status: 500, body: {} };
    await abrir('/requests');
    expect(screen.getByText('No pudimos cargar tus solicitudes.')).toBeTruthy();
    expect(screen.queryByText(/No tienes solicitudes/)).toBeNull();
  });

  test('una lista vieja, pendiente de un hogar que ya es tuyo, no te retiene en la entrada', async () => {
    cliente.setQueryData(['solicitudes'], [pedida('PENDING')]);
    await abrir();
    expect(ruta()).toBe('/h/rivas/pantry');
  });
});
