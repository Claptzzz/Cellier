import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { LoginPage } from './login-page';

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
