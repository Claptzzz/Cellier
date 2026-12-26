import { PendingTasks } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { environment } from '../../../environments/environment';
import { AuthService, RELOAD_APP } from '../../core/auth/auth.service';
import { ToastService } from '../../core/toast/toast.service';
import { ESPERA_ANTES_DE_RECARGAR_MS, LoginPage } from './login-page';

describe('LoginPage: botón de Google', () => {
  const clientId = environment.googleClientId;
  let pintados: Record<string, string | number>[];
  let ancho: number;
  let alCambiarDeAncho: () => void;

  beforeEach(() => {
    pintados = [];
    (environment as { googleClientId: string }).googleClientId = 'prueba';
    window.google = {
      accounts: { id: { initialize: () => undefined, renderButton: (_, o) => pintados.push(o) } },
    };
    vi.stubGlobal('ResizeObserver', class {
      constructor(avisar: () => void) { alCambiarDeAncho = avisar; }
      observe(): void { /* el test avisa a mano */ }
      disconnect(): void { /* nada que soltar */ }
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => ancho);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: {} }],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.google;
    (environment as { googleClientId: string }).googleClientId = clientId;
  });

  async function abrir(px: number) {
    ancho = px;
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('completo mientras cabe, y nunca más ancho que su hueco', async () => {
    await abrir(285);
    expect(pintados).toHaveLength(1);
    expect(pintados[0]).toMatchObject({ type: 'standard', text: 'continue_with', width: 285 });

    await abrir(200);
    expect(pintados[1]).toMatchObject({ type: 'standard', width: 200 });
  });

  it('sólo el icono, sin etiqueta nuestra, cuando el completo no cabe', async () => {
    const pagina = await abrir(199);
    expect(pintados[0]).toMatchObject({ type: 'icon' });
    // Google ya nombra su botón: con otra etiqueta alrededor se anunciaría dos veces.
    expect(pagina.querySelector('[role=group], [aria-label*=Google]')).toBeNull();
  });

  it('al estrecharse sin llegar al icono, se repinta para seguir cabiendo', async () => {
    await abrir(338);
    ancho = 285;
    alCambiarDeAncho();
    ancho = 338;
    alCambiarDeAncho();
    expect(pintados.map((o) => o['width'])).toEqual([338, 285]);
  });

  it('cambia al ampliar con la página abierta, sin repintar de más', async () => {
    await abrir(285);
    ancho = 98;
    alCambiarDeAncho();
    alCambiarDeAncho();
    expect(pintados.map((o) => o['type'])).toEqual(['standard', 'icon']);

    ancho = 285;
    alCambiarDeAncho();
    expect(pintados.map((o) => o['type'])).toEqual(['standard', 'icon', 'standard']);
  });
});

describe('LoginPage: cambia la persona', () => {
  const clientId = environment.googleClientId;
  let recargas: string[];
  let pintados: number;

  function preparar(pageHadSession: boolean): void {
    recargas = [];
    pintados = 0;
    (environment as { googleClientId: string }).googleClientId = 'prueba';
    window.google = {
      accounts: { id: { initialize: () => undefined, renderButton: () => pintados++ } },
    };
    vi.stubGlobal('ResizeObserver', class {
      observe(): void { /* no cambia de ancho */ }
      disconnect(): void { /* nada que soltar */ }
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', component: LoginPage }]),
        { provide: AuthService, useValue: { pageHadSession } },
        { provide: RELOAD_APP, useValue: (url: string) => recargas.push(url) },
      ],
    });
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.google;
    (environment as { googleClientId: string }).googleClientId = clientId;
  });

  it('si la página ya tuvo una sesión, recarga sin dejar entrar y conserva el destino', async () => {
    preparar(true);
    await RouterTestingHarness.create('/login?redirect=%2Fsettings');
    await vi.waitFor(() => expect(recargas).toEqual(['/login?redirect=%2Fsettings']));
    expect(pintados).toBe(0);
  });

  it('una página nueva no se recarga', async () => {
    preparar(false);
    await RouterTestingHarness.create('/login');
    await vi.waitFor(() => expect(pintados).toBe(1));
    expect(recargas).toEqual([]);
  });

  it('antes de recargar espera a lo que se está enviando, pero no para siempre', async () => {
    preparar(true);
    const terminar = TestBed.inject(PendingTasks).add();
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ESPERA_ANTES_DE_RECARGAR_MS - 1);
    expect(recargas).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(recargas).toHaveLength(1);
    terminar();
  });

  it('dice que la cuenta se eliminó, una sola vez', async () => {
    preparar(false);
    await RouterTestingHarness.create('/login?cuenta=eliminada');
    const avisos = () => TestBed.inject(ToastService).toasts().map(({ title }) => title);
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/login'));
    expect(avisos()).toEqual(['Cuenta eliminada']);
  });
});
