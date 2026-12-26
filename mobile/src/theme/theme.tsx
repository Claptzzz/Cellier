import Storage from 'expo-sqlite/kv-store';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { type Colores, colores } from './colors';
import { setNavigationBarIconsDark } from './navigation-bar';
import { recordarNoche } from './night-mode';
import { type Esquema, sombras } from './tokens';

export const MODOS = ['claro', 'oscuro', 'sistema'] as const;
export type Modo = (typeof MODOS)[number];

const CLAVE = 'cellier.tema';

/** Lectura síncrona a propósito: el primer fotograma ya sale con el tema elegido. */
function leerModo(): Modo {
  try {
    const guardado = Storage.getItemSync(CLAVE);
    return MODOS.find((modo) => modo === guardado) ?? 'sistema';
  } catch {
    // Una preferencia ilegible no puede impedir que la app abra.
    return 'sistema';
  }
}

/** Avisa también a lo nativo (menús, teclado, selección de texto), no solo a los componentes. */
function aplicarANativo(modo: Modo): void {
  recordarNoche(modo === 'sistema' ? null : modo === 'oscuro');
  Appearance.setColorScheme(
    modo === 'sistema' ? 'unspecified' : modo === 'oscuro' ? 'dark' : 'light',
  );
}

type Tema = Readonly<{
  modo: Modo;
  setModo: (modo: Modo) => void;
  esquema: Esquema;
  colores: Colores;
  sombras: (typeof sombras)[Esquema];
}>;

const TemaContext = createContext<Tema | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [modo, setModoEstado] = useState<Modo>(() => {
    const inicial = leerModo();
    aplicarANativo(inicial);
    return inicial;
  });
  const sistema: Esquema = useColorScheme() === 'dark' ? 'oscuro' : 'claro';
  const esquema = modo === 'sistema' ? sistema : modo;
  const fondo = colores[esquema].surface;

  useEffect(() => {
    // El fondo de la ventana, que asoma al abrir el teclado o entre pantallas.
    SystemUI.setBackgroundColorAsync(fondo).catch(() => {});
  }, [fondo]);

  useEffect(() => setNavigationBarIconsDark(esquema === 'claro'), [esquema]);

  const setModo = (nuevo: Modo) => {
    setModoEstado(nuevo);
    aplicarANativo(nuevo);
    try {
      // Síncrono: Android puede cerrar la app en cualquier momento después de tocar.
      Storage.setItemSync(CLAVE, nuevo);
    } catch {
      // Se aplica igual, hasta cerrar la app.
    }
  };

  return (
    <TemaContext value={{ modo, setModo, esquema, colores: colores[esquema], sombras: sombras[esquema] }}>
      {children}
      {/* El estilo nombra el color de los iconos, no el del fondo. */}
      <StatusBar style={esquema === 'oscuro' ? 'light' : 'dark'} />
    </TemaContext>
  );
}

export function useTheme(): Tema {
  const tema = use(TemaContext);
  if (!tema) throw new Error('useTheme necesita un ThemeProvider por encima.');
  return tema;
}
