import { ApiError, unwrap } from '@/api/error';
import { apiPublica } from '@/api/public';
import { conTope } from '@/api/timeout';
import { despertarServidor } from '@/server/wake';

import { guardarPendientes, leerPendientes } from './tokens';

/** De sobra: cada una es un cierre de sesión que no llegó al servidor. */
const MAXIMO = 20;
const TOPE_MS = 10_000;

// Leer, cambiar y guardar la lista no es atómico: las operaciones van de una en una.
let cola: Promise<unknown> = Promise.resolve();
function enCola<T>(tarea: () => Promise<T>): Promise<T> {
  const resultado = cola.then(tarea);
  cola = resultado.catch(() => {});
  return resultado;
}

let envio: Promise<void> | null = null;

export const leerRevocaciones = (): Promise<string[]> => enCola(leerPendientes);

export function apuntarRevocacion(token: string): Promise<void> {
  return enCola(async () => {
    const otras = (await leerPendientes()).filter((otra) => otra !== token);
    await guardarPendientes([...otras, token].slice(-MAXIMO));
  });
}

const quitar = (token: string) =>
  enCola(async () => guardarPendientes((await leerPendientes()).filter((otra) => otra !== token)));

async function enviarTodas(): Promise<void> {
  for (;;) {
    const [token] = await leerRevocaciones();
    if (token === undefined) return;
    await despertarServidor();
    try {
      await conTope(TOPE_MS, (signal) =>
        unwrap(apiPublica.POST('/api/v1/auth/logout', { body: { refreshToken: token }, signal })),
      );
    } catch (error) {
      // Un 4xx no va a cambiar por repetirlo. Lo demás se queda para la próxima vez.
      if (!(error instanceof ApiError) || error.status >= 500) throw error;
    }
    await quitar(token);
  }
}

/** Revoca en el servidor lo apuntado. No falla: lo que no salga, sigue apuntado. */
export function enviarRevocaciones(): Promise<void> {
  envio ??= enviarTodas()
    .catch(() => {})
    .finally(() => {
      envio = null;
    });
  return envio;
}
