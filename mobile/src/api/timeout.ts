/** `fetch` no tiene límite de tiempo propio: sin esto, una petición sin respuesta no acaba nunca. */
export async function conTope<T>(
  ms: number,
  pedir: (senal: AbortSignal) => Promise<T>,
): Promise<T> {
  const aborto = new AbortController();
  const tope = setTimeout(() => aborto.abort(), ms);
  try {
    return await pedir(aborto.signal);
  } finally {
    clearTimeout(tope);
  }
}
