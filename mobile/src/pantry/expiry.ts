/** Desde cuántos días antes se avisa. Los mismos de la web: lo que cabe entre dos compras. */
const PRONTO_DIAS = 3;

export type Vencimiento = { estado: 'vencido' | 'pronto' | 'lejos'; texto: string };

const FECHA = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Qué se dice de una fecha `AAAA-MM-DD`. Cuenta días de calendario, y los resta en UTC: entre dos
 * fechas locales con un cambio de hora en medio no hay un número entero de días.
 */
export function vencimiento(fecha: string, hoy: Date): Vencimiento {
  const vence = Date.parse(fecha); // Solo la fecha: se lee como medianoche UTC.
  const dias = Math.round(
    (vence - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86_400_000,
  );
  if (dias < 0) {
    return { estado: 'vencido', texto: dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días` };
  }
  if (dias > PRONTO_DIAS) {
    return { estado: 'lejos', texto: `Vence ${FECHA.format(vence).replace(/ de /g, ' ')}` };
  }
  const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`;
  return { estado: 'pronto', texto: `Vence ${cuando}` };
}
