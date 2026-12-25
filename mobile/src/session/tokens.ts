import * as SecureStore from 'expo-secure-store';

export type Par = {
  accessToken: string;
  refreshToken: string;
  /** Cuándo caduca el access token, en ms y con el reloj del teléfono. */
  caduca: number;
};

const CLAVE = 'cellier.sesion';

/**
 * Algunas versiones de iOS rechazan valores de más de 2048 bytes; en Android no hay límite. Este
 * tope avisa con margen, y lo comprueban los tests: aquí y en `TokenServiceTest`, del backend.
 */
export const ENTRADA_MAXIMA_BYTES = 1536;

/** El par va en una sola entrada: con dos, un cierre entre ambas dejaría tokens que no casan. */
export function serializar({ accessToken, refreshToken, caduca }: Par): string {
  return JSON.stringify({ accessToken, refreshToken, caduca });
}

function esPar(valor: unknown): valor is Par {
  if (typeof valor !== 'object' || valor === null) return false;
  const { accessToken, refreshToken, caduca } = valor as Partial<Record<keyof Par, unknown>>;
  return (
    typeof accessToken === 'string' &&
    typeof refreshToken === 'string' &&
    typeof caduca === 'number'
  );
}

/** Lo que no se puede descifrar o entender cuenta como no tener sesión: no hay cómo recuperarlo. */
export async function leerPar(): Promise<Par | null> {
  try {
    const valor: unknown = JSON.parse((await SecureStore.getItemAsync(CLAVE)) ?? 'null');
    return esPar(valor) ? valor : null;
  } catch {
    return null;
  }
}

export function guardarPar(par: Par): Promise<void> {
  return SecureStore.setItemAsync(CLAVE, serializar(par));
}

/** Guarda en el mismo almacén cifrado los refresh token que falta revocar. */
const CLAVE_PENDIENTES = 'cellier.revocaciones';

export async function leerPendientes(): Promise<string[]> {
  try {
    const valor: unknown = JSON.parse((await SecureStore.getItemAsync(CLAVE_PENDIENTES)) ?? '[]');
    return Array.isArray(valor) ? valor.filter((token) => typeof token === 'string') : [];
  } catch {
    return [];
  }
}

export function guardarPendientes(tokens: readonly string[]): Promise<void> {
  return tokens.length === 0
    ? SecureStore.deleteItemAsync(CLAVE_PENDIENTES)
    : SecureStore.setItemAsync(CLAVE_PENDIENTES, JSON.stringify(tokens));
}

export function borrarPar(): Promise<void> {
  return SecureStore.deleteItemAsync(CLAVE);
}
