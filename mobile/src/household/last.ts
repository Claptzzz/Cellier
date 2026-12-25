import Storage from 'expo-sqlite/kv-store';

import type { components } from '@/api/schema';

type UserProfile = components['schemas']['UserProfile'];

/** Uno por usuario: con otra cuenta en el mismo teléfono no se intenta abrir el de la anterior. */
const clave = (userId: string) => `cellier.ultimoHogar.${userId}`;

export function recordarHogar(userId: string, householdId: string): void {
  try {
    // Síncrono: la entrada lo lee en el mismo instante en que se crea un hogar.
    Storage.setItemSync(clave(userId), householdId);
  } catch {
    // Es solo una sugerencia.
  }
}

function ultimoHogar(userId: string): string | null {
  try {
    return Storage.getItemSync(clave(userId));
  } catch {
    // Es solo una sugerencia: si no se puede leer, se empieza por el primero.
    return null;
  }
}

/** El último que usó si sigue siendo suyo; si no, el primero. `null` si no tiene ninguno. */
export function hogarInicial({ id, households }: UserProfile): string | null {
  const ultimo = ultimoHogar(id);
  return (households.find((hogar) => hogar.id === ultimo) ?? households[0])?.id ?? null;
}
