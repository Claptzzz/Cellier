import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { installLocalStorage } from '../testing/local-storage';
import { routes } from './app.routes';
import { AuthService, REFRESH_TOKEN_STORAGE_KEY } from './core/auth/auth.service';

const MIAS = '/api/v1/join-requests/mine';

/**
 * Lo que pasa justo después de iniciar sesión: `login-page` navega a `/pantry` con el perfil
 * recién llegado y sin que el arranque haya pedido las solicitudes, porque arrancó sin sesión.
 */
describe('Destino de quien no tiene hogares al iniciar sesión', () => {
  async function entra(respuesta: object[] | null) {
    installLocalStorage();
    localStorage.clear();
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh-de-prueba');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    TestBed.inject(AuthService).loadProfile().subscribe();
    http.expectOne('/api/v1/me').flush({ id: 'u1', displayName: 'Carla', themePreference: 'SYSTEM', households: [] });

    const llegada = router.navigateByUrl('/pantry');
    await new Promise((listo) => setTimeout(listo));
    for (const peticion of http.match(MIAS)) {
      if (respuesta) {
        peticion.flush(respuesta);
      } else {
        peticion.flush(null, { status: 500, statusText: 'Error' });
      }
    }
    await llegada;
    return router.url;
  }

  it('con una solicitud pendiente, a la sala de espera', async () => {
    expect(await entra([{ id: 's1', status: 'PENDING' }])).toBe('/onboarding/pending');
  });

  it('si no se pudieron cargar, a donde se dice y se reintenta', async () => {
    expect(await entra(null)).toBe('/onboarding/pending');
  });

  it('sin ninguna, a la bienvenida', async () => {
    expect(await entra([])).toBe('/onboarding');
  });
});
