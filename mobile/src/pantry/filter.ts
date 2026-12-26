import type { Articulo } from './queries';

export const ORDENES = ['nombre', 'cantidad', 'vencimiento'] as const;
export type Orden = (typeof ORDENES)[number];

/** `categoria` es la clave de `categoriasDe`, no el nombre: null son todas. */
export type Filtros = { texto: string; categoria: string | null };

/**
 * Sin mayúsculas ni marcas: «Lácteos» y «lacteos» son lo mismo, y «Piña» y «pina» también, en los dos
 * sentidos. La ñ es otra letra, pero la despensa es de varias personas y alguien pudo escribir «Pina»:
 * enseñar una fila de más no cuesta nada, y no encontrar lo que hay hace comprarlo dos veces.
 */
export const plegar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Lo que se compara al buscar, calculado una vez por carga y no en cada tecla. */
export type Buscable = { articulo: Articulo; texto: string; categoria: string | null };

export const prepararBusqueda = (articulos: readonly Articulo[]): Buscable[] =>
  articulos.map((articulo) => {
    const { name, category } = articulo.product;
    const categoria = category ? plegar(category) : null;
    return { articulo, texto: `${plegar(name)} ${categoria ?? ''}`, categoria };
  });

/** Cada palabra tiene que estar en el nombre o en la categoría, en cualquier orden. */
export function filtrar(buscables: readonly Buscable[], filtros: Filtros): Articulo[] {
  const palabras = plegar(filtros.texto).split(/\s+/);
  return buscables
    .filter(
      ({ texto, categoria }) =>
        (filtros.categoria === null || categoria === filtros.categoria) &&
        palabras.every((palabra) => texto.includes(palabra)),
    )
    .map(({ articulo }) => articulo);
}

// Aquí la ñ sí es otra letra, después de la n. Uno solo: crearlo es lo caro.
const ALFABETICO = new Intl.Collator('es');

const porNombre = (a: Articulo, b: Articulo) =>
  ALFABETICO.compare(a.product.name, b.product.name) || (a.id < b.id ? -1 : 1);

/** Los mismos tres órdenes que la API y la web. */
const COMPARAR: Record<Orden, (a: Articulo, b: Articulo) => number> = {
  nombre: porNombre,
  cantidad: (a, b) => a.quantity - b.quantity || porNombre(a, b),
  // Sin fecha no es vencer muy tarde: va al final (D6).
  vencimiento: (a, b) => {
    if (a.expiresAt === b.expiresAt) return porNombre(a, b);
    if (!a.expiresAt) return 1;
    if (!b.expiresAt) return -1;
    return a.expiresAt < b.expiresAt ? -1 : 1;
  },
};

export const ordenar = (articulos: readonly Articulo[], orden: Orden) =>
  [...articulos].sort(COMPARAR[orden]);

/** Las que hay en uso. Escritas distinto («Lacteos», «lácteos») cuentan como una. */
export function categoriasDe(articulos: readonly Articulo[]): { clave: string; nombre: string }[] {
  const nombres = new Map<string, string>();
  for (const { product } of articulos) {
    const clave = product.category && plegar(product.category);
    if (clave && product.category && !nombres.has(clave)) nombres.set(clave, product.category);
  }
  return [...nombres]
    .map(([clave, nombre]) => ({ clave, nombre }))
    .sort((a, b) => ALFABETICO.compare(a.nombre, b.nombre));
}
