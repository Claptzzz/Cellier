import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { installLocalStorage } from '../../../testing/local-storage';
import { ThemeService } from '../theme/theme.service';
import { AuthService, NoSessionError, REFRESH_LOCK_NAME, REFRESH_TOKEN_STORAGE_KEY } from './auth.service';
import type { AuthResponse, UserProfile } from './auth.models';

const PERFIL: UserProfile = {
  id: 'u1',
  email: 'ana.rivas@gmail.com',
  displayName: 'Ana Rivas',
  avatarUrl: null,
  locale: 'es-CL',
  themePreference: 'DARK',
  createdAt: '2026-08-24T20:15:30Z',
  households: [{ id: 'casa', name: 'Casa Rivas', role: 'ADMIN', memberCount: 3 }],
};

function setUp() {
  installLocalStorage();
  localStorage.clear();
  localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-de-prueba');

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });

  return {
    auth: TestBed.inject(AuthService),
    theme: TestBed.inject(ThemeService),
    http: TestBed.inject(HttpTestingController),
  };
}

function respuesta(sufijo: string): AuthResponse {
  return {
    accessToken: `access-${sufijo}`,
    refreshToken: `refresh-${sufijo}`,
    expiresIn: 900,
    user: PERFIL,
  };
}

/** jsdom no trae `navigator.locks`: sin instalar uno, lo que se prueba es la degradación. */
function instalarLocks(locks: Pick<LockManager, 'request'> | undefined): void {
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
}

/** Deja correr las promesas pendientes del bloqueo. */
const vaciarCola = () => new Promise((resolve) => setTimeout(resolve));

describe('AuthService', () => {
  describe('refresh con varias pestañas', () => {
    afterEach(() => instalarLocks(undefined));

    it('sin navigator.locks relee localStorage y canjea el token que guardó otra pestaña', () => {
      const { auth, http } = setUp();
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-de-otra-pestana');

      auth.refresh().subscribe();

      const peticion = http.expectOne('/api/v1/auth/refresh');
      expect(peticion.request.body).toEqual({ refreshToken: 'refresh-de-otra-pestana' });
      peticion.flush(respuesta('nuevo'));
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-nuevo');
    });

    it('lee el token al conseguir el bloqueo, no al pedirlo, y lo suelta con el nuevo ya guardado', async () => {
      const { auth, http } = setUp();
      let conceder!: () => void;
      let guardadoAlSoltar: string | null = null;
      const request = vi.fn(async (_nombre: string, tarea: () => Promise<unknown>) => {
        await new Promise<void>((resolve) => (conceder = resolve));
        const resultado = await tarea();
        guardadoAlSoltar = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
        return resultado;
      });
      instalarLocks({ request } as unknown as LockManager);

      auth.refresh().subscribe();
      await vaciarCola();
      expect(request).toHaveBeenCalledWith(REFRESH_LOCK_NAME, expect.any(Function));
      http.expectNone('/api/v1/auth/refresh');

      // Mientras esperaba, la pestaña que tenía el bloqueo rotó el token.
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-de-otra-pestana');
      conceder();
      await vaciarCola();

      const peticion = http.expectOne('/api/v1/auth/refresh');
      expect(peticion.request.body).toEqual({ refreshToken: 'refresh-de-otra-pestana' });
      peticion.flush(respuesta('nuevo'));
      await vaciarCola();
      expect(guardadoAlSoltar).toBe('refresh-nuevo');
    });

    it('si el navegador niega el bloqueo canjea igualmente', async () => {
      const { auth, http } = setUp();
      const request = () => Promise.reject(new DOMException('no', 'SecurityError'));
      instalarLocks({ request } as unknown as LockManager);

      auth.refresh().subscribe();
      await vaciarCola();

      http.expectOne('/api/v1/auth/refresh').flush(respuesta('nuevo'));
      await vaciarCola();
      expect(auth.accessToken()).toBe('access-nuevo');
    });

    it('un canje que falla con el bloqueo no se repite', async () => {
      const { auth, http } = setUp();
      const request = (_nombre: string, tarea: () => Promise<unknown>) => tarea();
      instalarLocks({ request } as unknown as LockManager);
      let fallo: unknown;

      auth.refresh().subscribe({ error: (e) => (fallo = e) });
      await vaciarCola();
      http.expectOne('/api/v1/auth/refresh').flush(null, { status: 401, statusText: 'Unauthorized' });
      await vaciarCola();

      expect(fallo).toBeTruthy();
      http.expectNone('/api/v1/auth/refresh');
    });

    it('si otra pestaña cerró la sesión no envía el token que ésta recuerda', () => {
      const { auth, http } = setUp();
      localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
      let fallo: unknown;

      auth.refresh().subscribe({ error: (e) => (fallo = e) });

      http.expectNone('/api/v1/auth/refresh');
      expect(fallo).toBeTruthy();
    });

    it('con el almacenamiento bloqueado sigue usando el token de memoria', () => {
      const { auth, http } = setUp();
      const bloqueado = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
        throw new DOMException('no', 'SecurityError');
      });
      try {
        auth.refresh().subscribe();
        const peticion = http.expectOne('/api/v1/auth/refresh');
        expect(peticion.request.body).toEqual({ refreshToken: 'refresh-de-prueba' });
      } finally {
        bloqueado.mockRestore();
      }
    });

    it('cerrar sesión revoca el token vigente, no el que ésta recuerda', () => {
      const { auth, http } = setUp();
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-de-otra-pestana');

      auth.logout();

      const peticion = http.expectOne('/api/v1/auth/logout');
      expect(peticion.request.body).toEqual({ refreshToken: 'refresh-de-otra-pestana' });
      // Tiene que llegar aunque la página se recargue a continuación.
      expect(peticion.request.keepalive).toBe(true);
      expect(auth.isAuthenticated()).toBe(false);
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
    });

    it('cerrar sesión durante un canje no la vuelve a abrir, y revoca también el token nuevo', () => {
      const { auth, http } = setUp();
      let fallo: unknown;
      auth.refresh().subscribe({ error: (e) => (fallo = e) });
      const canje = http.expectOne('/api/v1/auth/refresh');

      auth.logout();
      http.expectOne('/api/v1/auth/logout').flush(null);
      canje.flush(respuesta('nuevo'));

      expect(fallo).toBeInstanceOf(NoSessionError);
      expect(http.expectOne('/api/v1/auth/logout').request.body).toEqual({
        refreshToken: 'refresh-nuevo',
      });
      expect(auth.isAuthenticated()).toBe(false);
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
    });
  });

  describe('updateProfile', () => {
    it('envía sólo los campos indicados y actualiza el perfil en memoria', () => {
      const { auth, http } = setUp();

      let recibido: UserProfile | undefined;
      auth.updateProfile({ displayName: 'Ana R.' }).subscribe((p) => (recibido = p));

      const peticion = http.expectOne('/api/v1/me');
      expect(peticion.request.method).toBe('PATCH');
      expect(peticion.request.body).toEqual({ displayName: 'Ana R.' });

      peticion.flush({ ...PERFIL, displayName: 'Ana R.' });

      expect(recibido?.displayName).toBe('Ana R.');
      expect(auth.user()?.displayName).toBe('Ana R.');
    });

    it('siembra el tema de este dispositivo si el perfil actualizado trae otro y no había ninguno propio', () => {
      const { auth, theme, http } = setUp();

      auth.updateProfile({ themePreference: 'DARK' }).subscribe();
      http.expectOne('/api/v1/me').flush({ ...PERFIL, themePreference: 'DARK' });

      expect(theme.mode()).toBe('dark');
    });
  });

  describe('exportData', () => {
    it('pide GET /api/v1/me/export y no toca el perfil en memoria', () => {
      const { auth, http } = setUp();

      let recibido: UserProfile | undefined;
      auth.exportData().subscribe((p) => (recibido = p));

      const peticion = http.expectOne('/api/v1/me/export');
      expect(peticion.request.method).toBe('GET');
      peticion.flush(PERFIL);

      expect(recibido?.email).toBe('ana.rivas@gmail.com');
      // La exportación no es el perfil de la sesión: no lo pisa.
      expect(auth.user()).toBeNull();
    });
  });

  describe('deleteAccount', () => {
    it('pide DELETE /api/v1/me y limpia la sesión al terminar', () => {
      const { auth, http } = setUp();

      let completado = false;
      auth.deleteAccount().subscribe(() => (completado = true));

      const peticion = http.expectOne('/api/v1/me');
      expect(peticion.request.method).toBe('DELETE');
      peticion.flush(null, { status: 204, statusText: 'No Content' });

      expect(completado).toBe(true);
      expect(auth.isAuthenticated()).toBe(false);
      expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
    });

    it('un 409 por último administrador no limpia la sesión: la baja no ocurrió', () => {
      const { auth, http } = setUp();

      let fallo: unknown;
      auth.deleteAccount().subscribe({ error: (e) => (fallo = e) });

      http.expectOne('/api/v1/me').flush(
        { blockingHouseholds: [{ id: 'casa', name: 'Casa Rivas' }] },
        { status: 409, statusText: 'Conflict' },
      );

      expect(fallo).toBeTruthy();
      expect(auth.isAuthenticated()).toBe(true);
    });
  });

  describe('siembra del tema al cargar el perfil', () => {
    it('loadProfile siembra el tema del dispositivo si no tenía ninguno', () => {
      const { auth, theme, http } = setUp();

      auth.loadProfile().subscribe();
      http.expectOne('/api/v1/me').flush(PERFIL);

      expect(theme.mode()).toBe('dark');
    });

    it('no pisa un tema que el dispositivo ya tenía elegido', () => {
      const { auth, theme, http } = setUp();
      theme.set('light');

      auth.loadProfile().subscribe();
      http.expectOne('/api/v1/me').flush(PERFIL);

      expect(theme.mode()).toBe('light');
    });
  });
});
