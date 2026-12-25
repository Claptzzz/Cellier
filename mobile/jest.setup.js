require('react-native-gesture-handler/jestSetup');
require('react-native-reanimated').setUpTests();

// Lo nativo que no existe en Jest. El almacén guarda de verdad, para poder probar que el tema
// sobrevive a cerrar la app.
jest.mock('expo-sqlite/kv-store', () => {
  const datos = new Map();
  return {
    __esModule: true,
    default: {
      getItemSync: jest.fn((clave) => datos.get(clave) ?? null),
      setItem: jest.fn(async (clave, valor) => void datos.set(clave, valor)),
      clearSync: () => datos.clear(),
    },
  };
});
// En globalThis para que lo guardado sobreviva a que un test "reinicie la app" con isolateModules.
globalThis.almacenSeguro = new Map();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (clave) => globalThis.almacenSeguro.get(clave) ?? null),
  setItemAsync: jest.fn(async (clave, valor) => void globalThis.almacenSeguro.set(clave, valor)),
  deleteItemAsync: jest.fn(async (clave) => void globalThis.almacenSeguro.delete(clave)),
}));
jest.mock('expo-haptics', () => ({
  AndroidHaptics: { Segment_Tick: 'segment-tick' },
  performAndroidHapticsAsync: jest.fn(async () => {}),
}));
jest.mock('./src/theme/navigation-bar', () => ({ setNavigationBarIconsDark: jest.fn() }));
jest.mock('./src/session/google', () => ({
  elegirCuenta: jest.fn(async () => 'token-de-google'),
  olvidarCuenta: jest.fn(async () => {}),
}));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => {}) }));
// Prepara el runtime nativo de los gestos, que en Jest no existe. Se usa su propia variante web.
jest.mock('react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings', () =>
  jest.requireActual(
    'react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings.web',
  ),
);
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
