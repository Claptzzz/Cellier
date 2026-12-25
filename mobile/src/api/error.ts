import type { components } from './schema';

type ProblemDetail = components['schemas']['ProblemDetail'];

/** El servidor respondió con un error. Que no haya respuesta (sin red) es otro tipo de error. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetail | undefined,
  ) {
    super(problem?.detail ?? problem?.title ?? `El servidor respondió ${status}.`);
    this.name = 'ApiError';
  }
}

function esProblema(cuerpo: unknown): cuerpo is ProblemDetail {
  return typeof cuerpo === 'object' && cuerpo !== null;
}

/**
 * openapi-fetch no lanza en un 4xx o 5xx: devuelve `error`. TanStack Query solo reconoce un
 * fallo si la promesa se rechaza, así que toda queryFn y mutationFn pasa por aquí.
 */
export async function unwrap<T>(
  peticion: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await peticion;
  if (!response.ok) {
    throw new ApiError(response.status, esProblema(error) ? error : undefined);
  }
  // En un 204 no hay cuerpo y T es undefined.
  return data as T;
}
