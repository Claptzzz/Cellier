import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap, timeout } from 'rxjs';

import { PROFILE_LOAD_TIMEOUT_MS } from '../auth/auth.service';
import { HouseholdApi } from './household.api';
import type { MyJoinRequest } from './household.models';

/**
 * Las solicitudes de ingreso que ha enviado el usuario.
 *
 * <p>Existe como servicio con estado, y no como una llamada suelta, porque hay un tercer
 * estado de arranque que el guard necesita conocer: <strong>sin hogares pero con una
 * solicitud pendiente</strong>. A esa persona no se le puede enseñar la pantalla de
 * bienvenida vacía como si nunca hubiera hecho nada; ya hizo lo único que podía hacer y
 * está esperando.
 *
 * <p>Se carga una sola vez y se conserva. Es información que cambia por decisión de otra
 * persona, no del usuario, así que refrescarla en cada navegación no ganaría nada:
 * quien quiera comprobar si ya lo aceptaron entra a su pantalla de solicitudes, que sí
 * recarga.
 */
@Injectable({ providedIn: 'root' })
export class MyJoinRequestsService {
  private readonly api = inject(HouseholdApi);

  /**
   * `null` mientras no se haya cargado nunca y `'failed'` si se intentó y no se pudo. Ninguno
   * de los dos es «cargado y vacío»: de ellos no se deduce que no haya solicitudes.
   */
  private readonly items = signal<readonly MyJoinRequest[] | 'failed' | null>(null);

  /** Vacía también si no se sabe: antes de decir que no hay ninguna, mira {@link failed}. */
  readonly requests = computed<readonly MyJoinRequest[]>(() => {
    const items = this.items();
    return items === null || items === 'failed' ? [] : items;
  });

  /** El último intento de cargarlas falló: puede haber solicitudes y no se sabe. */
  readonly failed = computed(() => this.items() === 'failed');

  readonly pending = computed(() => this.requests().filter((request) => request.status === 'PENDING'));

  /**
   * Carga si aún no se ha intentado. Nunca da error, para no bloquear una navegación, y un
   * fallo anterior no se reintenta aquí: el arranque ya esperó, y quien reintenta es la sala
   * de espera, que recarga siempre.
   */
  ensureLoaded(): Observable<unknown> {
    return this.items() === null ? this.reload() : of(null);
  }

  /** Emite la lista, o `null` si no se pudo traer. Que no respondan cuenta como fallo. */
  reload(): Observable<readonly MyJoinRequest[] | null> {
    return this.api.myJoinRequests().pipe(
      timeout({ each: PROFILE_LOAD_TIMEOUT_MS }),
      tap((requests) => this.items.set(requests)),
      catchError(() => {
        this.items.set('failed');
        return of(null);
      }),
    );
  }

  /**
   * Adónde va quien no tiene ningún hogar. Si no se pudieron cargar sus solicitudes va a la
   * sala de espera, que lo dice y deja reintentar: la bienvenida le diría a quien espera
   * respuesta que su solicitud se perdió.
   */
  landingUrl(): Observable<string> {
    return this.ensureLoaded().pipe(
      map(() => (this.failed() || this.pending().length > 0 ? '/onboarding/pending' : '/onboarding')),
    );
  }

  /** Tras enviar o cancelar una solicitud, lo cacheado deja de ser cierto. */
  invalidate(): void {
    this.items.set(null);
  }
}
