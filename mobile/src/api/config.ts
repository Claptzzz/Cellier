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

/** Sin él, el inicio de sesión fallaría recién al elegir la cuenta. */
export function leerClienteGoogle(valor: string | undefined): string {
  const id = valor?.trim();
  if (!id?.endsWith('.apps.googleusercontent.com')) {
    throw new Error('Falta EXPO_PUBLIC_GOOGLE_CLIENT_ID. Mira mobile/.env.development.');
  }
  return id;
}

// Expo sustituye process.env.EXPO_PUBLIC_* al compilar, y solo si se escribe entero así.
export const API_URL = leerUrlApi(process.env.EXPO_PUBLIC_API_URL, __DEV__);
export const GOOGLE_CLIENT_ID = leerClienteGoogle(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID);
