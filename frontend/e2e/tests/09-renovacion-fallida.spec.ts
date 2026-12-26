import type { Page } from '@playwright/test';

import { BACKEND_BASE_URL } from '../playwright.config';
import { REFRESH_TOKEN_STORAGE_KEY, expect, test } from '../support/fixtures';
import { SEED_USERS, seedBaseFixture, testLogin } from '../support/seed';
import type { SeedFixture } from '../support/seed';
import { abrirDespensa, enlace, filaDeHuevos, rechazar, vigilarRenovacion } from '../support/sesion';

/**
 * Flujo 9: renovar la sesión cuando algo va mal.
 *
 * El servidor escala a cero y tarda casi medio minuto en arrancar, así que un 502 al renovar
 * es un día normal, no una sesión caducada.
 */
test.describe('La renovación de la sesión no va bien', () => {
  let semilla: SeedFixture;

  test.beforeEach(async ({ loginAs }) => {
    semilla = await seedBaseFixture();
    await loginAs(SEED_USERS.admin);
  });

  test('un 502 al abrir la app lleva a reconectar, y reintentar entra sin iniciar sesión', async ({ page }) => {
    await fallarUnaRenovacion(page);

    await page.goto('/pantry');
    await expect(page.getByText('No pudimos conectar con el servidor')).toBeVisible();

    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(filaDeHuevos(page)).toBeVisible();
  });

  test('un 502 a mitad de uso no echa a nadie: la siguiente petición renueva', async ({ page }) => {
    await abrirDespensa(page);
    const haRenovado = vigilarRenovacion(page);
    await page.route('**/api/v1/households/**', (ruta) =>
      haRenovado() ? ruta.continue() : rechazar(ruta),
    );
    const caida = await fallarUnaRenovacion(page);

    await enlace(page, 'Recetas').click();
    await expect.poll(caida).toBe(true);
    await enlace(page, 'Plantillas').click();

    await expect(page.getByRole('link', { name: semilla.templateName })).toBeVisible();
    await expect(page).toHaveURL(/\/templates$/);
  });

  test('si en otra pestaña entró otra persona, lo pendiente no se registra a su nombre', async ({
    page,
    context,
  }) => {
    // Bruno es miembro de la misma casa: el servidor aceptaría su escritura.
    const tokenDeBruno = await brunoEntraEnLaCasa(semilla);
    await abrirDespensa(page);

    // En otra pestaña, Ana cierra sesión y entra Bruno.
    const otra = await context.newPage();
    await abrirDespensa(otra);
    await otra.getByRole('button', { name: 'Cuenta de Ana Rivas' }).click();
    // `/login` se recarga para no arrastrar nada de Ana.
    const recargada = otra.waitForEvent('load');
    await otra.getByRole('button', { name: 'Cerrar sesión' }).click();
    await recargada;
    await expect(otra).toHaveURL(/\/login/);
    await otra.evaluate(([clave, token]) => localStorage.setItem(clave, token), [
      REFRESH_TOKEN_STORAGE_KEY,
      tokenDeBruno,
    ] as const);

    // Caduca el access token de Ana y ella quita un huevo.
    const escrituras: string[] = [];
    const haRenovado = vigilarRenovacion(page);
    await page.route('**/api/v1/households/**', (ruta) => {
      if (ruta.request().method() !== 'GET') {
        escrituras.push(haRenovado() ? 'tras renovar' : 'con el token de Ana');
      }
      return haRenovado() ? ruta.continue() : rechazar(ruta);
    });
    await page
      .locator('article', { hasText: 'Huevos' })
      .getByRole('button', { name: /^Quitar/ })
      .click();

    // La página vuelve a arrancar con la sesión de Bruno.
    await expect(page.getByRole('button', { name: 'Cuenta de Bruno Soto' })).toBeVisible();
    expect(escrituras).toEqual(['con el token de Ana']);
    expect(await huevosQueQuedan(semilla)).toBe(6);
  });
});

/** Responde 502 a la próxima renovación y deja pasar las demás. */
async function fallarUnaRenovacion(page: Page): Promise<() => boolean> {
  let fallada = false;
  await page.route('**/api/v1/auth/refresh', (ruta) => {
    if (fallada) {
      return ruta.continue();
    }
    fallada = true;
    return ruta.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' });
  });
  return () => fallada;
}

async function brunoEntraEnLaCasa(semilla: SeedFixture): Promise<string> {
  const bruno = await testLogin(SEED_USERS.member);
  const ana = await testLogin(SEED_USERS.admin);
  const solicitud = await api('POST', '/join-requests', bruno.accessToken, { joinCode: semilla.joinCode });
  await api(
    'POST',
    `/households/${semilla.householdId}/join-requests/${solicitud.id}:approve`,
    ana.accessToken,
  );
  return bruno.refreshToken;
}

async function huevosQueQuedan(semilla: SeedFixture): Promise<number> {
  const ana = await testLogin(SEED_USERS.admin);
  const articulos = await api('GET', `/households/${semilla.householdId}/pantry/items`, ana.accessToken);
  return articulos.find(
    (articulo: { id: string }) => articulo.id === semilla.products.huevos.pantryItemId,
  ).quantity;
}

async function api(metodo: string, ruta: string, token: string, cuerpo?: unknown): Promise<any> {
  const respuesta = await fetch(`${BACKEND_BASE_URL}/api/v1${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  if (!respuesta.ok) {
    throw new Error(`${metodo} ${ruta} respondió ${respuesta.status}: ${await respuesta.text()}`);
  }
  return respuesta.json();
}
