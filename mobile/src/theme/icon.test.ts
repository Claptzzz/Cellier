import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import app from '../../app.json';
import { colores } from './colors';

const { claro, oscuro } = colores;
const leer = (ruta: string) => readFileSync(ruta, 'utf8');
const rellenos = (svg: string) => [...svg.matchAll(/fill="(#\w+)"/g)].map(([, color]) => color);
const trazo = (svg: string) => svg.match(/ d="(M[^"]+)"/)?.[1];

test('el icono usa los tokens: frasco, canal y relleno, sin colores de estado', () => {
  const capas = [claro.surfaceRaised, claro.border, claro.accent];
  expect(rellenos(leer('assets/icon/foreground.svg'))).toEqual(capas);
  expect(rellenos(leer('assets/icon/icon.svg'))).toEqual([claro.accent, ...capas]);
  expect(app.expo.android.adaptiveIcon.backgroundColor).toBe(claro.accent);
});

test.each([
  ['claro', claro.accent],
  ['oscuro', oscuro.accent],
])('el arranque %s es el dibujo monocromático en accent', (tema, accent) => {
  const xml = leer(`modules/night-mode/android/src/main/res/drawable/cellier_splash_${tema}.xml`);
  const dibujo = trazo(leer('assets/icon/monochrome.svg'));
  expect(dibujo).toBeDefined();
  expect(xml).toContain(`android:pathData="${dibujo}"`);
  expect(xml).toContain(`android:fillColor="${accent}"`);
});

test('entre el arranque y la app, la ventana tiene nuestro fondo', () => {
  const res = 'modules/night-mode/android/src/main/res';
  const fondo = (carpeta: string) =>
    leer(`${res}/${carpeta}/splash.xml`).match(/name="cellier_fondo">(#\w+)</)?.[1];
  expect(fondo('values')).toBe(claro.surface);
  expect(fondo('values-night')).toBe(oscuro.surface);
});

// Lo que Expo escribe de verdad, no lo que devuelve el plugin: expo-system-ui borra el fondo de la
// ventana si se ejecuta después, y eso depende del orden de los plugins en app.json.
test('el proyecto nativo usa nuestro arranque y nuestro fondo', () => {
  const salida = execFileSync(
    'node_modules/.bin/expo',
    ['config', '--type', 'introspect', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const { manifest, styles } = JSON.parse(salida)._internal.modResults.android;
  expect(JSON.stringify(manifest)).toContain('"android:theme":"@style/CellierSplash"');
  const tema = styles.resources.style.find((e: { $: { name: string } }) => e.$.name === 'AppTheme');
  expect(tema.item).toContainEqual({
    $: { name: 'android:windowBackground' },
    _: '@color/cellier_fondo',
  });
}, 30_000);
