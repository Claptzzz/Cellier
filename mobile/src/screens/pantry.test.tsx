import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AccessibilityInfo, Linking, StyleSheet } from 'react-native';

import { type Api, crearApi } from '@/api/client';
import type { components } from '@/api/schema';
import type { Articulo } from '@/pantry/queries';
import { crearQueryClient } from '@/query/client';
import { conectarSesion } from '@/query/session';
import { despertarServidor } from '@/server/wake';
import { ContextoApi } from '@/session/scope';
import { abrirSesion, leerSesionActual } from '@/session/session';
import { ThemeProvider } from '@/theme/theme';

import { HouseholdGate } from './household-gate';
import { HouseholdHome } from './household-home';
import { HouseholdTabs } from './household-tabs';
import { Pantry } from './pantry';

jest.mock('@/components/ui/bottom-sheet', () => ({
  BottomSheet: ({ open, children }: { open: boolean; children: unknown }) => (open ? children : null),
}));

const RIVAS = '/api/v1/households/rivas/pantry/items';
const DEPA = '/api/v1/households/depa/pantry/items';
type Respuesta = unknown[] | 'sin red' | 'sin respuesta' | 500;

let despensas: Record<string, Respuesta>;
let api: Api;
let cliente: ReturnType<typeof crearQueryClient>;
let desconectar: () => void;
let ruta: () => string;

const articulo = (name: string, cambios: Partial<Articulo> = {}): Articulo => ({
  id: name,
  product: { id: name, name, unit: 'UNIT' },
  quantity: 3,
  parLevel: null,
  version: 0,
  ...cambios,
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(async () => {
  Storage.clearSync();
  despensas = { [RIVAS]: [], [DEPA]: [] };
  globalThis.fetch = jest.fn(async (entrada: Request | string) => {
    const { pathname } = new URL(typeof entrada === 'string' ? entrada : entrada.url);
    const despensa = despensas[pathname];
    if (despensa === 'sin red') throw new TypeError('Network request failed');
    if (despensa === 'sin respuesta') return new Promise<Response>(() => {});
    if (despensa === 500) return json({}, 500);
    if (despensa) return json(despensa);
    if (pathname === '/api/v1/me') {
      return json({
        id: 'ana',
        households: ['rivas', 'depa'].map((id) => ({
          id,
          name: `Casa ${id}`,
          role: 'MEMBER',
          memberCount: 2,
        })),
      });
    }
    return json(pathname.endsWith('/mine') ? [] : { joinCode: 'K7M2QP9X' });
  }) as typeof fetch;
  await despertarServidor();
  await abrirSesion({
    accessToken: 'acceso',
    refreshToken: 'refresco',
    expiresIn: 900,
  } as components['schemas']['AuthResponse']);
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

const asentar = async () => {
  for (let vuelta = 0; vuelta < 10; vuelta++) {
    await act(() => jest.advanceTimersByTimeAsync(20));
  }
};
async function abrir(initialUrl = '/h/rivas/pantry') {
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
      'h/[householdId]/_layout': HouseholdGate,
      'h/[householdId]/(tabs)/_layout': HouseholdTabs,
      'h/[householdId]/(tabs)/pantry': Pantry,
      'h/[householdId]/(tabs)/home': HouseholdHome,
    },
    { initialUrl },
  ));
  await asentar();
}
const recargar = async () => {
  await act(async () => void cliente.refetchQueries({ queryKey: ['despensa', 'rivas'] }));
  await asentar();
};
const pestana = (name: string) => screen.getByRole('tab', { name });
const VACIA = 'Tu despensa está vacía';

describe('lo que se sabe y lo que no', () => {
  test('mientras no responde, un esqueleto y nunca «vacía»', async () => {
    despensas[RIVAS] = 'sin respuesta';
    await abrir();
    expect(screen.getByLabelText('Cargando la despensa')).toBeTruthy();
    expect(screen.queryByText(VACIA)).toBeNull();
  });

  test('vacía de verdad: lo dice, y ofrece agregar en la web', async () => {
    const abrirEnlace = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await abrir();
    expect(screen.getByText(VACIA)).toBeTruthy();
    expect(screen.queryByLabelText('Cargando la despensa')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Agregar productos en la web' }));
    expect(abrirEnlace).toHaveBeenLastCalledWith('https://api.test/h/rivas/pantry');
  });

  test.each(['sin red', 500] as const)('si falla (%s) lo dice, y se puede repetir', async (fallo) => {
    despensas[RIVAS] = fallo;
    await abrir();
    expect(screen.getByText('No pudimos cargar la despensa.')).toBeTruthy();
    expect(screen.queryByText(VACIA)).toBeNull();
    expect(screen.queryByLabelText('Cargando la despensa')).toBeNull();
    despensas[RIVAS] = [articulo('Huevos')];
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a cargar' }));
    await asentar();
    expect(screen.getByText('Huevos')).toBeTruthy();
    expect(screen.queryByText(/No pudimos/)).toBeNull();
  });

  test('si falla al actualizar, se queda la lista y avisa de que puede ser vieja', async () => {
    despensas[RIVAS] = [articulo('Huevos')];
    await abrir();
    despensas[RIVAS] = 'sin red';
    await recargar();
    expect(screen.getByText('Huevos')).toBeTruthy();
    expect(screen.getByText(/Lo que ves puede haber cambiado/)).toBeTruthy();
  });
});

test('lo que se acabó va al final, con su cuenta', async () => {
  despensas[RIVAS] = [articulo('Arroz', { quantity: 0 }), articulo('Huevos'), articulo('Té')];
  await abrir();
  const nombres = screen.getAllByText(/^(Arroz|Huevos|Té)$/, { includeHiddenElements: true });
  expect(nombres.map((n) => n.props.children as string)).toEqual(['Huevos', 'Té', 'Arroz']);
  expect(screen.getByRole('header', { name: 'Se acabó' })).toBeTruthy();
  expect(screen.getByText('1 producto')).toBeTruthy();
});

test('sin nada agotado, no hay apartado «Se acabó»', async () => {
  despensas[RIVAS] = [articulo('Huevos')];
  await abrir();
  expect(screen.queryByText('Se acabó')).toBeNull();
});

test('la fila: «de 12» solo con objetivo, un solo estado y nada atenuado', async () => {
  despensas[RIVAS] = [
    articulo('Huevos', { quantity: 0, parLevel: 12, expiresAt: '2020-01-01' }),
    articulo('Arroz'),
  ];
  await abrir();
  const oculto = { includeHiddenElements: true };
  expect(screen.getAllByText(/^de /, oculto)).toHaveLength(1);
  expect(screen.queryByText(/Venció/, oculto)).toBeNull();
  expect(screen.getByLabelText('Huevos. 0 unidades, de 12. Se acabó')).toBeTruthy();
  expect(screen.getByLabelText('Arroz. 3 unidades, sin nivel objetivo')).toBeTruthy();
  // Una sola parada del lector por fila: la banda no es otra.
  expect(screen.getAllByLabelText(/^Huevos/)).toHaveLength(1);
  let nodo: ReturnType<typeof screen.getByText> | null = screen.getByText('Huevos', oculto);
  for (; nodo; nodo = nodo.parent) {
    expect(StyleSheet.flatten(nodo.props.style)?.opacity ?? 1).toBe(1);
  }
});

describe('las pestañas', () => {
  test('son dos, dicen cuál está elegida y en qué posición van', async () => {
    await abrir();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(pestana('Despensa').props).toMatchObject({
      accessibilityState: { selected: true },
      accessibilityHint: '1 de 2',
    });
    expect(pestana('Hogar').props).toMatchObject({
      accessibilityState: { selected: false },
      accessibilityHint: '2 de 2',
    });
    await fireEvent.press(pestana('Hogar'));
    await asentar();
    expect(ruta()).toBe('/h/rivas/home');
    expect(pestana('Hogar').props.accessibilityState).toEqual({ selected: true });
    expect(pestana('Despensa').props.accessibilityState).toEqual({ selected: false });
  });

  test('la que no estaba en la ruta también sabe de qué hogar es', async () => {
    despensas[DEPA] = [articulo('Café')];
    await abrir('/h/depa/home');
    await fireEvent.press(pestana('Despensa'));
    await asentar();
    expect(ruta()).toBe('/h/depa/pantry');
    expect(screen.getByText('Café')).toBeTruthy();
  });

  test('desde Hogar, «atrás» lleva a la despensa y no fuera de la app', async () => {
    await abrir();
    await fireEvent.press(pestana('Hogar'));
    await asentar();
    await act(async () => router.back());
    await asentar();
    expect(ruta()).toBe('/h/rivas/pantry');
    expect(router.canGoBack()).toBe(false);
  });
});

test('al cambiar de hogar no se ve ni un momento la despensa del otro', async () => {
  despensas[RIVAS] = [articulo('Huevos')];
  despensas[DEPA] = 'sin respuesta';
  await abrir();
  await act(async () => router.replace('/h/depa/pantry'));
  await asentar();
  expect(screen.queryByText('Huevos')).toBeNull();
  expect(screen.getByLabelText('Cargando la despensa')).toBeTruthy();
});

describe('buscar, ordenar y filtrar', () => {
  const CAMPO = 'Buscar en la despensa';
  const con = (name: string, category?: string, cambios: Partial<Articulo> = {}) =>
    articulo(name, { product: { id: name, name, unit: 'UNIT', category }, ...cambios });
  const filas = () =>
    screen
      .queryAllByLabelText(/sin nivel objetivo/)
      .map((f) => (f.props.accessibilityLabel as string).split('.')[0]);
  const escribir = async (texto: string) => {
    await fireEvent.changeText(screen.getByLabelText(CAMPO), texto);
    await asentar();
  };
  const pulsar = async (name: string | RegExp, rol = 'button') => {
    await fireEvent.press(screen.getByRole(rol as 'button', { name }));
    await asentar();
  };
  const callarse = () => act(() => jest.advanceTimersByTimeAsync(1_000));
  let dicho: jest.SpyInstance;

  beforeEach(() => {
    dicho = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
    despensas[RIVAS] = [
      con('Leche', 'Lácteos', { quantity: 5 }),
      con('Piña', undefined, { quantity: 2, expiresAt: '2099-01-02' }),
      con('Queso', 'Lácteos', { quantity: 0 }),
      con('Arroz', 'Despensa', { quantity: 9, expiresAt: '2099-01-01' }),
    ];
  });

  test('busca sin tildes, dice cuántos quedan, y se puede borrar', async () => {
    await abrir();
    expect(filas()).toEqual(['Arroz', 'Leche', 'Piña', 'Queso']);
    expect(screen.queryByRole('button', { name: 'Borrar la búsqueda' })).toBeNull();
    await escribir('lacteos');
    expect(filas()).toEqual(['Leche', 'Queso']);
    expect(screen.getByText('2 de 4 productos')).toBeTruthy();
    await pulsar('Borrar la búsqueda');
    expect(filas()).toHaveLength(4);
    expect(screen.queryByText(/ de 4 productos/)).toBeNull();
  });

  test('TalkBack oye una sola cuenta al terminar de escribir, aunque la cifra no cambie', async () => {
    await abrir();
    await callarse();
    expect(dicho).not.toHaveBeenCalled();
    for (const texto of ['l', 'la', 'lac']) await fireEvent.changeText(screen.getByLabelText(CAMPO), texto);
    await callarse();
    expect(dicho.mock.calls).toEqual([['2 de 4 productos']]);
    await escribir('lact');
    await callarse();
    await escribir('zzz');
    await callarse();
    expect(dicho.mock.calls.slice(1)).toEqual([['2 de 4 productos'], ['Ningún producto encaja']]);
    // Una recarga no es una búsqueda.
    dicho.mockClear();
    await recargar();
    await callarse();
    expect(dicho).not.toHaveBeenCalled();
  });

  test('sin resultados no es «vacía», y se sale con un botón', async () => {
    await abrir();
    await escribir('zzz');
    expect(screen.getByText('Nada encaja con esa búsqueda')).toBeTruthy();
    expect(screen.queryByText(VACIA)).toBeNull();
    await pulsar('Quitar filtros');
    expect(filas()).toHaveLength(4);
    await callarse();
    expect(dicho).toHaveBeenLastCalledWith('4 productos');
  });

  test('filtra por categoría, y lo dice en el botón y en voz alta', async () => {
    await abrir();
    await pulsar('Categoría: todas');
    await pulsar('Lácteos', 'radio');
    expect(filas()).toEqual(['Leche', 'Queso']);
    expect(screen.getByRole('button', { name: 'Categoría: Lácteos' })).toBeTruthy();
    await callarse();
    expect(dicho).toHaveBeenLastCalledWith('2 de 4 productos');
    await pulsar('Categoría: Lácteos');
    await pulsar('Todas', 'radio');
    expect(filas()).toHaveLength(4);
  });

  test('si nadie usa categorías, no se ofrecen', async () => {
    despensas[RIVAS] = [con('Leche')];
    await abrir();
    expect(screen.queryByRole('button', { name: /^Categoría/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Orden: Nombre' })).toBeTruthy();
  });

  test.each([
    ['Queda menos', ['Piña', 'Leche', 'Arroz', 'Queso']],
    ['Vence antes', ['Arroz', 'Piña', 'Leche', 'Queso']],
  ])('ordena por «%s», con lo agotado siempre al final', async (orden, esperado) => {
    await abrir();
    await pulsar('Orden: Nombre');
    await pulsar(orden, 'radio');
    expect(filas()).toEqual(esperado);
  });

  test('con la despensa vacía o sin cargar no hay buscador', async () => {
    despensas[RIVAS] = [];
    await abrir();
    expect(screen.queryByLabelText(CAMPO)).toBeNull();
    despensas[RIVAS] = 'sin red';
    cliente.clear();
    await abrir();
    expect(screen.queryByLabelText(CAMPO)).toBeNull();
  });

  test('la búsqueda no pasa a otro hogar', async () => {
    despensas[DEPA] = [con('Café')];
    await abrir();
    await escribir('leche');
    await act(async () => router.replace('/h/depa/pantry'));
    await asentar();
    expect(filas()).toEqual(['Café']);
    expect(screen.getByLabelText(CAMPO).props.value).toBe('');
  });
});
