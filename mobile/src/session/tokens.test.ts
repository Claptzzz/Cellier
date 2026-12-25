import * as SecureStore from 'expo-secure-store';

import { ENTRADA_MAXIMA_BYTES, guardarPar, leerPar, serializar } from './tokens';

const PAR = { accessToken: 'acceso', refreshToken: 'refresco', caduca: 1_800_000_000_000 };
const almacen = (globalThis as unknown as { almacenSeguro: Map<string, string> }).almacenSeguro;

beforeEach(() => almacen.clear());

test('el par va entero en una sola entrada', async () => {
  await guardarPar(PAR);
  expect(almacen.size).toBe(1);
  await expect(leerPar()).resolves.toEqual(PAR);
});

test.each(['{"accessToken":"a"', '{"accessToken":"a","caduca":1}', '"texto"', 'null'])(
  'lo que no se entiende es no tener sesión: %s',
  async (guardado) => {
    almacen.set('cellier.sesion', guardado);
    await expect(leerPar()).resolves.toBeNull();
  },
);

test('si no se puede descifrar, no hay sesión', async () => {
  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('DecryptException'));
  await expect(leerPar()).resolves.toBeNull();
});

/**
 * Un access token con los claims de TokenService y los datos más largos admisibles: 254 caracteres
 * de correo y 100 de nombre, de 4 bytes. Que el backend no añada claims lo vigila TokenServiceTest.
 */
test('la entrada más grande cabe con margen en el límite de 2048 bytes', () => {
  const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url');
  const accessToken = [
    parte({ alg: 'HS256' }),
    parte({
      iss: 'https://cellier.app',
      sub: '3f1c9a2e-5b7d-4a10-9c88-2f0e6b4d1a73',
      iat: 1_800_000_000,
      exp: 1_800_000_900,
      email: 'a'.repeat(254),
      name: '🫙'.repeat(100),
    }),
    'f'.repeat(43),
  ].join('.');
  const entrada = serializar({ accessToken, refreshToken: 'r'.repeat(43), caduca: PAR.caduca });
  expect(Buffer.byteLength(entrada)).toBeLessThanOrEqual(ENTRADA_MAXIMA_BYTES);
});
