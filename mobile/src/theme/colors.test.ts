import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type Colores, colores } from './colors';

const leer = (ruta: string) => readFileSync(join(__dirname, '../../..', ruta), 'utf8');
const documento = leer('docs/design-system.md');
const TEMAS = ['claro', 'oscuro'] as const;

const camel = (token: string) =>
  token.replace(/-(\w)/g, (_, letra: string) => letra.toUpperCase()) as keyof Colores;

/** Contraste WCAG 2, redondeado como en el documento. */
function contraste(a: string, b: string): number {
  const luminancia = (hex: string) => {
    const [r = 0, g = 0, azul = 0] = [1, 3, 5].map((i) => {
      const canal = parseInt(hex.slice(i, i + 2), 16) / 255;
      return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * azul;
  };
  const [oscura = 0, clara = 0] = [luminancia(a), luminancia(b)].sort((x, y) => x - y);
  return Math.round(((clara + 0.05) / (oscura + 0.05)) * 100) / 100;
}

const medir = (texto: string, fondo: string) =>
  TEMAS.map((tema) => contraste(colores[tema][camel(texto)], colores[tema][camel(fondo)]));

test('los colores son los de docs/design-system.md', () => {
  const claro: Record<string, string> = {};
  const oscuro: Record<string, string> = {};
  for (const [, token = '', c = '', o = ''] of documento.matchAll(
    /^\| `--([a-z-]+)` \| `(#\w{6})` \| `(#\w{6})` \|/gm,
  )) {
    claro[camel(token)] = c;
    oscuro[camel(token)] = o;
  }
  // Si el documento cambia de formato, que falle aquí y no pase por no encontrar nada.
  expect(Object.keys(claro)).toHaveLength(17);
  expect(colores).toEqual({ claro, oscuro });
});

test('la web tiene los mismos colores', () => {
  const estilos = leer('frontend/src/styles.scss');
  const bloque = (selector: string) => {
    const desde = estilos.indexOf(`\n${selector} {`);
    expect(desde).toBeGreaterThan(-1);
    const cuerpo = estilos.slice(desde, estilos.indexOf('\n}', desde));
    return Object.fromEntries(
      [...cuerpo.matchAll(/^\s*--([a-z-]+):\s*(#\w{6});/gm)].map(([, t = '', v]) => [camel(t), v]),
    );
  };
  expect({ claro: bloque(':root'), oscuro: bloque('.dark') }).toEqual(colores);
});

test('los contrastes que anota el documento son los reales', () => {
  const anotados: { texto: string; fondo: string; ratios: number[] }[] = [];
  const anotar = (texto: string, fondo: string, claro?: string, oscuro?: string) =>
    anotados.push({ texto, fondo, ratios: [Number(claro), Number(oscuro)] });

  for (const [, texto = '', c, o, fondo = 'surface'] of documento.matchAll(
    /^\| `--([a-z-]+)` \| `#\w{6}` \| `#\w{6}` \| ([\d.]+) \/ ([\d.]+)(?: sobre `--([a-z-]+)`)?/gm,
  )) {
    anotar(texto, fondo, c, o);
  }
  expect(anotados).toHaveLength(9);
  for (const [, texto = '', c1, o1, c2, o2, c3, o3] of documento.matchAll(
    /^\| `--([a-z-]+)` \| ([\d.]+) \/ ([\d.]+) \| ([\d.]+) \/ ([\d.]+) \|(?: ([\d.]+) \/ ([\d.]+))? \|/gm,
  )) {
    anotar(texto, 'surface-raised', c1, o1);
    anotar(texto, 'surface-sunken', c2, o2);
    if (c3) anotar(texto, `${texto}-weak`, c3, o3);
  }
  expect(anotados).toHaveLength(9 + 16);

  expect(anotados).toEqual(anotados.map((a) => ({ ...a, ratios: medir(a.texto, a.fondo) })));
});

test('todo texto llega a 4,5:1 sobre cualquier fondo donde puede caer', () => {
  const superficies = ['surface', 'surface-raised', 'surface-sunken'];
  const debiles = ['accent-weak', 'ok-weak', 'warn-weak', 'danger-weak'];
  const pares = [
    ...['text', 'text-muted'].flatMap((t) => [...superficies, ...debiles].map((f) => [t, f])),
    ...['accent', 'ok', 'warn', 'danger'].flatMap((t) =>
      [...superficies, `${t}-weak`].map((f) => [t, f]),
    ),
    ['accent-contrast', 'accent'],
    ['danger-contrast', 'danger'],
  ];
  const fallan = pares.filter(([t = '', f = '']) => Math.min(...medir(t, f)) < 4.5);
  expect(fallan).toEqual([]);
});
