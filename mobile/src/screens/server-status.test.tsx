import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { intentarDespertar } from '@/server/wake';
import { ThemeProvider } from '@/theme/theme';

import { AvisoServidor } from './server-status';

const callado = () => screen.queryAllByText(/./).length === 0;

/** TalkBack solo anuncia la región viva si es un grupo `accessible` (comprobado en un teléfono). */
const seAnuncia = (texto: string) => {
  let nodo = screen.getByText(texto).parent;
  while (nodo && nodo.props.accessibilityLiveRegion === undefined) nodo = nodo.parent;
  return nodo?.props.accessibilityLiveRegion === 'polite' && nodo.props.accessible === true;
};

test('solo habla dormido o caído, y Reintentar funciona', async () => {
  jest.useFakeTimers();
  let responder: (r: Response) => void = () => {};
  let fallar: (e: Error) => void = () => {};
  globalThis.fetch = jest.fn(
    () =>
      new Promise<Response>((bien, mal) => {
        responder = bien;
        fallar = mal;
      }),
  );

  await render(
    <ThemeProvider>
      <AvisoServidor />
    </ThemeProvider>,
  );
  await act(async () => intentarDespertar());
  await act(async () => jest.advanceTimersByTimeAsync(1_900));
  expect(callado()).toBe(true);

  await act(async () => jest.advanceTimersByTimeAsync(200));
  expect(seAnuncia('Despertando el servidor')).toBe(true);
  expect(seAnuncia('Puede tardar medio minuto.')).toBe(true);
  expect(screen.queryByText('El servidor no responde')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();

  await act(async () => fallar(new TypeError('Network request failed')));
  expect(seAnuncia('El servidor no responde')).toBe(true);
  expect(seAnuncia('Revisa tu conexión e inténtalo de nuevo.')).toBe(true);
  expect(screen.queryByText('Despertando el servidor')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(callado()).toBe(true);
  await act(async () => responder({ ok: true, status: 200 } as Response));
  expect(callado()).toBe(true);
  jest.useRealTimers();
});
