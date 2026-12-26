import { readFileSync } from 'node:fs';

import { fireEvent, render, screen } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { Appearance, Text } from 'react-native';

import { colores } from './colors';
import { setNavigationBarIconsDark } from './navigation-bar';
import { recordarNoche } from './night-mode';
import { type Modo, MODOS, ThemeProvider, useTheme } from './theme';

function Muestra() {
  const { modo, setModo, colores: tema } = useTheme();
  return (
    <>
      <Text>{`${modo} ${tema.surface}`}</Text>
      {MODOS.map((opcion) => (
        <Text key={opcion} testID={opcion} onPress={() => setModo(opcion)} />
      ))}
    </>
  );
}
const elegir = (modo: Modo) => fireEvent.press(screen.getByTestId(modo));
const abrir = () =>
  render(
    <ThemeProvider>
      <Muestra />
    </ThemeProvider>,
  );
const iconosOscuros = () => jest.mocked(setNavigationBarIconsDark).mock.lastCall?.[0];

beforeEach(() => {
  (Storage as unknown as { clearSync: () => void }).clearSync();
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('el tema elegido sobrevive a cerrar la app, desde el primer fotograma', async () => {
  const primera = await abrir();
  expect(screen.getByText(`sistema ${colores.claro.surface}`)).toBeTruthy();
  await elegir('oscuro');
  await primera.unmount();

  await abrir();
  expect(screen.getByText(`oscuro ${colores.oscuro.surface}`)).toBeTruthy();
  expect(Appearance.setColorScheme).toHaveBeenLastCalledWith('dark');
});

test('la barra de navegación sigue al tema con la app abierta', async () => {
  await abrir();
  expect(iconosOscuros()).toBe(true);
  await elegir('oscuro');
  expect(iconosOscuros()).toBe(false);
});

test('Android recuerda el tema para la ventana de arranque, y "sistema" lo suelta', async () => {
  await abrir();
  expect(recordarNoche).toHaveBeenLastCalledWith(null);
  await elegir('claro');
  expect(recordarNoche).toHaveBeenLastCalledWith(false);
  await elegir('oscuro');
  expect(recordarNoche).toHaveBeenLastCalledWith(true);
  await elegir('sistema');
  expect(recordarNoche).toHaveBeenLastCalledWith(null);
});

test('lo elegido queda guardado al instante, aunque Android cierre la app enseguida', async () => {
  await abrir();
  void elegir('oscuro');
  expect(Storage.getItemSync('cellier.tema')).toBe('oscuro');
});

test('si no se puede guardar, el tema se aplica igual', async () => {
  jest.spyOn(Storage, 'setItemSync').mockImplementationOnce(() => {
    throw new Error('disco lleno');
  });
  await abrir();
  await elegir('oscuro');
  expect(screen.getByText(`oscuro ${colores.oscuro.surface}`)).toBeTruthy();
});

test('volver a "sistema" suelta el tema forzado', async () => {
  await abrir();
  await elegir('oscuro');
  await elegir('sistema');
  expect(Appearance.setColorScheme).toHaveBeenLastCalledWith('unspecified');
});

test('una preferencia corrupta no impide abrir', async () => {
  await Storage.setItem('cellier.tema', 'fucsia');
  await abrir();
  expect(screen.getByText(/^sistema/)).toBeTruthy();
});

test('la pantalla de arranque usa el fondo de cada tema', () => {
  const xml = readFileSync('modules/night-mode/android/src/main/res/values-v31/splash.xml', 'utf8');
  const fondos = [...xml.matchAll(/(?:windowSplashScreenBackground|windowBackground)">(#\w+)</g)];
  const { claro, oscuro } = colores;
  expect(fondos.map(([, color]) => color)).toEqual([
    claro.surface,
    claro.surface,
    oscuro.surface,
    oscuro.surface,
  ]);
});
