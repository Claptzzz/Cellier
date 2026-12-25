import { AppState, type AppStateStatus } from 'react-native';

type Modulo = typeof import('./wake');

const respuesta = (status: number) => ({ ok: status === 200, status }) as Response;
let servidor: jest.Mock;
let wake: Modulo;

/** Un servidor que tarda, y que respeta la señal como la respeta fetch. */
const tarda = (ms: number, status = 200) => (_url: string, { signal }: { signal: AbortSignal }) =>
  new Promise<Response>((responder, rechazar) => {
    setTimeout(() => responder(respuesta(status)), ms);
    signal.addEventListener('abort', () => rechazar(new Error('Aborted')));
  });

/** Cada estado por el que pasa, empezando por el de ahora. */
function grabar(): string[] {
  const vistos: string[] = [wake.leerServidor()];
  wake.suscribirServidor(() => vistos.push(wake.leerServidor()));
  return vistos;
}

const avanzar = (ms: number) => jest.advanceTimersByTimeAsync(ms);

// El estado vive en el módulo: cada test estrena uno.
beforeEach(() => {
  jest.useFakeTimers();
  servidor = jest.fn();
  globalThis.fetch = servidor;
  jest.isolateModules(() => {
    wake = jest.requireActual<Modulo>('./wake');
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('despierto: listo sin pasar por el aviso', async () => {
  servidor.mockImplementation(tarda(300));
  const vistos = grabar();
  wake.intentarDespertar();
  await avanzar(5_000);
  expect(servidor.mock.calls[0]?.[0]).toBe('https://api.test/actuator/health');
  expect(vistos).toEqual(['comprobando', 'listo']);
});

test('dormido: avisa a los 2 s y no lo da por caído durante el arranque en frío', async () => {
  servidor.mockImplementation(tarda(28_000));
  const vistos = grabar();
  wake.intentarDespertar();
  await avanzar(1_900);
  expect(vistos).toEqual(['comprobando']);
  await avanzar(200);
  expect(vistos).toEqual(['comprobando', 'despertando']);
  await avanzar(26_000);
  expect(vistos).toEqual(['comprobando', 'despertando', 'listo']);
});

test('un 503 mientras arranca se vuelve a intentar', async () => {
  servidor.mockResolvedValueOnce(respuesta(503)).mockResolvedValue(respuesta(200));
  const vistos = grabar();
  wake.intentarDespertar();
  await avanzar(5_000);
  expect(servidor).toHaveBeenCalledTimes(2);
  expect(vistos.at(-1)).toBe('listo');
});

test('a los 60 s se rinde, tanto si no contesta como si solo da 503', async () => {
  for (const respuestas of [tarda(300_000), tarda(100, 503)]) {
    servidor.mockReset().mockImplementation(respuestas);
    const vistos = grabar();
    const espera = expect(wake.despertarServidor()).rejects.toThrow();
    await avanzar(59_000);
    expect(vistos.at(-1)).toBe('despertando');
    await avanzar(4_000);
    await espera;
    expect(vistos.at(-1)).toBe('sin-respuesta');
    const llamadas = servidor.mock.calls.length;
    await avanzar(20_000);
    expect(servidor).toHaveBeenCalledTimes(llamadas);
  }
});

test('sin red es un error al momento, y reintentar lo recupera', async () => {
  servidor.mockRejectedValueOnce(new TypeError('Network request failed'));
  servidor.mockImplementation(tarda(300));
  const vistos = grabar();
  wake.intentarDespertar();
  await avanzar(100);
  expect(vistos.at(-1)).toBe('sin-respuesta');
  wake.intentarDespertar();
  await avanzar(3_000);
  expect(vistos).toEqual(['comprobando', 'sin-respuesta', 'comprobando', 'listo']);
});

test('las llamadas que coinciden comparten una sola petición', async () => {
  servidor.mockImplementation(tarda(300));
  const juntas = Promise.all([wake.despertarServidor(), wake.despertarServidor()]);
  await avanzar(400);
  await juntas;
  expect(servidor).toHaveBeenCalledTimes(1);
});

test('al volver a primer plano pregunta otra vez, sin que el aviso parpadee', async () => {
  let cambiarApp: (nuevo: AppStateStatus) => void = () => {};
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, escuchar) => {
    cambiarApp = escuchar as typeof cambiarApp;
    return { remove };
  });
  servidor.mockImplementation(tarda(300));
  const vistos = grabar();
  const desconectar = wake.mantenerDespierto();
  await avanzar(1_000);
  cambiarApp('background');
  await avanzar(1_000);
  expect(servidor).toHaveBeenCalledTimes(1);
  cambiarApp('active');
  await avanzar(3_000);
  expect(servidor).toHaveBeenCalledTimes(2);
  expect(vistos).toEqual(['comprobando', 'listo']);
  desconectar();
  expect(remove).toHaveBeenCalled();
});
