import type { Api } from '@/api/client';
import { ApiError, unwrap } from '@/api/error';
import type { components } from '@/api/schema';
import { conTope } from '@/api/timeout';
import { despertarServidor } from '@/server/wake';

type UserProfile = components['schemas']['UserProfile'];
export type Creado = { id: string; yo: UserProfile };

/** Se envió, no llegó respuesta y tampoco se pudo comprobar: puede que el hogar exista. */
export class CreacionDudosaError extends Error {
  constructor() {
    super('No se sabe si el hogar se creó.');
    this.name = 'CreacionDudosaError';
  }
}

const TOPE_MS = 30_000;

/**
 * Los hogares que había antes de un envío sin respuesta, y los nombres enviados desde entonces. Vive fuera de la pantalla: salir de ella y
 * volver no puede hacer que se olvide, porque el siguiente intento crearía otro.
 */
let duda: { userId: string; antes: ReadonlySet<string>; nombres: ReadonlySet<string> } | null = null;
const enCurso = new WeakMap<Api, Promise<Creado>>();

const pedirYo = (api: Api) =>
  conTope(TOPE_MS, (signal) => unwrap(api.GET('/api/v1/me', { signal })));

/** Solo quien crea un hogar entra como ADMIN: uno nuevo, así y con ese nombre, es el del envío perdido. */
function buscarCreado(yo: UserProfile): Creado | null {
  if (duda?.userId !== yo.id) return null;
  const { antes, nombres } = duda;
  const nuevo = yo.households.find(
    (hogar) => hogar.role === 'ADMIN' && nombres.has(hogar.name) && !antes.has(hogar.id),
  );
  return nuevo ? { id: nuevo.id, yo } : null;
}

const esFirme = (error: unknown) => error instanceof ApiError && error.status < 500;

async function crear(api: Api, name: string): Promise<Creado> {
  const yo = await despertarServidor()
    .then(() => pedirYo(api))
    .catch((error: unknown) => {
      // Sigue sin saberse qué pasó con el envío anterior.
      throw duda && !esFirme(error) ? new CreacionDudosaError() : error;
    });
  const previo = buscarCreado(yo);
  if (previo) {
    duda = null;
    return previo;
  }
  // Si ya había una duda se conserva su lista, por si aquel envío llega tarde.
  const anterior = duda?.userId === yo.id ? duda : null;
  duda = {
    userId: yo.id,
    antes: anterior?.antes ?? new Set(yo.households.map(({ id }) => id)),
    nombres: new Set([...(anterior?.nombres ?? []), name]),
  };
  try {
    const { id, role, memberCount, ...hogar } = await conTope(TOPE_MS, (signal) =>
      unwrap(api.POST('/api/v1/households', { body: { name }, signal })),
    );
    duda = null;
    const resumen = { id, name: hogar.name, role, memberCount };
    return { id, yo: { ...yo, households: [...yo.households, resumen] } };
  } catch (error) {
    // Un 4xx es una respuesta firme: este envío no creó nada.
    if (esFirme(error)) {
      duda = anterior;
      throw error;
    }
    const ahora = await despertarServidor()
      .then(() => pedirYo(api))
      .catch(() => {
        throw new CreacionDudosaError();
      });
    const creado = buscarCreado(ahora);
    if (!creado) throw error;
    duda = null;
    return creado;
  }
}

/**
 * Crea un hogar sin duplicarlo. La API no sabe reconocer un envío repetido, así que si la respuesta
 * se pierde se mira la lista de hogares, y se vuelve a mirar antes de cualquier intento posterior.
 */
export function crearHogar(api: Api, name: string): Promise<Creado> {
  const previa = enCurso.get(api);
  if (previa) return previa;
  const nueva = crear(api, name).finally(() => enCurso.delete(api));
  enCurso.set(api, nueva);
  return nueva;
}
