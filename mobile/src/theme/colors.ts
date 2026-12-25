/** Los 13 tokens y los 4 fondos de estado de docs/design-system.md, que es la fuente. */
const claro = {
  surface: '#F3F5F6',
  surfaceRaised: '#FBFCFC',
  surfaceSunken: '#E4E9EC',
  text: '#16202A',
  textMuted: '#5A6B78',
  border: '#CFD8DE',
  borderStrong: '#7E888F',
  accent: '#0A5FBF',
  accentContrast: '#FFFFFF',
  ok: '#2B7449',
  warn: '#8A5A00',
  danger: '#B3372C',
  dangerContrast: '#FFFFFF',
  accentWeak: '#E3EDF9',
  okWeak: '#E1EFE7',
  warnWeak: '#F6EBD8',
  dangerWeak: '#F8E4E1',
};

export type Colores = Readonly<Record<keyof typeof claro, string>>;

const oscuro: Colores = {
  surface: '#10161B',
  surfaceRaised: '#182128',
  surfaceSunken: '#0A0F13',
  text: '#E4EBF0',
  textMuted: '#94A6B3',
  border: '#26333C',
  borderStrong: '#617079',
  accent: '#6BB0F5',
  accentContrast: '#06121F',
  ok: '#5FBE84',
  warn: '#E0A33A',
  danger: '#F0796B',
  dangerContrast: '#06121F',
  accentWeak: '#15293C',
  okWeak: '#142C1F',
  warnWeak: '#2E2410',
  dangerWeak: '#331917',
};

export const colores: Readonly<Record<'claro' | 'oscuro', Colores>> = { claro, oscuro };
