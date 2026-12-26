import { createContext, use } from 'react';

/** Lo pone HouseholdGate, con el hogar de la ruta. */
export const HogarAbierto = createContext<string | null>(null);

/**
 * El id del hogar abierto. No sirve `useLocalSearchParams`: Expo Router no le pasa los parámetros
 * de la ruta a una pestaña que no estaba en ella al abrir.
 */
export function useHogarAbierto(): string {
  const id = use(HogarAbierto);
  if (!id) throw new Error('useHogarAbierto necesita un HouseholdGate por encima.');
  return id;
}
