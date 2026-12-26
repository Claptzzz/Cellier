import { expect } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

/** Carga la página entera, así que la pestaña renueva: el access token vive en memoria. */
export async function abrirDespensa(page: Page): Promise<void> {
  await page.goto('/pantry');
  await expect(filaDeHuevos(page)).toBeVisible();
}

/** La fila sembrada, por su botón: el texto suelto podría estar también en otra parte. */
export function filaDeHuevos(page: Page) {
  return page.getByRole('button', { name: 'Ver Huevos', exact: true });
}

/**
 * Un enlace de la navegación. Solo el visible, porque el chasis monta la de escritorio y la de
 * móvil a la vez; sin `.first()`, para que dos visibles sean un fallo y no una elección al azar.
 */
export function enlace(page: Page, nombre: string) {
  return page.getByRole('link', { name: nombre, exact: true }).filter({ visible: true });
}

/**
 * Si la pestaña ya renovó desde ahora. No vale comparar el Bearer: el JWT lleva la hora en
 * segundos, y dos renovaciones en el mismo segundo dan un access token idéntico.
 */
export function vigilarRenovacion(page: Page): () => boolean {
  let renovado = false;
  page.on('response', (respuesta) => {
    renovado ||= respuesta.url().endsWith('/api/v1/auth/refresh') && respuesta.ok();
  });
  return () => renovado;
}

/** El 401 del servidor ante un access token caducado. */
export function rechazar(ruta: Route): Promise<void> {
  return ruta.fulfill({
    status: 401,
    contentType: 'application/problem+json',
    body: '{"status":401}',
  });
}
