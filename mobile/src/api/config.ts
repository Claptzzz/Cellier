/** Valida la URL de la API. Sin ella la app no puede hacer nada: mejor fallar al arrancar. */
export function leerUrlApi(valor: string | undefined, desarrollo: boolean): string {
  const url = valor?.trim().replace(/\/+$/, '');
  if (!url) {
    throw new Error('Falta EXPO_PUBLIC_API_URL. Mira mobile/.env.development.');
  }
  if (!desarrollo && !url.startsWith('https://')) {
    throw new Error(`EXPO_PUBLIC_API_URL tiene que ser https fuera de desarrollo: ${url}`);
  }
  return url;
}

// Expo sustituye process.env.EXPO_PUBLIC_* al compilar, y solo si se escribe entero así.
export const API_URL = leerUrlApi(process.env.EXPO_PUBLIC_API_URL, __DEV__);
