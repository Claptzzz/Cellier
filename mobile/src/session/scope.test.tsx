import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';

import type { components } from '@/api/schema';

import { SessionScope, useApi } from './scope';
import { abrirSesion, cerrarSesion } from './session';

const entrar = (quien: string) =>
  act(() =>
    abrirSesion({
      accessToken: quien,
      refreshToken: quien,
      expiresIn: 900,
    } as components['schemas']['AuthResponse']),
  );

test('lo que una persona guarde tarde en su caché no le llega a la siguiente', async () => {
  globalThis.fetch = jest.fn(async () => new Response('{}')) as typeof fetch;
  const { result } = await renderHook(() => ({ api: useApi(), cliente: useQueryClient() }), {
    wrapper: SessionScope,
  });
  await entrar('ana');
  const deAna = result.current;
  deAna.cliente.setQueryData(['me'], 'Ana');

  await act(() => cerrarSesion());
  expect(deAna.cliente.getQueryData(['me'])).toBeUndefined();
  await entrar('bruno');
  expect(result.current.api).not.toBe(deAna.api);
  deAna.cliente.setQueryData(['me'], 'Ana');
  expect(result.current.cliente.getQueryData(['me'])).toBeUndefined();

  deAna.cliente.clear();
  await act(() => cerrarSesion());
});
