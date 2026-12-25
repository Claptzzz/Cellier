import type { TextStyle } from 'react-native';

import type { Colores } from './colors';

/** Escala de docs/design-system.md. No hay valores intermedios. */
export const espacio = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32, 12: 48, 16: 64 } as const;

export const radio = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

/** Área táctil mínima, la guía de Android. Siempre como minHeight, nunca como altura fija. */
export const TACTO = 48;

/** `control` es el tamaño de todo campo editable, aunque el cuerpo sea 15. */
export const tamano = { xs: 12, sm: 13, base: 15, control: 16, md: 17, lg: 20, xl: 24 } as const;

export const familia = {
  display: 'Bricolage Grotesque',
  cuerpo: 'Geist',
  cifras: 'Geist Mono',
} as const;

export type Esquema = 'claro' | 'oscuro';

/**
 * Las dos sombras de la web. `canto` apoya filas y tarjetas; `flota` es solo para hojas,
 * avisos y el botón flotante. En oscuro no hay canto: la elevación es el salto de superficie.
 */
export const sombras: Readonly<Record<Esquema, Readonly<Record<'canto' | 'flota', string>>>> = {
  claro: {
    canto: '0px 1px 0px rgba(22, 32, 42, 0.06)',
    flota: '0px 8px 24px -8px rgba(22, 32, 42, 0.18)',
  },
  oscuro: { canto: 'none', flota: '0px 8px 24px -8px rgba(0, 0, 0, 0.6)' },
};

/** El fondo atenuado detrás de una hoja, igual que en la web. */
export const VELO = 'rgb(6, 12, 18)';
export const VELO_OPACIDAD = 0.55;

export type VarianteTexto = 'titulo' | 'cuerpo' | 'enfasis' | 'nota' | 'etiqueta' | 'cifra';

export const textos: Readonly<Record<VarianteTexto, TextStyle>> = {
  /** Títulos de pantalla y de hoja: la display, y solo de 20 para arriba. */
  titulo: { fontFamily: familia.display, fontWeight: '600', fontSize: tamano.xl, lineHeight: 30 },
  cuerpo: { fontFamily: familia.cuerpo, fontWeight: '400', fontSize: tamano.base, lineHeight: 22 },
  enfasis: { fontFamily: familia.cuerpo, fontWeight: '500', fontSize: tamano.base, lineHeight: 22 },
  nota: { fontFamily: familia.cuerpo, fontWeight: '400', fontSize: tamano.sm, lineHeight: 18 },
  etiqueta: { fontFamily: familia.cuerpo, fontWeight: '500', fontSize: tamano.sm, lineHeight: 18 },
  cifra: {
    fontFamily: familia.cifras,
    fontWeight: '500',
    fontSize: tamano.base,
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
};

export type TonoTexto = Extract<
  keyof Colores,
  'text' | 'textMuted' | 'accent' | 'accentContrast' | 'ok' | 'warn' | 'danger' | 'dangerContrast'
>;
