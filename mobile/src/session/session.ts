import { useSyncExternalStore } from 'react';

import { ApiError, unwrap } from '@/api/error';
import { apiPublica } from '@/api/public';
import type { components } from '@/api/schema';
import { despertarServidor } from '@/server/wake';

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

let par: Par | null = null;
let estado: EstadoSesion = 'cargando';
let lectura: Promise<void> | null = null;
let renovacion: Promise<string> | null = null;
const oyentes = new Set<() => void>();

function cambiar(nuevoPar: Par | null) {
  par = nuevoPar;
  estado = nuevoPar ? 'abierta' : 'cerrada';
  oyentes.forEach((avisar) => avisar());
}

const esperar = (ms: number) => new Promise((seguir) => setTimeout(seguir, ms));

/** Lee la sesión guardada, una sola vez. */
export function restaurarSesion(): Promise<void> {
  lectura ??= leerPar().then((guardado) => {
    // Pudo abrirse una sesión mientras se leía.
    if (estado === 'cargando') cambiar(guardado);
  });
  return lectura;
}

/** Guarda el par antes de usarlo: si la app muere entre medias, lo guardado sigue sirviendo. */
export async function abrirSesion(respuesta: AuthResponse): Promise<void> {
  const nuevo: Par = {
    accessToken: respuesta.accessToken,
    refreshToken: respuesta.refreshToken,
    caduca: Date.now() + respuesta.expiresIn * 1000,
  };
  await guardarPar(nuevo);
  cambiar(nuevo);
}

async function pedirPar(refreshToken: string): Promise<AuthResponse> {
  const aborto = new AbortController();
  const tope = setTimeout(() => aborto.abort(), TOPE_INTENTO_MS);
  try {
    return await unwrap(
      apiPublica.POST('/api/v1/auth/refresh', { body: { refreshToken }, signal: aborto.signal }),
    );
  } finally {
    clearTimeout(tope);
  }
}

/** Un 4xx es una respuesta firme. Sin respuesta, con un 5xx o si no se pudo guardar, no se sabe. */
const esDudoso = (error: unknown) => !(error instanceof ApiError) || error.status >= 500;

async function canjear(anterior: Par): Promise<string> {
  // Un canje enviado con el servidor dormido queda medio minuto en el aire, y si la app muere
  // entonces se pierden todas las sesiones (docs/reglas-sesion.md).
  await despertarServidor();
  for (let intento = 1; ; intento++) {
    try {
      const respuesta = await pedirPar(anterior.refreshToken);
      await abrirSesion(respuesta);
      return respuesta.accessToken;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        cambiar(null);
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
function renovar(caducado: string): Promise<string> {
  if (renovacion) return renovacion;
  if (!par) return Promise.reject(new SinSesionError());
  // Otra petición ya lo renovó mientras esta viajaba con el viejo.
  if (par.accessToken !== caducado) return Promise.resolve(par.accessToken);
  renovacion = canjear(par).finally(() => {
    renovacion = null;
  });
  return renovacion;
}

async function tokenDeAcceso(): Promise<string> {
  await restaurarSesion();
  if (!par) throw new SinSesionError();
  return par.caduca - Date.now() > MARGEN_MS ? par.accessToken : renovar(par.accessToken);
}

function enviar(peticion: Request, token: string): Promise<Response> {
  peticion.headers.set('Authorization', `Bearer ${token}`);
  return fetch(peticion);
}

/** `fetch` con la sesión puesta. Ante un 401 renueva y repite la petición una vez. */
export async function fetchConSesion(peticion: Request): Promise<Response> {
  const token = await tokenDeAcceso();
  const repetible = peticion.clone();
  const respuesta = await enviar(peticion, token);
  return respuesta.status === 401 ? enviar(repetible, await renovar(token)) : respuesta;
}

export function suscribirSesion(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
}

export function leerSesion(): EstadoSesion {
  return estado;
}

export function useSesion(): EstadoSesion {
  return useSyncExternalStore(suscribirSesion, leerSesion);
}
