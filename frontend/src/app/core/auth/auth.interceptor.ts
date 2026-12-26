import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, shareReplay, switchMap, throwError } from 'rxjs';

import type { AuthResponse } from './auth.models';
import { AuthService, NoSessionError, RELOAD_APP, SessionReplacedError } from './auth.service';

/**
 * Rutas que se autentican por sí mismas. Ponerles el Bearer sería, además de
 * inútil, un bucle: si /auth/refresh recibiera un 401 con Authorization puesto,
 * el interceptor intentaría refrescar para poder refrescar.
 */
const AUTH_FREE_PATHS = ['/api/v1/auth/', '/api/v1/health'];

/**
 * La renovación en curso, compartida por todas las peticiones que reciben un 401.
 *
 * Diez peticiones que fallan a la vez no pueden disparar diez renovaciones: el backend ROTA
 * el refresh token en cada canje y revoca todas las sesiones si detecta reutilización. La
 * primera la inicia y las demás se suscriben a la misma, así que todas terminan como ella:
 * con el token nuevo o con el error.
 */
let renewal: Observable<AuthResponse> | null = null;

function isAuthFree(url: string): boolean {
  return AUTH_FREE_PATHS.some((path) => url.includes(path));
}

function withBearer(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export function authInterceptor(
  request: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> {
  const auth = inject(AuthService);
  const router = inject(Router);
  const reloadApp = inject(RELOAD_APP);

  if (isAuthFree(request.url)) {
    return next(request);
  }

  const token = auth.accessToken();
  const authorized = token ? withBearer(request, token) : request;

  return next(authorized).pipe(
    catchError((error: unknown) => {
      const is401 = error instanceof HttpErrorResponse && error.status === 401;
      if (!is401 || !auth.isAuthenticated()) {
        return throwError(() => error);
      }

      renewal ??= startRenewal(auth, router, reloadApp);
      // El reintento queda fuera de la renovación: si falla, el error es de esa petición y
      // no dice nada de la sesión.
      return renewal.pipe(
        switchMap((response) => next(withBearer(request, response.accessToken))),
      );
    }),
  );
}

function startRenewal(
  auth: AuthService,
  router: Router,
  reloadApp: (url: string) => void,
): Observable<AuthResponse> {
  return auth.refresh().pipe(
    catchError((error: unknown) => {
      if (error instanceof SessionReplacedError) {
        // Reintentar lo pendiente lo registraría a nombre de quien no lo hizo. Se descarta,
        // y la app arranca de nuevo porque todo lo que tiene en memoria es de la anterior.
        reloadApp('/');
      } else if (isSessionOver(error)) {
        auth.clearSession();
        void router.navigate(['/login'], {
          queryParams: { redirect: router.url },
        });
      }
      return throwError(() => error);
    }),
    finalize(() => (renewal = null)),
    // Sin refCount: si se cancela la petición que la inició, el canje sigue. El servidor ya
    // puede haber rotado el token, y sin su respuesta la pestaña se quedaría con uno gastado.
    shareReplay({ bufferSize: 1, refCount: false }),
  );
}

/**
 * Sólo un 401 al canjear, o no tener qué canjear, dice que la sesión terminó. Un 502 o un
 * corte de red no dicen nada de ella: el servidor escala a cero y tarda en arrancar.
 */
function isSessionOver(error: unknown): boolean {
  return (
    error instanceof NoSessionError || (error instanceof HttpErrorResponse && error.status === 401)
  );
}

/** Sólo para tests: reinicia el estado compartido entre casos. */
export function resetAuthInterceptorState(): void {
  renewal = null;
}
