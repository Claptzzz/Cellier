import Storage from 'expo-sqlite/kv-store';

import type { components } from '@/api/schema';

import { hogarInicial, recordarHogar } from './last';

type Perfil = components['schemas']['UserProfile'];
const perfil = (id: string, ...hogares: string[]) =>
  ({ id, households: hogares.map((hogar) => ({ id: hogar })) }) as Perfil;

test('empieza por el último usado; si ya no es suyo, por el primero', () => {
  expect(hogarInicial(perfil('ana'))).toBeNull();
  expect(hogarInicial(perfil('ana', 'a', 'b'))).toBe('a');
  recordarHogar('ana', 'b');
  expect(hogarInicial(perfil('ana', 'a', 'b'))).toBe('b');
  expect(hogarInicial(perfil('ana', 'a', 'c'))).toBe('a');
  expect(hogarInicial(perfil('ana'))).toBeNull();
});

test('es de cada usuario: otra cuenta no hereda el de la anterior, aunque compartan ese hogar', () => {
  recordarHogar('ana', 'b');
  expect(hogarInicial(perfil('beto', 'a', 'b'))).toBe('a');
  recordarHogar('beto', 'a');
  expect(hogarInicial(perfil('ana', 'a', 'b'))).toBe('b');
});

test('si no se puede leer, no impide entrar', () => {
  jest.mocked(Storage.getItemSync).mockImplementationOnce(() => {
    throw new Error('ilegible');
  });
  expect(hogarInicial(perfil('ana', 'a', 'b'))).toBe('a');
});
