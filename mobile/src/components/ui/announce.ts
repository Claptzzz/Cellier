import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

/** TalkBack repite lo que se teclea o se pulsa, y ese eco pisaría un mensaje inmediato. */
const TRAS_EL_ECO_MS = 700;

/** Dice un mensaje en voz alta, una vez. Devuelve cómo callarlo si todavía no ha empezado. */
export function anunciar(mensaje: string): () => void {
  const espera = setTimeout(
    () => AccessibilityInfo.announceForAccessibility(mensaje),
    TRAS_EL_ECO_MS,
  );
  return () => clearTimeout(espera);
}

/**
 * Dice un mensaje en voz alta cuando aparece o cambia. Una región viva que se monta ya con su texto
 * no siempre se lee: en el teléfono se callaron el error de un campo y los avisos.
 */
export function useAnunciar(mensaje: string | false | null | undefined): void {
  useEffect(() => {
    if (mensaje) return anunciar(mensaje);
  }, [mensaje]);
}
