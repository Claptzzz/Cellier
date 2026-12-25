import { requireNativeModule } from 'expo';

const nativo = requireNativeModule<{ setDark(oscuros: boolean): Promise<void> }>(
  'NavigationBarIcons',
);

/** Iconos oscuros sobre fondo claro, o al revés. El porqué del módulo, en su fuente Kotlin. */
export function setNavigationBarIconsDark(oscuros: boolean): void {
  nativo.setDark(oscuros).catch(() => {});
}
