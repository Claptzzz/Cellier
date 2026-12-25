import { crearQueryClient } from './client';
import { conectarSesion } from './session';

let mockSesion = 'abierta';
let mockServidor = 'comprobando';
const mockRevocar = jest.fn(async () => {});
const mockOyentes: Record<'sesion' | 'servidor', () => void> = {
  sesion: () => {},
  servidor: () => {},
};
jest.mock('@/session/session', () => ({
  SinSesionError: class extends Error {},
  leerSesion: () => mockSesion,
  revocarPendientes: () => mockRevocar(),
  suscribirSesion: (f: () => void) => ((mockOyentes.sesion = f), () => {}),
}));
jest.mock('@/server/wake', () => ({
  leerServidor: () => mockServidor,
  suscribirServidor: (f: () => void) => ((mockOyentes.servidor = f), () => {}),
}));

let cliente: ReturnType<typeof crearQueryClient>;
beforeEach(() => {
  cliente = crearQueryClient();
  conectarSesion(cliente);
});
// Si no, el temporizador que limpia la caché deja Jest esperando.
afterEach(() => cliente.clear());

test('al cerrarse la sesión se olvidan los datos de la persona', () => {
  cliente.setQueryData(['me'], { displayName: 'Ana' });
  mockOyentes.sesion();
  expect(cliente.getQueryData(['me'])).toBeDefined();
  mockSesion = 'cerrada';
  mockOyentes.sesion();
  expect(cliente.getQueryData(['me'])).toBeUndefined();
});

test('cuando el servidor responde, y solo entonces, manda lo pendiente y repite lo que falló', () => {
  const repetir = jest.spyOn(cliente, 'refetchQueries');
  for (mockServidor of ['despertando', 'sin-respuesta']) mockOyentes.servidor();
  expect(mockRevocar).not.toHaveBeenCalled();
  mockServidor = 'listo';
  mockOyentes.servidor();
  expect(mockRevocar).toHaveBeenCalledTimes(1);
  expect(repetir).toHaveBeenCalledTimes(1);
});
