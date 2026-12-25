import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ApiError } from '@/api/error';
import { despertarServidor } from '@/server/wake';
import { elegirCuenta } from '@/session/google';
import { iniciarSesion } from '@/session/session';
import { ThemeProvider } from '@/theme/theme';

import { Login } from './login';

jest.mock('@/session/session', () => ({ iniciarSesion: jest.fn(async () => {}) }));

const conCodigo = (code: string) => Object.assign(new Error('x'), { code });
const boton = () => screen.getByRole('button', { name: 'Continuar con Google' });
/** El texto del aviso, si está en un grupo que TalkBack anuncia. */
function anunciado(texto: string | RegExp): boolean {
  let nodo = screen.getByText(texto).parent;
  while (nodo && nodo.props.accessibilityLiveRegion === undefined) nodo = nodo.parent;
  return nodo?.props.accessibilityLiveRegion === 'polite' && nodo.props.accessible === true;
}

beforeEach(async () => {
  globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200 }) as Response);
  await despertarServidor();
  jest.mocked(iniciarSesion).mockReset().mockResolvedValue();
  jest.mocked(elegirCuenta).mockReset().mockResolvedValue('token-de-google');
  await render(
    <ThemeProvider>
      <Login />
    </ThemeProvider>,
  );
});

test('manda a Cellier el token de la cuenta elegida, y lo anuncia', async () => {
  let abrir: () => void = () => {};
  jest.mocked(iniciarSesion).mockReturnValue(new Promise<void>((bien) => (abrir = bien)));
  await fireEvent.press(boton());
  expect(iniciarSesion).toHaveBeenCalledWith('token-de-google');
  expect(anunciado('Verificando tu cuenta')).toBe(true);
  expect(boton().props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  await act(async () => abrir());
});

test('cancelar no es un error: no dice nada y se puede volver a intentar', async () => {
  jest.mocked(elegirCuenta).mockResolvedValue(null);
  await fireEvent.press(boton());
  expect(iniciarSesion).not.toHaveBeenCalled();
  expect(screen.queryByTestId('icon-x-circle')).toBeNull();
  expect(boton().props.accessibilityState).toMatchObject({ disabled: false });
});

test.each<[Error, RegExp]>([
  [conCodigo('ERR_SIN_CUENTA'), /ninguna cuenta de Google/],
  [conCodigo('ERR_SIN_PLAY_SERVICES'), /Google Play Services/],
  [conCodigo('ERR_GOOGLE'), /No pudimos iniciar tu sesión/],
])('un fallo de Google se dice y se anuncia: %s', async (fallo, texto) => {
  jest.mocked(elegirCuenta).mockRejectedValue(fallo);
  await fireEvent.press(boton());
  expect(anunciado(texto)).toBe(true);

  jest.mocked(elegirCuenta).mockResolvedValue(null);
  await fireEvent.press(boton());
  expect(screen.queryByText(texto)).toBeNull();
});

test('si el backend rechaza el token, lo dice', async () => {
  jest.mocked(iniciarSesion).mockRejectedValue(new ApiError(401, undefined));
  await fireEvent.press(boton());
  expect(anunciado(/Google no confirmó tu cuenta/)).toBe(true);
});

test('si el servidor no responde, solo habla su aviso', async () => {
  globalThis.fetch = jest.fn(async () => Promise.reject(new TypeError('Network request failed')));
  jest.mocked(iniciarSesion).mockImplementation(despertarServidor);
  await fireEvent.press(boton());
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  expect(screen.queryByText(/No pudimos iniciar/)).toBeNull();
});
