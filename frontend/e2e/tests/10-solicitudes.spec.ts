import { expect, test } from '../support/fixtures';
import { expulsar, pedirIngreso, seedBaseFixture } from '../support/seed';
import type { SeedFixture } from '../support/seed';

/** Sin ningún hogar: lo único que tiene es la solicitud que envió. */
const CARLA = { email: 'carla@e2e.cellier.test', displayName: 'Carla Vega' };
const MIAS = '**/api/v1/join-requests/mine';

/**
 * Flujo 10: lo que la web dice de una solicitud tiene que ser cierto ahora, no cuando se
 * respondió, y no saberlo no es lo mismo que no tener ninguna.
 */
test.describe('Solicitudes de ingreso', () => {
  let fixture: SeedFixture;

  test.beforeEach(async () => {
    fixture = await seedBaseFixture();
  });

  test('aceptada y después expulsada: no ofrece entrar', async ({ page, loginAs }) => {
    const { userId } = await pedirIngreso(fixture, CARLA, 'approve');
    await expulsar(fixture, userId);
    await loginAs(CARLA);

    await page.goto('/onboarding/pending');
    await expect(page.getByText('Aceptada')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Entrar a/ })).toHaveCount(0);
    await expect(page.getByText('Ya no perteneces a este hogar.')).toBeVisible();
  });

  test('expulsada con la pestaña abierta: al volver a mirar, tampoco', async ({ page, loginAs }) => {
    const { userId } = await pedirIngreso(fixture, CARLA, 'approve');
    await loginAs(CARLA);
    await page.goto('/onboarding/pending');
    await expect(page.getByRole('button', { name: /^Entrar a/ })).toBeVisible();

    await page.getByRole('link', { name: 'Crear o unirte a otro hogar' }).click();
    await expulsar(fixture, userId);
    // Navega dentro de la aplicación: el perfil que tiene en memoria aún incluye el hogar.
    await page.getByRole('link', { name: 'Ver tus solicitudes' }).click();
    await expect(page.getByText('Ya no perteneces a este hogar.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Entrar a/ })).toHaveCount(0);
  });

  for (const [nombre, cortar] of [
    ['responde 500', 500],
    ['no hay red', 0],
  ] as const) {
    test(`esperando respuesta, si ${nombre} lo dice y no manda a Empezar`, async ({ page, loginAs }) => {
      await pedirIngreso(fixture, CARLA);
      await loginAs(CARLA);
      await page.route(MIAS, (ruta) =>
        cortar === 0
          ? ruta.abort()
          : ruta.fulfill({ status: cortar, contentType: 'application/problem+json', body: '{}' }),
      );

      await page.goto('/');
      await expect(page.getByText('No pudimos cargar tus solicitudes')).toBeVisible();
      await expect(page).toHaveURL(/\/onboarding\/pending$/);
      await expect(page.getByText('Empecemos por tu hogar')).toHaveCount(0);
      await expect(page.getByText(/Todavía no has pedido/)).toHaveCount(0);

      await page.unroute(MIAS);
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await expect(page.getByText('Esperando respuesta')).toBeVisible();
      await expect(page.getByText(fixture.householdName)).toBeVisible();
    });
  }
});
