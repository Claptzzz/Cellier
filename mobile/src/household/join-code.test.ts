import { errorDeCodigo, esCodigo, limpiarCodigo } from './join-code';

// El alfabeto de JoinCodeGenerator.java, en el backend.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

test('admite todos los signos del generador', () => {
  for (const signo of ALFABETO) {
    expect(esCodigo(`K7M2QP9${signo}`)).toBe(true);
    expect(errorDeCodigo(signo)).toBeUndefined();
  }
});

test.each(['O', 'I', 'L'])('la %s se señala y no se convierte: el 0 y el 1 tampoco existen', (letra) => {
  const tecleado = `k7m2qp9${letra.toLowerCase()}`;
  const escrito = limpiarCodigo(tecleado);
  expect(escrito).toBe(tecleado);
  expect(errorDeCodigo(escrito)).toMatch(/nunca lleva 0, O, 1, I ni L/);
  for (const cifra of ['0', '1']) {
    expect(ALFABETO).not.toContain(cifra);
    expect(esCodigo(`K7M2QP9${cifra}`)).toBe(false);
  }
});

test('no cambia lo tecleado, y saca el código de un mensaje pegado', () => {
  expect(limpiarCodigo('k7m2')).toBe('k7m2');
  expect(esCodigo('k7m2qp9x')).toBe(true);
  expect(limpiarCodigo('Entra a CASA en Cellier con el código K7M2QP9X')).toBe('K7M2QP9X');
});
