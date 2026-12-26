import type { Page } from '@playwright/test';

import { expect, test } from '../support/fixtures';
import { SEED_USERS, pedirIngreso, seedBaseFixture, testLogin } from '../support/seed';
import type { SeedFixture, SeedUser } from '../support/seed';
import { abrirDespensa, enlace, filaDeHuevos, rechazar } from '../support/sesion';

const CARLA = { email: 'carla@e2e.cellier.test', displayName: 'Carla Vega' };
const DIEGO = { email: 'diego@e2e.cellier.test', displayName: 'Diego Paz' };

/**
 * Flujo 11: una persona cierra sesión y otra entra en la misma pestaña, sin recargarla. Nada de
 * la primera puede llegarle a la segunda.
 */
test.describe('Cambia la persona en la misma pestaña', () => {
  let semilla: SeedFixture;

  test.beforeEach(async () => {
    semilla = await seedBaseFixture();
  });

  test('las solicitudes de una no deciden adónde va la otra', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, CARLA);
    await loginAs(CARLA);
    await page.goto('/');
    await expect(page.getByText('Esperando respuesta')).toBeVisible();
    // Sin hogar no hay menú de cuenta: la sesión se cierra desde Ajustes.
    await irSinRecargar(page, '/settings');
    await cerrarSesion(page);

    await entrar(page, DIEGO);
    await expect(page.getByText('Empecemos por tu hogar')).toBeVisible();
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('y al revés: a quien espera respuesta no se le dice que empiece', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, CARLA);
    await loginAs(DIEGO);
    await page.goto('/');
    await expect(page.getByText('Empecemos por tu hogar')).toBeVisible();
    await irSinRecargar(page, '/settings');
    await cerrarSesion(page);

    await entrar(page, CARLA);
    await expect(page.getByText('Esperando respuesta')).toBeVisible();
  });

  test('la búsqueda de una no filtra la despensa de la otra', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, SEED_USERS.member, 'approve');
    await loginAs(SEED_USERS.admin);
    await abrirDespensa(page);
    await page.getByRole('searchbox').fill('leche');
    await expect(filaDeHuevos(page)).toHaveCount(0);
    await abrirCuenta(page, SEED_USERS.admin);
    await cerrarSesion(page);

    await entrar(page, SEED_USERS.member);
    await irSinRecargar(page, `/h/${semilla.householdId}/pantry`);
    await expect(filaDeHuevos(page)).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('');
  });

  test('se empieza por el hogar propio, no por el último que usó la otra', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, SEED_USERS.member, 'approve');
    await loginAs(SEED_USERS.member);
    await page.goto(`/h/${semilla.brunoHouseholdId}/home`);
    const deBruno = page.getByRole('button', { name: 'Cuenta de Bruno Soto' });
    await expect(deBruno).toBeVisible();
    await abrirCuenta(page, SEED_USERS.member);
    await cerrarSesion(page);

    // Ana usa la casa compartida, que también es de Bruno.
    await entrar(page, SEED_USERS.admin);
    await expect(page).toHaveURL(new RegExp(`/h/${semilla.householdId}/pantry$`));
    await expect(filaDeHuevos(page)).toBeVisible();
    await abrirCuenta(page, SEED_USERS.admin);
    await cerrarSesion(page);

    await entrar(page, SEED_USERS.member);
    await expect(page).toHaveURL(new RegExp(`/h/${semilla.brunoHouseholdId}/pantry$`));
  });

  test('tampoco cuando la sesión caduca en vez de cerrarse', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, SEED_USERS.member, 'approve');
    await loginAs(SEED_USERS.admin);
    await abrirDespensa(page);
    await page.getByRole('searchbox').fill('leche');
    await expect(filaDeHuevos(page)).toHaveCount(0);
    await prepararGoogle(page);
    await page.route('**/api/v1/auth/refresh', rechazar);
    await page.route('**/api/v1/households/**', rechazar);
    await enlace(page, 'Recetas').click();
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await page.unroute('**/api/v1/auth/refresh');
    await page.unroute('**/api/v1/households/**');

    await entrar(page, SEED_USERS.member);
    await irSinRecargar(page, `/h/${semilla.householdId}/pantry`);
    await expect(filaDeHuevos(page)).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('');
  });

  test('ni al eliminar la cuenta, y se dice que se eliminó', async ({ page, loginAs }) => {
    await pedirIngreso(semilla, CARLA);
    await loginAs(CARLA);
    await page.goto('/');
    await expect(page.getByText('Esperando respuesta')).toBeVisible();
    await irSinRecargar(page, '/settings');
    await prepararGoogle(page);
    await page.getByRole('button', { name: 'Eliminar cuenta' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('ELIMINAR');
    await page.getByRole('dialog').getByRole('button', { name: 'Sí, eliminar mi cuenta' }).click();
    await expect(page.getByText('Cuenta eliminada')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await entrar(page, DIEGO);
    await expect(page.getByText('Empecemos por tu hogar')).toBeVisible();
  });

  test('cerrar sesión justo después de un toque no lo pierde, y revoca la sesión', async ({
    page,
    loginAs,
    request,
  }) => {
    await loginAs(SEED_USERS.admin);
    await abrirDespensa(page);
    const token = await page.evaluate(() => localStorage.getItem('cellier.refreshToken'));
    await abrirCuenta(page, SEED_USERS.admin);
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    // Los dos en el mismo instante: el toque se envía 600 ms después.
    await page.evaluate(() => {
      const boton = (raiz: ParentNode, texto: RegExp) =>
        [...raiz.querySelectorAll('button')].find((b) =>
          texto.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
        );
      const fila = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes('Huevos'));
      boton(fila!, /^Quitar/)!.click();
      boton(document, /Cerrar sesión/)!.click();
    });
    await expect(page).toHaveURL(/\/login$/);

    await expect.poll(() => huevos(semilla)).toBe(5);
    const canje = await request.post('http://localhost:8080/api/v1/auth/refresh', {
      data: { refreshToken: token },
    });
    expect(canje.status()).toBe(401);
  });
});

async function abrirCuenta(page: Page, quien: SeedUser): Promise<void> {
  await page.getByRole('button', { name: `Cuenta de ${quien.displayName}` }).click();
}

async function cerrarSesion(page: Page): Promise<void> {
  await prepararGoogle(page);
  await page.getByRole('button', { name: 'Cerrar sesión' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** `page.goto` recargaría, y una recarga borra justo lo que se quiere comprobar. */
async function irSinRecargar(page: Page, ruta: string): Promise<void> {
  await page.evaluate((url) => {
    history.pushState(null, '', url);
    dispatchEvent(new PopStateEvent('popstate'));
  }, ruta);
  await expect(page).toHaveURL(new RegExp(`${ruta}$`));
}

/** El botón de Google, sin Google: el resto del inicio de sesión es el de verdad. */
async function prepararGoogle(page: Page): Promise<void> {
  await page.route('https://accounts.google.com/gsi/client*', (ruta) =>
    ruta.fulfill({
      contentType: 'text/javascript',
      body: `window.google = { accounts: { id: {
        initialize: (o) => { this.cb = o.callback; },
        renderButton: (host) => {
          const b = document.createElement('button');
          b.textContent = 'Google de prueba';
          b.onclick = () => this.cb({ credential: 'de-prueba' });
          host.append(b);
        },
      } } };`,
    }),
  );
}

async function entrar(page: Page, quien: SeedUser): Promise<void> {
  await page.route('**/api/v1/auth/google', async (ruta) =>
    ruta.fulfill({ json: await testLogin(quien) }),
  );
  await page.getByRole('button', { name: 'Google de prueba' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function huevos(semilla: SeedFixture): Promise<number> {
  const { accessToken } = await testLogin(SEED_USERS.admin);
  const respuesta = await fetch(
    `http://localhost:8080/api/v1/households/${semilla.householdId}/pantry/items`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const articulos = (await respuesta.json()) as { id: string; quantity: number }[];
  return articulos.find(({ id }) => id === semilla.products.huevos.pantryItemId)!.quantity;
}
