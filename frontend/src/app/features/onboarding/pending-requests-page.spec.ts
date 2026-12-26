import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { installLocalStorage } from '../../../testing/local-storage';
import type { UserProfile } from '../../core/auth/auth.models';
import { PROFILE_LOAD_TIMEOUT_MS } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/auth/error.interceptor';
import type { JoinRequestStatus, MyJoinRequest } from '../../core/household/household.models';
import { ToastService } from '../../core/toast/toast.service';
import { PendingRequestsPage } from './pending-requests-page';

const MIAS = '/api/v1/join-requests/mine';
const YO = '/api/v1/me';

function solicitud(status: JoinRequestStatus): MyJoinRequest {
  return {
    id: 's1',
    householdId: 'casa',
    householdName: 'Casa Rivas',
    status,
    requestedAt: '2026-09-06T09:15:02Z',
    resolvedAt: status === 'PENDING' ? null : '2026-09-07T09:15:02Z',
  } as MyJoinRequest;
}

function perfil(...hogares: string[]): UserProfile {
  return {
    id: 'u1', email: 'carla@e2e.cellier.test', displayName: 'Carla Vega', avatarUrl: null,
    locale: 'es-CL', themePreference: 'SYSTEM', createdAt: '2026-08-24T20:15:30Z',
    households: hogares.map((id) => ({ id, name: 'Casa Rivas', role: 'MEMBER', memberCount: 2 })),
  };
}

describe('PendingRequestsPage', () => {
  function render() {
    installLocalStorage();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(PendingRequestsPage);
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    return {
      fixture, http, el,
      responde(url: string, cuerpo: object | null, status = 200) {
        http.expectOne(url).flush(cuerpo, { status, statusText: String(status) });
        fixture.detectChanges();
      },
      texto: () => (el.textContent ?? '').replace(/\s+/g, ' '),
      boton: (nombre: string) =>
        [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(nombre)),
    };
  }

  it('aceptada y miembro: ofrece entrar', () => {
    const p = render();
    p.responde(MIAS, [solicitud('APPROVED')]);
    p.responde(YO, perfil('casa'));
    expect(p.boton('Entrar a Casa Rivas')).toBeDefined();
    expect(p.texto()).not.toContain('Ya no perteneces');
  });

  it('aceptada pero ya no es miembro: lo dice y no ofrece entrar', () => {
    const p = render();
    p.responde(MIAS, [solicitud('APPROVED')]);
    p.responde(YO, perfil());
    expect(p.boton('Entrar a')).toBeUndefined();
    expect(p.texto()).toContain('Ya no perteneces a este hogar.');
  });

  it('mientras no sabe si sigue siendo miembro, no afirma ninguna de las dos cosas', () => {
    const p = render();
    p.responde(MIAS, [solicitud('APPROVED')]);
    expect(p.boton('Entrar a')).toBeUndefined();
    expect(p.texto()).not.toContain('Ya no perteneces');
    p.responde(YO, null, 500);
    expect(p.boton('Entrar a')).toBeUndefined();
    expect(p.texto()).not.toContain('Ya no perteneces');
    expect(p.texto()).toContain('No pudimos cargar tus solicitudes');
  });

  it('expulsada justo antes de pulsar Entrar: no navega, repinta la verdad', () => {
    const p = render();
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
    p.responde(MIAS, [solicitud('APPROVED')]);
    p.responde(YO, perfil('casa'));
    p.boton('Entrar a')!.click();
    p.responde(YO, perfil());
    p.responde(MIAS, [solicitud('APPROVED')]);
    p.responde(YO, perfil());
    expect(navegar).not.toHaveBeenCalled();
    expect(p.texto()).toContain('Ya no perteneces a este hogar.');
  });

  it('si falla la carga lo dice en su sitio, sin afirmar que no hay ninguna, y Reintentar funciona', () => {
    const p = render();
    p.responde(MIAS, null, 500);
    expect(p.texto()).toContain('No pudimos cargar tus solicitudes');
    expect(p.texto()).not.toContain('Todavía no has pedido');
    expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);

    p.boton('Reintentar')!.click();
    p.responde(MIAS, null, 500);
    expect(p.texto()).toContain('Sigue sin responder');

    p.boton('Reintentar')!.click();
    p.responde(MIAS, [solicitud('PENDING')]);
    expect(p.texto()).toContain('Esperando respuesta');
    expect(p.texto()).not.toContain('No pudimos cargar');
  });

  it('una carga que no responde nunca acaba contando como fallo', () => {
    vi.useFakeTimers();
    try {
      const p = render();
      p.http.expectOne(MIAS);
      vi.advanceTimersByTime(PROFILE_LOAD_TIMEOUT_MS + 1);
      p.fixture.detectChanges();
      expect(p.texto()).toContain('No pudimos cargar tus solicitudes');
    } finally {
      vi.useRealTimers();
    }
  });

  it('si al retirar falla la recarga, tampoco dice que nunca pidió nada', () => {
    const p = render();
    p.responde(MIAS, [solicitud('PENDING')]);
    p.boton('Retirar solicitud')!.click();
    p.responde('/api/v1/join-requests/s1', null, 204);
    p.responde(MIAS, null, 500);
    expect(p.texto()).not.toContain('Todavía no has pedido');
    expect(p.texto()).toContain('No pudimos cargar tus solicitudes');
  });

  it('cargada y vacía sigue siendo el vacío de siempre', () => {
    const p = render();
    p.responde(MIAS, []);
    expect(p.texto()).toContain('Todavía no has pedido entrar a ningún hogar');
  });
});
