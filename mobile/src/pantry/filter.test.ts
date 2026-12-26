import { categoriasDe, filtrar, type Orden, ordenar, plegar, prepararBusqueda } from './filter';
import type { Articulo } from './queries';

const articulo = (name: string, cambios: Partial<Articulo> = {}, category?: string): Articulo => ({
  id: name,
  product: { id: name, name, unit: 'UNIT', category },
  quantity: 3,
  parLevel: null,
  version: 0,
  ...cambios,
});
const nombres = (lista: Articulo[]) => lista.map(({ product }) => product.name);
const DESPENSA = [
  articulo('Piña en conserva'),
  articulo('Pina colada'),
  articulo('Salsa de tomate', {}, 'Conservas'),
  articulo('Yogur', {}, 'Lácteos'),
  articulo('Leche', {}, 'lacteos'),
];
const buscar = (texto: string, categoria: string | null = null) =>
  nombres(filtrar(prepararBusqueda(DESPENSA), { texto, categoria }));

test.each<[string, string[]]>([
  ['lacteos', ['Yogur', 'Leche']],
  ['LÁCTEOS', ['Yogur', 'Leche']],
  ['pina', ['Piña en conserva', 'Pina colada']],
  ['piña', ['Piña en conserva', 'Pina colada']],
  // La misma ñ escrita como n + tilde suelta, que es como la mandan algunos teclados.
  ['pin\u0303a', ['Piña en conserva', 'Pina colada']],
  ['  tomate   salsa ', ['Salsa de tomate']],
  ['conserva', ['Piña en conserva', 'Salsa de tomate']],
  ['tomate leche', []],
  ['   ', nombres(DESPENSA)],
])('buscar «%s»', (texto, esperado) => {
  expect(buscar(texto)).toEqual(esperado);
});

test('la categoría se suma a la búsqueda', () => {
  expect(buscar('', 'lacteos')).toEqual(['Yogur', 'Leche']);
  expect(buscar('leche', 'lacteos')).toEqual(['Leche']);
  expect(buscar('leche', 'conservas')).toEqual([]);
});

test('las categorías escritas distinto son una sola, en orden alfabético', () => {
  expect(categoriasDe(DESPENSA)).toEqual([
    { clave: 'conservas', nombre: 'Conservas' },
    { clave: 'lacteos', nombre: 'Lácteos' },
  ]);
});

test.each<[Orden, string[]]>([
  // La ñ va después de la n; una tilde no separa.
  ['nombre', ['Ají', 'Nueces', 'Ñoquis', 'Oca', 'Óleo']],
  ['cantidad', ['Óleo', 'Ñoquis', 'Ají', 'Nueces', 'Oca']],
  ['vencimiento', ['Oca', 'Nueces', 'Ají', 'Ñoquis', 'Óleo']],
])('ordenar por %s', (orden, esperado) => {
  const lista = [
    articulo('Óleo', { quantity: 1 }),
    articulo('Ñoquis', { quantity: 2 }),
    articulo('Oca', { quantity: 9, expiresAt: '2026-01-01' }),
    articulo('Nueces', { quantity: 5, expiresAt: '2026-02-01' }),
    articulo('Ají', { quantity: 5, expiresAt: '2026-02-02' }),
  ];
  expect(nombres(ordenar(lista, orden))).toEqual(esperado);
  // No toca la lista de la caché.
  expect(lista[0]?.product.name).toBe('Óleo');
});

test('plegar no se come lo que no es una marca', () => {
  expect(plegar(' Té 100% Ñuñoa ')).toBe('te 100% nunoa');
});
