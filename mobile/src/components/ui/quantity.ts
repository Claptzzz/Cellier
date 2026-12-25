/** Tres decimales, los de la base: sin esto 0,1 + 0,2 llegaría como 0,30000000000000004. */
export function redondear(valor: number): number {
  return Math.round(valor * 1000) / 1000;
}

export function acotar(valor: number, min: number, max: number): number {
  return redondear(Math.min(max, Math.max(min, valor)));
}

const EDITABLE = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3, useGrouping: false });

/**
 * Para un campo que se puede escribir: SIN separador de miles. Lo que se pinta vuelve a entrar
 * al confirmar, y ahí "1.500" se leería como 1,5. La agrupación es solo para lo que se lee.
 */
export function formatearEditable(valor: number): string {
  return EDITABLE.format(valor);
}

/**
 * Lee lo que alguien escribió, con coma o con punto decimal. Devuelve null si no es un número
 * completo: con parseFloat, "1.500,5" pasaría por 1,5 sin avisar.
 */
export function leerCantidad(texto: string): number | null {
  const limpio = texto.trim();
  return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(limpio) ? Number(limpio.replace(',', '.')) : null;
}
