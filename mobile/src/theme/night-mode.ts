import { requireNativeModule } from 'expo';

const nativo = requireNativeModule<{ setNight(noche: boolean | null): Promise<void> }>('NightMode');

/** `null` sigue al teléfono. El porqué del módulo, en su fuente Kotlin. */
export function recordarNoche(noche: boolean | null): void {
  nativo.setNight(noche).catch(() => {});
}
