import { useSyncExternalStore } from 'react';

import { ApiError, unwrap } from '@/api/error';
import { apiPublica } from '@/api/public';
import type { components } from '@/api/schema';
import { conTope } from '@/api/timeout';
import { despertarServidor } from '@/server/wake';

import { olvidarCuenta } from './google';
import { apuntarRevocacion, enviarRevocaciones, leerRevocaciones } from './revocations';
import { borrarPar, guardarPar, leerPar, type Par } from './tokens';

type AuthResponse = components['schemas']['AuthResponse'];

/** `cargando` es "todavía no lo sé": no se puede tratar como no tener sesión. */
export type EstadoSesion = 'cargando' | 'abierta' | 'cerrada';

/** No hay sesión con la que hacer la petición: reintentarla no sirve. */
export class SinSesionError extends Error {
  constructor() {
    super('No hay una sesión abierta.');
    this.name = 'SinSesionError';
  }
}

/** Se renueva un poco antes de caducar, para que no caduque de camino. */
const MARGEN_MS = 30_000;
/**
 * Si no llega la respuesta, el canje pudo hacerse igual. Se repite con el mismo token, y todos
 * los intentos tienen que caber en los 60 s de gracia del servidor: 3 × 10 s + 2 × 1 s.
 */
const INTENTOS = 3;
const TOPE_INTENTO_MS = 10_000;
const ENTRE_INTENTOS_MS = 1_000;
const TOPE_LOGIN_MS = 30_000;

/**
 * Una sesión, desde que se abre hasta que se cierra; renovarla le cambia el par, no la sesión.
 * `cierre` corta lo que esté haciendo, y nunca se vuelve a usar: la siguiente es otro objeto.
 */
export type Sesion = { par: Par; readonly cierre: AbortController };

let actual: Sesion | null = null;
let estado: EstadoSesion = 'cargando';
let lectura: Promise<void> | null = null;
let renovacion: Promise<string> | null = null;
const oyentes = new Set<() => void>();

/** Abre una sesión con ese par, o ninguna. Lo que estuviera haciendo la anterior se corta. */
function cambiar(par: Par | null) {
  actual?.cierre.abort();
  actual = par && { par, cierre: new AbortController() };
  estado = actual ? 'abierta' : 'cerrada';
  oyentes.forEach((avisar) => avisar());
}

const esperar = (ms: number) => new Promise((seguir) => setTimeout(seguir, ms));

/** Lee la sesión guardada, una sola vez. */
export function restaurarSesion(): Promise<void> {
  lectura ??= Promise.all([leerPar(), leerRevocaciones()]).then(([guardado, pendientes]) => {
    // Pudo abrirse una sesión mientras se leía.
    if (estado !== 'cargando') return;
    // La app murió mientras cerraba sesión: usar ese token contaría como reuso.
    const cerrada = guardado !== null && pendientes.includes(guardado.refreshToken);
    cambiar(cerrada ? null : guardado);
  });
  return lectura;
}

/** Guarda el par antes de usarlo: si la app muere entre medias, lo guardado sigue sirviendo. */
async function guardar(respuesta: AuthResponse): Promise<Par> {
  const nuevo: Par = {
    accessToken: respuesta.accessToken,
    refreshToken: respuesta.refreshToken,
    caduca: Date.now() + respuesta.expiresIn * 1000,
  };
  await guardarPar(nuevo);
  return nuevo;
}

export async function abrirSesion(respuesta: AuthResponse): Promise<void> {
  cambiar(await guardar(respuesta));
}

const pedirPar = (refreshToken: string) =>
  conTope(TOPE_INTENTO_MS, (signal) =>
    unwrap(apiPublica.POST('/api/v1/auth/refresh', { body: { refreshToken }, signal })),
  );

/** Un canje a medias de la sesión anterior no puede pisar ni borrar lo que se guarde ahora. */
const finDelCanje = () => renovacion?.catch(() => {});

/** Cambia el ID token de Google por una sesión de Cellier. */
export async function iniciarSesion(idToken: string): Promise<void> {
  await finDelCanje();
  await despertarServidor();
  const respuesta = await conTope(TOPE_LOGIN_MS, (signal) =>
    unwrap(apiPublica.POST('/api/v1/auth/google', { body: { idToken }, signal })),
  );
  await abrirSesion(respuesta);
}

/** Cierra la sesión en el teléfono ya; en el servidor, en cuanto se pueda hablar con él. */
export async function cerrarSesion(): Promise<void> {
  const sesion = actual;
  if (!sesion) return;
  let apuntado: Par;
  do {
    apuntado = sesion.par;
    // Se apunta antes de borrar nada: si la app muere aquí, al abrirla se sigue sabiendo.
    await apuntarRevocacion(apuntado.refreshToken).catch(() => {});
    if (actual !== sesion) return;
    // Si se renovó mientras tanto, hay que revocar también el nuevo.
  } while (sesion.par !== apuntado);
  cambiar(null);
  await borrarPar().catch(() => {});
  await olvidarCuenta().catch(() => {});
  void revocarPendientes();
}

/** Manda las revocaciones que quedaron sin enviar. No falla: lo que no salga, sigue apuntado. */
export async function revocarPendientes(): Promise<void> {
  // Revocar un token mientras se canjea haría que el canje contara como reuso.
  await finDelCanje();
  await enviarRevocaciones();
}

/** Un 4xx es una respuesta firme. Sin respuesta, con un 5xx o si no se pudo guardar, no se sabe. */
const esDudoso = (error: unknown) => !(error instanceof ApiError) || error.status >= 500;

async function canjear(sesion: Sesion): Promise<string> {
  // Un canje enviado con el servidor dormido queda medio minuto en el aire, y si la app muere
  // entonces se pierden todas las sesiones (docs/reglas-sesion.md).
  await despertarServidor();
  for (let intento = 1; ; intento++) {
    try {
      if (actual !== sesion) throw new SinSesionError();
      const nuevo = await guardar(await pedirPar(sesion.par.refreshToken));
      if (actual !== sesion) {
        // Se cerró la sesión durante el canje: este par tampoco puede quedar vivo.
        await apuntarRevocacion(nuevo.refreshToken);
        await borrarPar();
        throw new SinSesionError();
      }
      sesion.par = nuevo;
      return nuevo.accessToken;
    } catch (error) {
      if (error instanceof SinSesionError) throw error;
      if (error instanceof ApiError && error.status === 401) {
        if (actual === sesion) cambiar(null);
        // Si no se puede borrar, el servidor volverá a rechazarlo la próxima vez.
        await borrarPar().catch(() => {});
        throw new SinSesionError();
      }
      if (!esDudoso(error) || intento === INTENTOS) throw error;
      await esperar(ENTRE_INTENTOS_MS);
    }
  }
}

/** Un solo canje a la vez: presentar el mismo refresh token dos veces puede cerrar la sesión. */
async function renovar(sesion: Sesion, caducado: string): Promise<string> {
  if (actual !== sesion) throw new SinSesionError();
  if (renovacion) return renovacion;
  // Otra petición ya lo renovó mientras esta viajaba con el viejo.
  if (sesion.par.accessToken !== caducado) return sesion.par.accessToken;
  renovacion = canjear(sesion).finally(() => {
    renovacion = null;
  });
  return renovacion;
}

const tokenDeAcceso = async (sesion: Sesion) =>
  sesion.par.caduca - Date.now() > MARGEN_MS
    ? sesion.par.accessToken
    : renovar(sesion, sesion.par.accessToken);

/**
 * `fetch` atado a una sesión: usa su token y el de sus renovaciones, nunca el de otra. Ante un 401
 * renueva y repite la petición una vez. Cuando la sesión se cierra, lo que esté en camino se
 * cancela y lo que se pida después no sale: las dos cosas fallan con `SinSesionError`.
 */
export const fetchDe =
  (sesion: Sesion | null) =>
  async (peticion: Request): Promise<Response> => {
    const cierre = sesion?.cierre.signal;
    if (!cierre || cierre.aborted) throw new SinSesionError();
    // `fetch` admite una sola señal: esta corta por el cierre o por la que ya traía la petición.
    const aborto = new AbortController();
    if (peticion.signal.aborted) aborto.abort();
    peticion.signal.addEventListener('abort', () => aborto.abort());

    const enviar = (copia: Request, token: string) => {
      if (cierre.aborted) throw new SinSesionError();
      copia.headers.set('Authorization', `Bearer ${token}`);
      return fetch(copia, { signal: aborto.signal });
    };
    const completar = async () => {
      const token = await tokenDeAcceso(sesion);
      const repetible = peticion.clone();
      const respuesta = await enviar(peticion, token);
      return respuesta.status === 401
        ? enviar(repetible, await renovar(sesion, token))
        : respuesta;
    };

    let cortar = () => {};
    const cortada = new Promise<never>((_, fallar) => {
      cortar = () => {
        aborto.abort();
        fallar(new SinSesionError());
      };
    });
    cierre.addEventListener('abort', cortar);
    try {
      return await Promise.race([completar(), cortada]);
    } finally {
      cierre.removeEventListener('abort', cortar);
    }
  };

export function suscribirSesion(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
}

export function leerSesion(): EstadoSesion {
  return estado;
}

export function leerSesionActual(): Sesion | null {
  return actual;
}

export function useSesion(): EstadoSesion {
  return useSyncExternalStore(suscribirSesion, leerSesion);
}
