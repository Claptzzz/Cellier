import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { installLocalStorage } from '../../../testing/local-storage';
import { authInterceptor, resetAuthInterceptorState } from './auth.interceptor';
import { AuthService, REFRESH_TOKEN_STORAGE_KEY, RELOAD_APP } from './auth.service';

/** Respuesta de /auth/refresh con tokens distinguibles por sufijo. */
function authResponse(suffix: string) {
  return {
    accessToken: `access-${suffix}`,
    refreshToken: `refresh-${suffix}`,
    expiresIn: 900,
    user: {
      id: '3f1c9a2e-5b7d-4a10-9c88-2f0e6b4d1a73',
      email: 'ana.rivas@gmail.com',
      displayName: 'Ana Rivas',
      avatarUrl: null,
      locale: 'es-CL',
      themePreference: 'SYSTEM' as const,
      createdAt: '2026-08-24T20:15:30Z',
    },
  };
}

describe('authInterceptor', () => {
  let http: HttpClient;
  let mock: HttpTestingController;
  let auth: AuthService;
  let recargar: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    installLocalStorage();
    localStorage.clear();
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-inicial');
    resetAuthInterceptorState();

    recargar = vi.fn<(url: string) => void>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: RELOAD_APP, useValue: recargar },
        provideRouter([{ path: "login", children: [] }]),
      ],
    });

    http = TestBed.inject(HttpClient);
    mock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => mock.verify());

  it('no pone Authorization en las rutas de auth', () => {
    http.post('/api/v1/auth/refresh', {}).subscribe();

    const req = mock.expectOne('/api/v1/auth/refresh');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('agrega el Bearer cuando hay access token', () => {
    auth['accessTokenSignal'].set('access-vivo');

    http.get('/api/v1/me').subscribe();

    const req = mock.expectOne('/api/v1/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-vivo');
    req.flush({});
  });

  it('ante un 401 refresca una vez y reintenta con el token nuevo', () => {
    auth['accessTokenSignal'].set('access-caducado');
    let recibido: unknown = null;

    http.get('/api/v1/me').subscribe((r) => (recibido = r));

    mock.expectOne('/api/v1/me').flush(null, { status: 401, statusText: 'Unauthorized' });

    mock.expectOne('/api/v1/auth/refresh').flush(authResponse('nuevo'));

    const reintento = mock.expectOne('/api/v1/me');
    expect(reintento.request.headers.get('Authorization')).toBe('Bearer access-nuevo');
    reintento.flush({ ok: true });

    expect(recibido).toEqual({ ok: true });
  });

  it('encola las peticiones concurrentes y refresca UNA sola vez', () => {
    auth['accessTokenSignal'].set('access-caducado');

    http.get('/api/v1/me').subscribe();
    http.get('/api/v1/pantry').subscribe();
    http.get('/api/v1/templates').subscribe();

    // Las tres fallan con 401 antes de que ninguna haya refrescado.
    mock.expectOne('/api/v1/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    mock.expectOne('/api/v1/pantry').flush(null, { status: 401, statusText: 'Unauthorized' });
    mock.expectOne('/api/v1/templates').flush(null, { status: 401, statusText: 'Unauthorized' });

    // Un único refresh: el backend rota el token y revoca todo si detecta reúso,
    // así que dos refrescos en paralelo cerrarían la sesión del usuario.
    const refreshes = mock.match('/api/v1/auth/refresh');
    expect(refreshes.length).toBe(1);
    refreshes[0].flush(authResponse('nuevo'));

    for (const url of ['/api/v1/me', '/api/v1/pantry', '/api/v1/templates']) {
      const retry = mock.expectOne(url);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer access-nuevo');
      retry.flush({});
    }
  });

  it('con el bloqueo entre pestañas, tres 401 también piden un solo canje y se reintentan', async () => {
    // Un bloqueo que tarda en concederse: es cuando se encolan las demás peticiones.
    let conceder!: () => void;
    const request = vi.fn(async (_nombre: string, tarea: () => Promise<unknown>) => {
      await new Promise<void>((resolve) => (conceder = resolve));
      return tarea();
    });
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    try {
      auth['accessTokenSignal'].set('access-caducado');
      const rutas = ['/api/v1/me', '/api/v1/pantry', '/api/v1/templates'];
      const recibidas: string[] = [];
      for (const url of rutas) {
        http.get(url).subscribe(() => recibidas.push(url));
      }
      for (const url of rutas) {
        mock.expectOne(url).flush(null, { status: 401, statusText: 'Unauthorized' });
      }

      await new Promise((resolve) => setTimeout(resolve));
      expect(request).toHaveBeenCalledTimes(1);
      conceder();
      await new Promise((resolve) => setTimeout(resolve));
      mock.expectOne('/api/v1/auth/refresh').flush(authResponse('nuevo'));
      await new Promise((resolve) => setTimeout(resolve));

      for (const url of rutas) {
        const reintento = mock.expectOne(url);
        expect(reintento.request.headers.get('Authorization')).toBe('Bearer access-nuevo');
        reintento.flush({});
      }
      expect(recibidas.sort()).toEqual([...rutas].sort());
    } finally {
      Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
    }
  });

  it('si el refresh falla limpia la sesión y no reintenta', () => {
    auth['accessTokenSignal'].set('access-caducado');
    let fallo: unknown = null;

    http.get('/api/v1/me').subscribe({ error: (e) => (fallo = e) });

    mock.expectOne('/api/v1/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    mock.expectOne('/api/v1/auth/refresh')
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(fallo).not.toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('un 401 sin sesión no dispara refresh', () => {
    auth.clearSession();

    http.get('/api/v1/me').subscribe({ error: () => {} });
    mock.expectOne('/api/v1/me').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(mock.match('/api/v1/auth/refresh').length).toBe(0);
  });

  describe('cuando la renovación no va bien', () => {
    const NO_AUTORIZADO = { status: 401, statusText: 'Unauthorized' };
    const RUTAS = ['/api/v1/me', '/api/v1/pantry', '/api/v1/templates'];

    beforeEach(() => auth['accessTokenSignal'].set('access-caducado'));

    /** Lanza las peticiones, las rechaza con 401 y apunta cómo termina cada una. */
    function pedirYCaducar(rutas: readonly string[]): Map<string, unknown> {
      const errores = new Map<string, unknown>();
      for (const url of rutas) {
        http.get(url).subscribe({ error: (e: unknown) => errores.set(url, e) });
      }
      for (const url of rutas) {
        mock.expectOne(url).flush(null, NO_AUTORIZADO);
      }
      return errores;
    }

    for (const [caso, status] of [['un 502', 502], ['un corte de red', 0]] as const) {
      it(`${caso} al renovar no cierra la sesión, y la siguiente petición lo reintenta`, () => {
        const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
        const errores = pedirYCaducar(['/api/v1/me']);

        const renovacion = mock.expectOne('/api/v1/auth/refresh');
        if (status === 0) {
          renovacion.error(new ProgressEvent('error'));
        } else {
          renovacion.flush(null, { status, statusText: 'Bad Gateway' });
        }

        expect(errores.get('/api/v1/me')).toMatchObject({ status });
        expect(auth.isAuthenticated()).toBe(true);
        expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-inicial');
        expect(navegar).not.toHaveBeenCalled();

        pedirYCaducar(['/api/v1/pantry']);
        mock.expectOne('/api/v1/auth/refresh').flush(authResponse('nuevo'));
        mock.expectOne('/api/v1/pantry').flush({});
      });
    }

    it('si la petición reintentada falla, el error llega a quien la pidió y la sesión sigue', () => {
      const errores = pedirYCaducar(['/api/v1/me']);
      mock.expectOne('/api/v1/auth/refresh').flush(authResponse('nuevo'));

      mock.expectOne('/api/v1/me').flush(null, { status: 409, statusText: 'Conflict' });

      expect(errores.get('/api/v1/me')).toMatchObject({ status: 409 });
      expect(auth.isAuthenticated()).toBe(true);
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-nuevo');
    });

    it('si la renovación falla, terminan todas las que esperaban y se va a /login una vez', () => {
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
      const errores = pedirYCaducar(RUTAS);

      mock.expectOne('/api/v1/auth/refresh').flush(null, NO_AUTORIZADO);

      expect([...errores.keys()].sort()).toEqual([...RUTAS].sort());
      expect(auth.isAuthenticated()).toBe(false);
      expect(navegar).toHaveBeenCalledTimes(1);
    });

    it('cancelar la petición que inició la renovación no deja esperando a las demás', () => {
      const primera = http.get('/api/v1/me').subscribe();
      mock.expectOne('/api/v1/me').flush(null, NO_AUTORIZADO);
      const renovacion = mock.expectOne('/api/v1/auth/refresh');

      primera.unsubscribe();
      // El canje sigue: el servidor ya puede haber rotado el token, y sin su respuesta la
      // pestaña se quedaría con uno gastado.
      expect(renovacion.cancelled).toBe(false);

      let recibido: unknown = null;
      http.get('/api/v1/pantry').subscribe((r) => (recibido = r));
      mock.expectOne('/api/v1/pantry').flush(null, NO_AUTORIZADO);
      renovacion.flush(authResponse('nuevo'));
      mock.expectOne('/api/v1/pantry').flush({ ok: true });

      expect(recibido).toEqual({ ok: true });
    });

    it('si el token es ya de otra persona, descarta lo pendiente y recarga la app', () => {
      const ana = authResponse('de-ana').user;
      auth['userSignal'].set({ ...ana, households: [] });
      const bruno = authResponse('de-bruno');
      const fallos: string[] = [];
      http.post('/api/v1/pantry:consume', {}).subscribe({ error: () => fallos.push('consumir') });
      http.get('/api/v1/templates').subscribe({ error: () => fallos.push('plantillas') });
      mock.expectOne('/api/v1/pantry:consume').flush(null, NO_AUTORIZADO);
      mock.expectOne('/api/v1/templates').flush(null, NO_AUTORIZADO);

      mock.expectOne('/api/v1/auth/refresh')
        .flush({ ...bruno, user: { ...bruno.user, id: 'otra-persona', displayName: 'Bruno' } });

      // Ninguna se reintenta: la escritura quedaría a nombre de Bruno.
      mock.expectNone('/api/v1/pantry:consume');
      mock.expectNone('/api/v1/templates');
      expect(fallos.sort()).toEqual(['consumir', 'plantillas']);
      // Mientras la página se recarga, nada puede salir con la credencial de Bruno.
      expect(auth.accessToken()).toBe('access-caducado');
      expect(auth.user()?.id).toBe(ana.id);
      // Pero su token rotado se guarda: el anterior ya no sirve, y es su sesión.
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-de-bruno');
      expect(recargar.mock.calls).toEqual([['/']]);
    });
  });
});
