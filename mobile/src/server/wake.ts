import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { API_URL } from '@/api/config';

/**
 * `comprobando` y `despertando` son "todavía no lo sé", y solo se distinguen por el tiempo que
 * llevan. Ninguno de los dos es un error.
 */
export type EstadoServidor = 'comprobando' | 'despertando' | 'listo' | 'sin-respuesta';

/** Despierto responde en unos 0,3 s: a los 2 s, lo más probable es que estuviera dormido. */
export const AVISO_MS = 2_000;
/** El arranque en frío tarda 24-28 s, más si Azure tiene que descargar la imagen. */
export const LIMITE_MS = 60_000;
const ENTRE_INTENTOS_MS = 2_000;

let estado: EstadoServidor = 'comprobando';
let enCurso: Promise<void> | null = null;
const oyentes = new Set<() => void>();

function cambiar(nuevo: EstadoServidor) {
  if (nuevo === estado) return;
  estado = nuevo;
  oyentes.forEach((avisar) => avisar());
}

const esperar = (ms: number) => new Promise((seguir) => setTimeout(seguir, ms));

async function preguntar(): Promise<void> {
  const aborto = new AbortController();
  const aviso = setTimeout(() => cambiar('despertando'), AVISO_MS);
  const limite = setTimeout(() => aborto.abort(), LIMITE_MS);
  try {
    for (;;) {
      const { ok, status } = await fetch(`${API_URL}/actuator/health`, { signal: aborto.signal });
      if (ok) break;
      // Un 5xx puede ser el proxy de Azure o la base, todavía arrancando. Otro no se arregla solo.
      if (status < 500) throw new Error(`El servidor respondió ${status}.`);
      await esperar(ENTRE_INTENTOS_MS);
      if (aborto.signal.aborted) throw new Error('El servidor no respondió a tiempo.');
    }
    cambiar('listo');
  } catch (error) {
    cambiar('sin-respuesta');
    throw error;
  } finally {
    clearTimeout(aviso);
    clearTimeout(limite);
  }
}

/**
 * Se resuelve cuando el servidor responde, y lo despierta si estaba dormido. Se rechaza si no
 * hay red o si se agota el tiempo. Las llamadas que coinciden comparten la misma espera.
 */
export function despertarServidor(): Promise<void> {
  if (enCurso) return enCurso;
  // Si ya respondió antes, se queda en `listo` mientras no tarde: el aviso no parpadea.
  if (estado !== 'listo') cambiar('comprobando');
  enCurso = preguntar().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/**
 * La API acaba de contestar, así que ya no es verdad que no responda. Sin esto, el aviso se queda
 * puesto hasta «Reintentar» aunque una pantalla que sondea ya esté recibiendo datos.
 */
export function servidorRespondio(status: number): void {
  if (status < 500 && estado === 'sin-respuesta') cambiar('listo');
}

/** El resultado ya está en el estado: quien solo quiere despertarlo no tiene que tratar el fallo. */
export function intentarDespertar(): void {
  despertarServidor().catch(() => {});
}

/**
 * Lo despierta al abrir la app y cada vez que vuelve a primer plano: Azure lo duerme tras unos
 * minutos sin tráfico. Devuelve la función que lo desconecta.
 */
export function mantenerDespierto(): () => void {
  intentarDespertar();
  const suscripcion = AppState.addEventListener('change', (nuevo) => {
    if (nuevo === 'active') intentarDespertar();
  });
  return () => suscripcion.remove();
}

export function suscribirServidor(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
}

export function leerServidor(): EstadoServidor {
  return estado;
}

export function useServidor(): EstadoServidor {
  return useSyncExternalStore(suscribirServidor, leerServidor);
}
