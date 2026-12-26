import type { components } from '@/api/schema';
import type { LevelState } from '@/components/ui/level-band';

import { vencimiento } from './expiry';
import type { Articulo } from './queries';

type Unidad = components['schemas']['PantryProduct']['unit'];

/** La abreviatura que se ve, y cómo se dice en voz alta en singular y en plural. */
const UNIDADES: Record<Unidad, readonly [string, string, string]> = {
  UNIT: ['un', 'unidad', 'unidades'],
  G: ['g', 'gramo', 'gramos'],
  KG: ['kg', 'kilo', 'kilos'],
  ML: ['ml', 'mililitro', 'mililitros'],
  L: ['L', 'litro', 'litros'],
  PACK: ['pack', 'paquete', 'paquetes'],
};
export const abreviatura = (unidad: Unidad) => UNIDADES[unidad][0];

const LECTURA = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3 });

/** Con separador de miles: solo para lo que se lee, nunca para un campo que se puede escribir. */
export const formatearCantidad = (cantidad: number) => LECTURA.format(cantidad);

/** Por debajo de esta parte del objetivo, queda poco. */
const POCO = 0.25;

type Aviso = { tono: 'warn' | 'danger' | null; texto: string };

export type Fila = {
  estado: LevelState;
  /** Porcentaje del objetivo, o null si no hay con qué comparar. */
  nivel: number | null;
  objetivo: number | null;
  /** Uno solo. Sin tono, es texto corriente y no un badge. */
  aviso: Aviso | null;
};

/** «Se acabó» manda sobre la fecha: «Los badges de una fila de despensa», en design-system.md. */
export function describirFila({ quantity, parLevel, expiresAt }: Articulo, hoy: Date): Fila {
  // Un objetivo de 0 no es un objetivo: no se puede dividir por él ni quedar por debajo.
  const objetivo = parLevel !== null && parLevel > 0 ? parLevel : null;
  const nivel = objetivo === null ? null : (quantity / objetivo) * 100;
  if (quantity <= 0) {
    return { estado: 'empty', nivel, objetivo, aviso: { tono: 'danger', texto: 'Se acabó' } };
  }
  const poco = objetivo !== null && quantity <= objetivo * POCO;
  if (!expiresAt) return { estado: poco ? 'warn' : 'ok', nivel, objetivo, aviso: null };

  const { estado, texto } = vencimiento(expiresAt, hoy);
  if (estado === 'vencido') {
    return { estado: 'danger', nivel, objetivo, aviso: { tono: 'danger', texto } };
  }
  const pronto = estado === 'pronto';
  return {
    estado: pronto || poco ? 'warn' : 'ok',
    nivel,
    objetivo,
    aviso: { tono: pronto ? 'warn' : null, texto },
  };
}

/** La fila entera en una frase, para el lector de pantalla. */
export function leerFila({ product, quantity }: Articulo, { objetivo, aviso }: Fila): string {
  const [, una, varias] = UNIDADES[product.unit];
  const cantidad = `${formatearCantidad(quantity)} ${quantity === 1 ? una : varias}`;
  const meta = objetivo === null ? 'sin nivel objetivo' : `de ${formatearCantidad(objetivo)}`;
  return [product.name, `${cantidad}, ${meta}`, aviso?.texto, product.category]
    .filter(Boolean)
    .join('. ');
}
