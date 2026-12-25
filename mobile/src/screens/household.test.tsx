import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Linking, Share } from 'react-native';

import type { components } from '@/api/schema';
import { showToast } from '@/components/ui/toast';
import { crearQueryClient } from '@/query/client';
import { conectarSesion } from '@/query/session';
import { despertarServidor } from '@/server/wake';
import { abrirSesion } from '@/session/session';
import { ThemeProvider } from '@/theme/theme';

import { Entry } from './entry';
import { HouseholdGate } from './household-gate';
import { HouseholdHome } from './household-home';

type Esquemas = components['schemas'];
type Hogar = Esquemas['HouseholdSummary'];
type Respuesta = { status: number; body: unknown };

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
let servidor: Record<string, Respuesta | 'sin red'>;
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
    const ruta = new URL(typeof entrada === 'string' ? entrada : entrada.url).pathname;
    pedidas.push(ruta);
    const respuesta = servidor[ruta];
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
            <Slot />
          </ThemeProvider>
        </QueryClientProvider>
      ),
      index: Entry,
      'h/[householdId]/_layout': HouseholdGate,
      'h/[householdId]/home': HouseholdHome,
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
    const abrirEnlace = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await fireEvent.press(screen.getByRole('link', { name: 'Crear o unirse en la web' }));
    expect(abrirEnlace).toHaveBeenCalledWith('https://api.test/onboarding');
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
