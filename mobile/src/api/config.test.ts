import { leerUrlApi } from './config';

test('sin URL falla al arrancar, no en la primera petición', () => {
  expect(() => leerUrlApi(undefined, true)).toThrow('EXPO_PUBLIC_API_URL');
  expect(() => leerUrlApi('  ', true)).toThrow('EXPO_PUBLIC_API_URL');
});

test('fuera de desarrollo solo admite https', () => {
  expect(() => leerUrlApi('http://localhost:8080', false)).toThrow('https');
  expect(leerUrlApi('http://localhost:8080', true)).toBe('http://localhost:8080');
});

test('quita la barra final: las rutas de la especificación ya empiezan por /', () => {
  expect(leerUrlApi('https://cellier.app/', false)).toBe('https://cellier.app');
});
