import type { BrowserContext, Page, Request, Route } from '@playwright/test';

import { BACKEND_BASE_URL } from '../playwright.config';
import { expect, test } from '../support/fixtures';
import { SEED_USERS, seedBaseFixture, testLogin } from '../support/seed';
import type { SeedFixture } from '../support/seed';

/**
 * Flujo 8: varias pestañas de la misma sesión renuevan sin cerrarla.
 *
 * El backend cierra TODAS las sesiones del usuario si ve dos veces el mismo refresh token, y
 * las pestañas comparten uno. Va en un navegador real porque jsdom no tiene ni varias
 * pestañas ni `navigator.locks`.
 */
test.describe('Varias pestañas de la misma sesión', () => {
  let semilla: SeedFixture;
  let tokenDelMovil: string;

  test.beforeEach(async ({ page, loginAs }) => {
    semilla = await seedBaseFixture();
    // Otro dispositivo de la misma persona: es quien paga si una pestaña reutiliza un token.
    tokenDelMovil = (await testLogin(SEED_USERS.admin)).refreshToken;
    await loginAs(SEED_USERS.admin);
    await abrirDespensa(page);
  });

  test('la pestaña que se quedó con el token viejo renueva con el vigente', async ({
    page,
    context,
  }) => {
    // Al abrirse, la segunda pestaña renueva: la primera recuerda un token ya canjeado.
    const segunda = await context.newPage();
    await abrirDespensa(segunda);

    await caducarYNavegar(page);
    await caducarYNavegar(segunda);

    await elMovilSigueDentro();
  });

  test('dos pestañas que renuevan a la vez lo hacen por turnos', async ({ page, context }) => {
    const segunda = await context.newPage();
    await abrirDespensa(segunda);

    const enviados: string[] = [];
    let enVuelo = 0;
    let maximoEnVuelo = 0;
    await context.route('**/api/v1/auth/refresh', async (ruta) => {
      enviados.push(tokenDe(ruta.request()));
      maximoEnVuelo = Math.max(maximoEnVuelo, ++enVuelo);
      // Se retiene la respuesta para que la otra pestaña tenga ocasión de colarse.
      await new Promise((resolve) => setTimeout(resolve, 500));
      const respuesta = await ruta.fetch();
      enVuelo--;
      await ruta.fulfill({ response: respuesta });
    });

    await Promise.all([caducarYNavegar(page), caducarYNavegar(segunda)]);

    expect(enviados).toHaveLength(2);
    expect(new Set(enviados).size, 'cada canje usa un token distinto').toBe(2);
    expect(maximoEnVuelo, 'nunca hay dos canjes a la vez').toBe(1);
    await elMovilSigueDentro();
  });

  test('tres 401 simultáneos en una pestaña renuevan una vez y se reintentan los tres', async ({
    page,
  }) => {
    const casa = `/api/v1/households/${semilla.householdId}`;
    const rutas = [casa, `${casa}/members`, `${casa}/join-requests`];
    await enlace(page, 'Hogar').click();
    const administrar = page.getByRole('link', { name: /Administrar el hogar/ });
    await expect(administrar).toBeVisible();

    const renovaciones = contarRenovaciones(page.context());
    const rechazadas: string[] = [];
    const reintentadas: string[] = [];
    const haRenovado = vigilarRenovacion(page);
    let soltar!: () => void;
    const lasTres = new Promise<void>((resolve) => (soltar = resolve));
    await page.route(
      (url) => rutas.includes(url.pathname),
      async (ruta) => {
        const ruta401 = new URL(ruta.request().url()).pathname;
        if (haRenovado()) {
          reintentadas.push(ruta401);
          return ruta.continue();
        }
        // Se retienen hasta tener las tres, para que los 401 lleguen juntos.
        if (rechazadas.push(ruta401) === rutas.length) {
          soltar();
        }
        await lasTres;
        return rechazar(ruta);
      },
    );

    // Esta pantalla pide el hogar, los miembros y las solicitudes a la vez.
    await administrar.click();
    await expect(
      page
        .getByText(SEED_USERS.admin.email)
        .or(page.getByText(SEED_USERS.admin.displayName))
        .first(),
    ).toBeVisible();

    // Sin repetidos: el contador de solicitudes del menú vuelve a pedir las suyas después.
    await expect.poll(() => [...new Set(reintentadas)].sort()).toEqual([...rutas].sort());
    expect([...rechazadas].sort()).toEqual([...rutas].sort());
    expect(renovaciones()).toBe(1);
    await elMovilSigueDentro();
  });

  test('sin navigator.locks sigue renovando con el token vigente', async ({ page, context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'locks', { value: undefined, configurable: true });
    });
    await abrirDespensa(page);
    const segunda = await context.newPage();
    await abrirDespensa(segunda);
    expect(await page.evaluate(() => navigator.locks === undefined)).toBe(true);

    await caducarYNavegar(page);
    await caducarYNavegar(segunda);

    await elMovilSigueDentro();
  });

  async function elMovilSigueDentro(): Promise<void> {
    const respuesta = await fetch(`${BACKEND_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokenDelMovil }),
    });
    expect(respuesta.status, 'la sesión del otro dispositivo sigue viva').toBe(200);
  }
});

/** Carga la página entera, así que la pestaña renueva: el access token vive en memoria. */
async function abrirDespensa(page: Page): Promise<void> {
  await page.goto('/pantry');
  await expect(page.getByText('Huevos').first()).toBeVisible();
}

function enlace(page: Page, nombre: string) {
  return page.getByRole('link', { name: nombre, exact: true }).filter({ visible: true }).first();
}

function tokenDe(peticion: Request): string {
  return (peticion.postDataJSON() as { refreshToken: string }).refreshToken;
}

/**
 * Rechaza el access token actual, como haría el servidor a los 15 minutos, y navega: la
 * pestaña tiene que renovar y acabar viendo las recetas.
 */
async function caducarYNavegar(page: Page): Promise<void> {
  const haRenovado = vigilarRenovacion(page);
  await page.route('**/api/v1/households/*/recipes*', (ruta) =>
    haRenovado() ? ruta.continue() : rechazar(ruta),
  );
  await enlace(page, 'Recetas').click();
  await expect(page.getByText('Tortilla de huevo').first()).toBeVisible();
}

/**
 * Si la pestaña ya renovó desde ahora. No vale comparar el Bearer: el JWT lleva la hora en
 * segundos, y dos renovaciones en el mismo segundo dan un access token idéntico.
 */
function vigilarRenovacion(page: Page): () => boolean {
  let renovado = false;
  page.on('response', (respuesta) => {
    renovado ||= respuesta.url().endsWith('/api/v1/auth/refresh') && respuesta.ok();
  });
  return () => renovado;
}

/** El 401 del servidor ante un access token caducado. */
function rechazar(ruta: Route): Promise<void> {
  return ruta.fulfill({
    status: 401,
    contentType: 'application/problem+json',
    body: '{"status":401}',
  });
}

function contarRenovaciones(context: BrowserContext): () => number {
  let total = 0;
  context.on('request', (peticion) => {
    if (peticion.url().endsWith('/api/v1/auth/refresh')) {
      total++;
    }
  });
  return () => total;
}
