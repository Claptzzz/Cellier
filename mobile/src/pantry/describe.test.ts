import { describirFila, leerFila } from './describe';
import { vencimiento } from './expiry';
import type { Articulo } from './queries';

// Las 23:30 en Chile: en UTC ya es el día siguiente.
const HOY = new Date(2026, 11, 26, 23, 30);

const articulo = (cambios: Partial<Articulo> = {}): Articulo => ({
  id: 'a',
  product: { id: 'p', name: 'Leche', unit: 'L' },
  quantity: 4,
  parLevel: 4,
  version: 0,
  ...cambios,
});
const fila = (cambios: Partial<Articulo>) => describirFila(articulo(cambios), HOY);

test.each([
  ['2026-12-21', 'vencido', 'Venció hace 5 días'],
  ['2026-12-25', 'vencido', 'Venció ayer'],
  ['2026-12-26', 'pronto', 'Vence hoy'],
  ['2026-12-27', 'pronto', 'Vence mañana'],
  ['2026-12-29', 'pronto', 'Vence en 3 días'],
  ['2026-12-30', 'lejos', 'Vence 30 dic 2026'],
  ['2027-06-13', 'lejos', 'Vence 13 jun 2027'],
])('%s: %s', (fecha, estado, texto) => {
  expect(vencimiento(fecha, HOY)).toEqual({ estado, texto });
});

test('un cambio de hora entre hoy y la fecha no se come un día', () => {
  // Chile atrasa el reloj el primer sábado de abril: ese día dura 25 horas.
  expect(vencimiento('2027-04-05', new Date(2027, 3, 2, 0, 30)).texto).toBe('Vence en 3 días');
});

test('«Se acabó» manda sobre la fecha, y la fecha no sale por ningún lado', () => {
  const agotado = fila({ quantity: 0, expiresAt: '2026-12-01' });
  expect(agotado.estado).toBe('empty');
  expect(agotado.aviso).toEqual({ tono: 'danger', texto: 'Se acabó' });
});

test.each([
  [1, 'warn'],
  [1.001, 'ok'],
])('con %d de 4, la banda está en %s', (quantity, estado) => {
  expect(fila({ quantity }).estado).toBe(estado);
});

test.each([null, 0])('con objetivo %p no hay proporción ni queda poco', (parLevel) => {
  expect(fila({ quantity: 0.1, parLevel })).toEqual({
    estado: 'ok',
    nivel: null,
    objetivo: null,
    aviso: null,
  });
});

test('una fecha lejana es texto, no un badge, y no tapa que queda poco', () => {
  const poca = fila({ quantity: 1, expiresAt: '2027-06-13' });
  expect(poca.aviso?.tono).toBeNull();
  expect(poca.estado).toBe('warn');
});

test.each([
  [{ quantity: 1 }, 'Leche. 1 litro, de 4'],
  [{ quantity: 1500, parLevel: null }, 'Leche. 1.500 litros, sin nivel objetivo'],
  [
    {
      quantity: 1.5,
      expiresAt: '2026-12-27',
      product: { id: 'p', name: 'Leche', unit: 'L', category: 'Lácteos' } as const,
    },
    'Leche. 1,5 litros, de 4. Vence mañana. Lácteos',
  ],
])('se lee en una frase: %#', (cambios, frase) => {
  const uno = articulo(cambios);
  expect(leerFila(uno, describirFila(uno, HOY))).toBe(frase);
});
