const oyentes = new Set<() => void>();
const DE_UN_HOGAR = /\/api\/v1\/households\/[^/?]+/;

/**
 * Un 403 o un 404 dentro de un hogar significa que lo que la app sabe de él puede ser viejo: te
 * expulsaron, te cambiaron el rol o el hogar ya no existe. La respuesta no dice cuál, porque el 404
 * es igual en todos los casos. Quien escucha vuelve a pedir la lista de hogares, y ella decide.
 */
export function revisarAcceso(url: string, status: number): void {
  if ((status === 403 || status === 404) && DE_UN_HOGAR.test(url)) {
    oyentes.forEach((avisar) => avisar());
  }
}

export function suscribirAcceso(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
}
