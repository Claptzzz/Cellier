import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { installLocalStorage } from '../../../testing/local-storage';
import { OnboardingPage } from './onboarding-page';

describe('OnboardingPage: lo que dice de las solicitudes', () => {
  function enlace(responde: (http: HttpTestingController) => void): string | undefined {
    installLocalStorage();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(OnboardingPage);
    fixture.detectChanges();
    responde(TestBed.inject(HttpTestingController));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return el.querySelector('a[href="/onboarding/pending"]')?.textContent?.trim();
  }

  const MIAS = '/api/v1/join-requests/mine';

  it('si no se pudieron cargar, lo dice y lleva a donde se reintenta', () => {
    const texto = enlace((http) =>
      http.expectOne(MIAS).flush(null, { status: 500, statusText: 'Error' }),
    );
    expect(texto).toContain('No pudimos cargar tus solicitudes');
  });

  it('cargadas y sin ninguna, no enseña nada', () => {
    expect(enlace((http) => http.expectOne(MIAS).flush([]))).toBeUndefined();
  });
});
