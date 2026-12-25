import { focusManager } from '@tanstack/react-query';
import { AppState } from 'react-native';

/**
 * Conecta "la app vuelve a primer plano" con la revalidación de TanStack Query, que por su
 * cuenta solo sabe escuchar al navegador. Devuelve la función que lo desconecta.
 */
export function conectarFoco(): () => void {
  const suscripcion = AppState.addEventListener('change', (estado) => {
    focusManager.setFocused(estado === 'active');
  });
  return () => suscripcion.remove();
}
