import { HttpClient, HttpContext } from '@angular/common/http';
import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Observable, catchError, defer, firstValueFrom, from, of, tap, throwError, timeout } from 'rxjs';

import { ThemeService } from '../theme/theme.service';
import { SKIP_ERROR_TOAST } from './error.interceptor';
import type { AuthResponse, UserProfile } from './auth.models';

/**
 * El refresh token es lo único que se persiste. El access token vive SÓLO en
 * memoria: dura 15 minutos y guardarlo en localStorage lo dejaría expuesto a
 * cualquier XSS sin ganar nada, porque se puede volver a pedir con el refresh.
 */
export const REFRESH_TOKEN_STORAGE_KEY = 'cellier.refreshToken';

/** Bloqueo del navegador que comparten todas las pestañas al canjear el refresh token. */
export const REFRESH_LOCK_NAME = 'cellier.refresh';

/** No queda refresh token que canjear: la sesión se cerró, quizá en otra pestaña. */
export class NoSessionError extends Error {
  constructor() {
    super('No hay refresh token que canjear');
  }
}

/** El refresh token guardado es ya de otra persona, que entró en otra pestaña. */
export class SessionReplacedError extends Error {
  constructor() {
    super('La sesión es ahora de otra persona');
  }
}

/**
 * Vuelve a arrancar la aplicación en la URL dada, con una recarga de verdad y no navegando.
 *
 * <p>Hace falta cuando cambia la persona: la despensa, las plantillas, las recetas y las
 * escrituras a medio enviar viven en servicios que duran lo que la página, y todo eso es de
 * la anterior. Recargar los olvida todos, también los que se escriban mañana: por eso ningún
 * servicio tiene que saber limpiarse.
 */
export const RELOAD_APP = new InjectionToken<(url: string) => void>('RELOAD_APP', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return (url) => document.location.assign(url);
  },
});

/**
 * Cuánto se espera al perfil antes de dar el arranque por perdido.
 *
 * <p>Existe porque un servidor que **no responde** no produce ningún error: la petición
 * se queda colgada para siempre y con ella el app initializer, que bloquea el primer
 * pintado. Sin este límite, un backend congelado deja la pantalla en blanco de forma
 * indefinida, que es peor que un error.
 *
 * <p>Diez segundos: por encima de lo que tarda una red móvil mala, y por debajo de lo que
 * cualquiera aguanta mirando un indicador de carga sin conclusión.
 */
export const PROFILE_LOAD_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly theme = inject(ThemeService);

  /**
   * Para las peticiones cuyo error gestiona quien las lanza: la baja de cuenta puede
   * responder 409 con la lista de hogares bloqueantes, y esa lista se enseña en el
   * propio diálogo, no en un aviso flotante genérico.
   */
  private readonly handledByCaller = new HttpContext().set(SKIP_ERROR_TOAST, true);

  /**
   * Si `localStorage` funciona. Con el almacenamiento bloqueado la sesión sólo existe en la
   * memoria de esta pestaña, y un `null` al releer no significa que la hayan cerrado en otra.
   */
  private storageAvailable = true;

  private readonly accessTokenSignal = signal<string | null>(null);
  private readonly refreshTokenSignal = signal<string | null>(this.readStoredRefreshToken());
  private readonly userSignal = signal<UserProfile | null>(null);

  /**
   * Un intento de cargar el perfil que falló por no poder hablar con el servidor.
   *
   * <p>Se recuerda para no repetir la espera: el arranque ya aguardó su turno, y si el
   * guard volviera a intentarlo el usuario esperaría el timeout dos veces seguidas antes
   * de ver nada. Lo limpia {@link retryProfileLoad}, que es lo que hace el botón de
   * reintentar.
   */
  private readonly profileUnreachable = signal(false);

  private profileSeen = false;

  /**
   * En esta página ya hubo una sesión, así que su memoria guarda datos de esa persona. Lo mira
   * `/login`, que es por donde entra la siguiente, y recarga antes de dejarla pasar.
   */
  get pageHadSession(): boolean {
    return this.profileSeen;
  }

  readonly user = this.userSignal.asReadonly();

  /** Hay sesión, pero no se pudo traer el perfil: el servidor no contesta. */
  readonly isProfileUnreachable = this.profileUnreachable.asReadonly();
  readonly accessToken = this.accessTokenSignal.asReadonly();

  /**
   * Hay sesión si queda un refresh token, aunque todavía no haya access token:
   * al recargar la página el access se ha perdido y se recupera en el arranque.
   */
  readonly isAuthenticated = computed(() => this.refreshTokenSignal() !== null);

  readonly displayName = computed(() => this.userSignal()?.displayName ?? '');

  /** Iniciales para el avatar cuando no hay foto. */
  readonly initials = computed(() => {
    const name = this.userSignal()?.displayName?.trim();
    if (!name) {
      return '';
    }
    const parts = name.split(/\s+/).slice(0, 2);
    return parts.map((part) => part.charAt(0).toUpperCase()).join('');
  });

  loginWithGoogle(idToken: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>('/api/v1/auth/google', { idToken })
      .pipe(tap((response) => this.applySession(response)));
  }

  /**
   * Canjea el refresh token. Lo consume el interceptor ante un 401 y también el
   * arranque de la app. No agrega la cabecera Authorization: se autentica con el
   * propio refresh token.
   *
   * <p>El refresh token es uno solo para todas las pestañas y el backend cierra TODAS las
   * sesiones del usuario, también las de otros dispositivos, si ve dos veces el mismo. De
   * ahí las dos precauciones: se relee de `localStorage` justo antes de canjearlo, porque
   * otra pestaña puede haberlo rotado, y se canjea con un bloqueo entre pestañas, para que
   * ninguna lo lea mientras otra lo está rotando.
   */
  refresh(): Observable<AuthResponse> {
    return defer(() => {
      // El tipo del DOM lo da siempre por presente, pero no existe en navegadores antiguos
      // ni fuera de un contexto seguro (http en una IP de la red local).
      const locks = navigator.locks as LockManager | undefined;
      return locks ? from(this.exchangeWithLock(locks)) : this.exchangeRefreshToken();
    });
  }

  /** Si el navegador niega el bloqueo, se canjea sin él: releer ya evita casi todos los choques. */
  private async exchangeWithLock(locks: LockManager): Promise<AuthResponse> {
    let acquired = false;
    const exchange = () => {
      acquired = true;
      // El bloqueo se suelta cuando la respuesta ya está guardada, no cuando se envía.
      return firstValueFrom(this.exchangeRefreshToken());
    };
    try {
      return await locks.request(REFRESH_LOCK_NAME, exchange);
    } catch (error) {
      if (acquired) {
        throw error;
      }
      return exchange();
    }
  }

  private exchangeRefreshToken(): Observable<AuthResponse> {
    const refreshToken = this.currentRefreshToken();
    if (!refreshToken) {
      return throwError(() => new NoSessionError());
    }
    return this.http
      .post<AuthResponse>('/api/v1/auth/refresh', { refreshToken })
      .pipe(tap((response) => this.applyRenewal(response)));
  }

  /**
   * Garantiza que hay perfil antes de seguir. Lo usa el guard: las decisiones sobre
   * hogares dependen de `user().households`, y al recargar la página el perfil todavía
   * no está —el access token vive sólo en memoria—, así que sin esto el guard decidiría
   * con una lista vacía y mandaría a la bienvenida a alguien que sí tiene hogares.
   *
   * <p>Un fallo de red devuelve `null` en vez de romper la navegación; de la sesión
   * inválida ya se encarga el interceptor.
   */
  ensureProfileLoaded(): Observable<UserProfile | null> {
    const current = this.userSignal();
    if (current) {
      return of(current);
    }
    if (this.profileUnreachable()) {
      // Ya se intentó y el servidor no estaba. Responder de inmediato deja que quien
      // pregunte enseñe la pantalla de reconexión en vez de encadenar otra espera.
      return of(null);
    }
    return this.loadProfile().pipe(
      timeout({ each: PROFILE_LOAD_TIMEOUT_MS }),
      catchError(() => {
        // Un 401 no llega hasta aquí como fallo de red: el interceptor lo intenta
        // resolver refrescando y, si no puede, limpia la sesión. En ese caso
        // `isAuthenticated()` ya es falso y quien pregunte mandará a /login.
        this.profileUnreachable.set(true);
        return of(null);
      }),
    );
  }

  /** Vuelve a intentar traer el perfil. Es lo que dispara el botón de reintentar. */
  retryProfileLoad(): Observable<UserProfile | null> {
    this.profileUnreachable.set(false);
    return this.ensureProfileLoaded();
  }

  loadProfile(): Observable<UserProfile> {
    return this.http
      .get<UserProfile>('/api/v1/me')
      .pipe(tap((user) => this.applyProfile(user)));
  }

  /** Actualización parcial del perfil propio. Los campos que no se envíen no cambian. */
  updateProfile(patch: {
    readonly displayName?: string;
    readonly themePreference?: UserProfile['themePreference'];
    readonly locale?: string;
  }): Observable<UserProfile> {
    return this.http
      .patch<UserProfile>('/api/v1/me', patch)
      .pipe(tap((user) => this.applyProfile(user)));
  }

  /** Los datos personales del usuario, para ofrecerlos como descarga. */
  exportData(): Observable<UserProfile> {
    return this.http.get<UserProfile>('/api/v1/me/export');
  }

  /**
   * Baja de cuenta. Puede responder 409 con `blockingHouseholds` si el usuario es el
   * único administrador de algún hogar; ese cuerpo lo interpreta quien llama, por eso
   * la petición va marcada como gestionada por el llamador.
   */
  deleteAccount(): Observable<void> {
    return this.http
      .delete<void>('/api/v1/me', { context: this.handledByCaller })
      .pipe(tap(() => this.clearSession()));
  }

  /**
   * Revoca en el servidor y olvida la sesión pase lo que pase. Quien llama navega a `/login`.
   *
   * <p>El access token sigue en memoria hasta que `/login` recarga: lo necesita el último cambio
   * de la despensa, que se envía al salir de ella.
   */
  logout(): void {
    const refreshToken = this.currentRefreshToken();
    if (refreshToken) {
      this.revoke(refreshToken);
    }
    this.setRefreshToken(null);
  }

  private revoke(refreshToken: string): void {
    // keepalive: tiene que llegar aunque se recargue o se cierre la pestaña.
    this.http.post<void>('/api/v1/auth/logout', { refreshToken }, { keepalive: true }).subscribe({
      next: () => {},
      error: () => {},
    });
  }

  /**
   * Si la sesión renovada es de otra persona, de ella sólo se guarda el refresh token: el
   * canje ya gastó el anterior y sin el nuevo perdería su sesión. Su access token no llega a
   * la memoria de esta pestaña, que sigue enseñando los datos de quien estaba antes.
   */
  private applyRenewal(response: AuthResponse): void {
    if (!this.isAuthenticated()) {
      // Se cerró la sesión durante el canje: guardar el token nuevo la volvería a abrir.
      this.revoke(response.refreshToken);
      throw new NoSessionError();
    }
    const current = this.userSignal();
    if (current && current.id !== response.user.id) {
      this.setRefreshToken(response.refreshToken);
      throw new SessionReplacedError();
    }
    this.applySession(response);
  }

  /**
   * El backend rota el refresh token en cada canje, así que siempre hay que
   * guardar el nuevo: conservar el anterior deja la sesión muerta.
   */
  private applySession(response: AuthResponse): void {
    this.accessTokenSignal.set(response.accessToken);
    this.applyProfile(response.user);
    this.setRefreshToken(response.refreshToken);
  }

  /**
   * Guarda el perfil y, con él, siembra el tema de este dispositivo si todavía no
   * eligió ninguno. Pasa en el login, en el refresh y en cada relectura de `/me`:
   * exactamente los sitios donde el perfil puede traer una preferencia que este
   * dispositivo aún no conoce.
   */
  private applyProfile(user: UserProfile): void {
    this.profileSeen = true;
    this.userSignal.set(user);
    this.theme.seedFromAccount(user.themePreference);
  }

  clearSession(): void {
    this.accessTokenSignal.set(null);
    this.userSignal.set(null);
    this.profileUnreachable.set(false);
    this.setRefreshToken(null);
  }

  /**
   * El refresh token vigente, que puede haber guardado otra pestaña. `null` si otra pestaña
   * cerró la sesión: el que recuerda ésta ya está revocado y enviarlo contaría como reuso.
   */
  private currentRefreshToken(): string | null {
    const stored = this.readStoredRefreshToken();
    return this.storageAvailable ? stored : this.refreshTokenSignal();
  }

  private setRefreshToken(token: string | null): void {
    this.refreshTokenSignal.set(token);
    try {
      if (token) {
        localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
      }
      this.storageAvailable = true;
    } catch {
      this.storageAvailable = false;
      // Almacenamiento bloqueado: la sesión dura lo que la pestaña.
    }
  }

  private readStoredRefreshToken(): string | null {
    try {
      return localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      this.storageAvailable = false;
      return null;
    }
  }
}
