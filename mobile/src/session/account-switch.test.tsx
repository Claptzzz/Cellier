import { act, fireEvent, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import type { components } from '@/api/schema';
import RootLayout from '@/app/_layout';
import { showToast } from '@/components/ui/toast';
import { AnotherHousehold } from '@/screens/another-household';
import { CreateHousehold } from '@/screens/create-household';
import { Entry } from '@/screens/entry';
import { HouseholdGate } from '@/screens/household-gate';
import { HouseholdHome } from '@/screens/household-home';
import { HouseholdTabs } from '@/screens/household-tabs';
import { JoinHousehold } from '@/screens/join-household';
import { Login } from '@/screens/login';
import { Pantry } from '@/screens/pantry';
import { SentRequests } from '@/screens/sent-requests';

import { abrirSesion, cerrarSesion } from './session';

/**
 * Ana deja algo a medias, cierra sesión y entra Bruno en el mismo teléfono. Con la app entera, tal
 * como se monta: nada de lo que empezó Ana puede salir a nombre de Bruno ni llegar a su pantalla.
 */
jest.mock('@/components/ui/toast', () => ({ showToast: jest.fn(), ToastHost: () => null }));
jest.mock('@/components/ui/bottom-sheet', () => ({ BottomSheet: () => null }));
jest.mock('@gorhom/bottom-sheet', () => ({
  BottomSheetModalProvider: ({ children }: { children: unknown }) => children,
}));

const json = (status: number, cuerpo: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const perfil = (quien: string) => ({
  id: quien,
  displayName: quien,
  email: `${quien}@e2e.cellier.test`,
  households: [],
});

/** `POST /api/v1/households ana` */
let llegadas: string[];
/** Lo que el servidor tarda en contestarle a Ana. */
let retenidas: Record<string, (respuesta: Response) => void>;
let retener: string;
let ruta: () => string;

const asentar = async () => {
  for (let vuelta = 0; vuelta < 15; vuelta++) await act(() => jest.advanceTimersByTimeAsync(20));
};

const entrar = async (quien: string) => {
  await act(() =>
    abrirSesion({
      accessToken: `acceso-${quien}`,
      refreshToken: `refresco-${quien}`,
      expiresIn: 900,
    } as components['schemas']['AuthResponse']),
  );
  await asentar();
};

beforeEach(async () => {
  Storage.clearSync();
  (globalThis as unknown as { almacenSeguro: Map<string, string> }).almacenSeguro.clear();
  jest.mocked(showToast).mockClear();
  llegadas = [];
  retenidas = {};
  retener = '';
  globalThis.fetch = jest.fn(async (entrada: Request | string, opciones?: RequestInit) => {
    if (typeof entrada === 'string') return json(200);
    const { pathname } = new URL(entrada.url);
    const quien = entrada.headers.get('Authorization')?.replace('Bearer acceso-', '') ?? 'nadie';
    const peticion = `${entrada.method} ${pathname}`;
    llegadas.push(`${peticion} ${quien}`);
    if (quien === 'ana' && peticion === retener) {
      return new Promise<Response>((bien, mal) => {
        retenidas[peticion] = bien;
        const senal = opciones?.signal ?? entrada.signal;
        senal.addEventListener('abort', () => mal(new Error('abortada')));
      });
    }
    if (pathname === '/api/v1/me') return json(200, perfil(quien));
    if (pathname === '/api/v1/join-requests/mine') return json(200, []);
    return json(201, { id: 'nuevo', name: 'Casa Rivas', role: 'ADMIN', memberCount: 1 });
  }) as typeof fetch;

  ({ getPathname: ruta } = await renderRouter(
    {
      _layout: RootLayout,
      index: Entry,
      login: Login,
      'h/[householdId]/_layout': HouseholdGate,
      'h/[householdId]/(tabs)/_layout': HouseholdTabs,
      'h/[householdId]/(tabs)/pantry': Pantry,
      'h/[householdId]/(tabs)/home': HouseholdHome,
      create: CreateHousehold,
      join: JoinHousehold,
      another: AnotherHousehold,
      requests: SentRequests,
    },
    { initialUrl: '/' },
  ));
  await asentar();
  await entrar('ana');
});
afterEach(async () => {
  await act(() => cerrarSesion());
  jest.useRealTimers();
});

async function cambiarABruno() {
  await act(() => cerrarSesion());
  await asentar();
  expect(ruta()).toBe('/login');
  await entrar('bruno');
}

test.each<[string, string, () => Response]>([
  ['el alta responde 401', 'POST /api/v1/households', () => json(401)],
  [
    'el alta responde bien',
    'POST /api/v1/households',
    () => json(201, { id: 'de-ana', name: 'Casa de Ana', role: 'ADMIN', memberCount: 1 }),
  ],
  ['responde el paso anterior al alta', 'GET /api/v1/me', () => json(200, perfil('ana'))],
])('Ana crea un hogar, entra Bruno y %s', async (_caso, peticion, respuesta) => {
  await act(() => router.push('/create'));
  await asentar();
  await fireEvent.changeText(screen.getByLabelText('Nombre del hogar'), 'Casa de Ana');
  retener = peticion;
  await fireEvent.press(screen.getByRole('button', { name: 'Crear hogar' }));
  await asentar();
  const responder = retenidas[peticion];
  if (!responder) throw new Error(`Ana no llegó a enviar ${peticion}`);

  await cambiarABruno();
  expect(screen.getByText('bruno@e2e.cellier.test')).toBeTruthy();
  await act(async () => responder(respuesta()));
  await asentar();

  expect(llegadas.filter((l) => l.startsWith('POST') && l.endsWith('bruno'))).toEqual([]);
  expect(screen.getByText('bruno@e2e.cellier.test')).toBeTruthy();
  expect(ruta()).toBe('/');
  expect(showToast).not.toHaveBeenCalled();
});
