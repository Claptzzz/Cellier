/**
 * Capturas de verificación del shell y del sistema de diseño.
 * Uso: node scripts/shots.mjs http://localhost:4200
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] ?? 'http://localhost:4200';
// fileURLToPath, no `.pathname` a secas: en Windows el pathname crudo de un file:// lleva
// una barra inicial delante de la letra de unidad ("/C:/Users/..."), y pasarlo tal cual a
// fs duplicaba la unidad ("C:\C:\Users\..."). fileURLToPath es la conversión correcta en
// las tres plataformas; sync-environment.mjs ya lo usa así.
const OUT = fileURLToPath(new URL('../../docs/ui-shots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

// ---- Frescura: que lo servido sea lo que hay en disco ------------------------
// `ng serve` en modo vigilancia se queda sirviendo la ultima compilacion buena cuando una
// posterior falla. El error va a SU consola; la aplicacion responde con normalidad y esto
// capturaba tan feliz una version que ya no era la del codigo. Paso tres veces, y una de
// ellas costo una hora revisando capturas de un arreglo que si funcionaba.
//
// No basta con mirar: hay que obligar al servidor a demostrar que puede recompilar. Se
// regenera el fichero de entorno —que lleva la huella del arbol de fuentes—, y se espera a
// que la pagina anuncie esa misma huella en <html data-build>. Si el servidor no puede
// llegar hasta ahi, lo que sirve no es lo que hay en disco, y ninguna captura vale.
async function comprobarFrescura(browser) {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  execFileSync(process.execPath, [raiz + 'scripts/sync-environment.mjs'], { stdio: 'pipe' });
  const enDisco = /buildStamp: "([^"]+)"/.exec(
    readFileSync(raiz + 'src/environments/environment.development.ts', 'utf8'))?.[1];
  if (!enDisco) {
    throw new Error('sync-environment no dejo buildStamp en environment.development.ts');
  }

  const context = await browser.newContext();
  const page = await context.newPage();
  const limite = Date.now() + 40_000;
  let servido = null;
  let overlay = false;
  while (Date.now() < limite) {
    await page.goto(BASE + '/login', { waitUntil: 'commit' });
    await page.waitForTimeout(1200);
    ({ servido, overlay } = await page.evaluate(() => ({
      servido: document.documentElement.dataset.build ?? null,
      overlay: !!document.querySelector('vite-error-overlay'),
    })));
    if (servido === enDisco && !overlay) break;
    await page.waitForTimeout(1500);
  }
  await context.close();

  if (overlay) {
    throw new Error(
      'El servidor de desarrollo tiene un error de compilacion (<vite-error-overlay> en el ' +
      'DOM): esta sirviendo la compilacion anterior. Mira su consola y arregla eso antes de capturar.');
  }
  if (servido !== enDisco) {
    throw new Error(
      `Lo servido no es lo que hay en disco: la pagina anuncia ${servido ?? 'nada'} y el ` +
      `arbol de fuentes es ${enDisco}. El servidor no ha conseguido recompilar en 40s. ` +
      'Reinicia `ng serve` y vuelve a lanzar esto: las capturas de un bundle viejo no valen nada.');
  }
  console.error(`Frescura OK: servido y disco coinciden en ${enDisco}.`);
}

// 188 es 375 al 200% de zoom: el navegador HALVA el viewport CSS.
// Se emula reduciendo el viewport, no con body{zoom:2}, que escala el render y arrastra
// redondeo subpixel sin reproducir el reflow real.
const VIEWPORTS = {
  '188': { width: 188, height: 812 },
  '375': { width: 375, height: 812 },
  '1440': { width: 1440, height: 900 },
};
const THEMES = ['light', 'dark'];
// El hogar vive en la URL desde el Incremento 3, asi que las rutas de seccion
// llevan su id. `/pantry` sigue existiendo como redireccion desde las URLs
// antiguas, pero aqui se apunta al destino real para no capturar un rebote.
const HOUSEHOLD_ID = '8c2b7e14-9a3d-4f60-b1c5-0d7e2a6f4b98';

const PAGES = [
  { slug: 'login', path: '/login', auth: false },
  { slug: 'shell-pantry', path: `/h/${HOUSEHOLD_ID}/pantry`, auth: true },
  { slug: 'dev-ui', path: '/dev/ui', auth: true },
];

const PROFILE = {
  id: '3f1c9a2e-5b7d-4a10-9c88-2f0e6b4d1a73',
  email: 'ana.rivas@gmail.com',
  displayName: 'Ana Rivas',
  avatarUrl: null,
  locale: 'es-CL',
  themePreference: 'SYSTEM',
  createdAt: '2026-08-24T20:15:30Z',
  // El perfil trae los hogares del usuario. Sin ellos el guard mandaria a
  // /onboarding y las capturas del chasis saldrian de la pantalla equivocada.
  households: [
    { id: HOUSEHOLD_ID, name: 'Casa Rivas', role: 'ADMIN', memberCount: 4 },
    { id: 'b41d0f77-6c58-4e92-8a03-5fd91c2e7a64', name: 'Depa Ñuñoa', role: 'MEMBER', memberCount: 2 },
  ],
};

const browser = await chromium.launch();
await comprobarFrescura(browser);
const results = [];

// Cuantos pixeles se salen de la pantalla. `scrollWidth` no basta: lo que se sale por la
// izquierda, o dentro de un dialogo que recorta, no ensancha la pagina y daba 0 con botones
// cortados. Por eso se mira tambien cada elemento. Al 200% de zoom cuenta ademas como salido
// el texto que acaba en puntos suspensivos: ahi quedan una o dos letras.
async function medirDesborde(page) {
  const { px, detalle } = await page.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    let px = Math.max(0, document.documentElement.scrollWidth - ancho);
    const detalle = [];
    const anotar = (el, fuera) => {
      px = Math.max(px, Math.ceil(fuera));
      detalle.push(`${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 30)}" ${Math.ceil(fuera)}px`);
    };
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !el.checkVisibility()) continue;
      const fuera = Math.max(r.right - ancho, -r.left);
      // Un pixel de margen para el redondeo de subpixeles.
      if (fuera > 1) anotar(el, fuera);
      else if (ancho < 256 && getComputedStyle(el).textOverflow === 'ellipsis'
        && el.scrollWidth > el.clientWidth + 1 && r.width > 1) {
        anotar(el, el.scrollWidth - el.clientWidth);
      }
    }
    return { px, detalle: detalle.slice(-3) };
  });
  if (px) console.error(`  fuera de pantalla en ${page.url()}: ${detalle.join(' · ')}`);
  return px;
}

async function makePage(width, height, theme) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: theme,
  });
  const page = await context.newPage();

  // Nada de red real: el backend se simula y GIS se bloquea para que las
  // capturas sean deterministas.
  // Catch-all primero: una llamada sin simular llega al backend real, tumba la sesion y la
  // captura acaba en /login pareciendo un fallo del producto.
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/api/v1/me', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PROFILE) }));
  // GIS se deja pasar: queremos ver el botón real que renderiza Google.

  await page.addInitScript((t) => {
    localStorage.setItem('cellier.theme', t);
  }, theme);

  return { context, page };
}

for (const target of PAGES) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const { context, page } = await makePage(vp.width, vp.height, theme);
      if (target.auth) {
        await page.addInitScript(() => localStorage.setItem('cellier.refreshToken', 'shot-token'));
      }
      await page.goto(BASE + target.path, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);

      const name = `${target.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '1440' ? false : true });

      // Comprobación de desbordamiento horizontal en cada combinación.
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow });
      await context.close();
    }
  }
}

// ---- Banda de nivel: color, gris y deuteranopía -----------------------------
const DEUTER = `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0">
<filter id="deuter"><feColorMatrix type="matrix" values="
 0.625 0.375 0 0 0
 0.70  0.30  0 0 0
 0     0.30  0.70 0 0
 0 0 0 1 0"/></filter></svg>`;

for (const theme of THEMES) {
  for (const mode of ['color', 'grayscale', 'deuteranopia']) {
    const { context, page } = await makePage(560, 460, theme);
    await page.addInitScript(() => localStorage.setItem('cellier.refreshToken', 'shot-token'));
    await page.goto(BASE + '/dev/ui', { waitUntil: 'networkidle' });

    const section = page.locator('section').filter({ hasText: 'Banda de nivel' }).first();
    await section.scrollIntoViewIfNeeded();

    if (mode !== 'color') {
      await page.evaluate((m) => {
        if (m === 'grayscale') {
          document.body.style.filter = 'grayscale(1)';
        } else {
          const holder = document.createElement('div');
          holder.innerHTML = "<svg xmlns='http://www.w3.org/2000/svg' style='position:absolute;width:0;height:0'><filter id='deuter'><feColorMatrix type='matrix' values='0.625 0.375 0 0 0 0.70 0.30 0 0 0 0 0.30 0.70 0 0 0 0 0 1 0'/></filter></svg>";
          document.body.appendChild(holder);
          document.body.style.filter = 'url(#deuter)';
        }
      }, mode);
    }
    await page.waitForTimeout(300);

    const name = `band-${mode}-${theme}.png`;
    await section.screenshot({ path: OUT + name });
    // Estas dos familias empujaban solo { name }: quedaban FUERA de la puerta de salida,
    // que filtra por overflowPx y problemas. Y son precisamente las capturas de
    // accesibilidad de color, o sea las que menos se miran con atencion.
    const overflow = await medirDesborde(page);
    const problemas = [];
    const alto = await section.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    if (!alto) problemas.push('la seccion de la banda de nivel no se pinto');
    results.push({ name, overflowPx: overflow, problemas });
    await context.close();
  }
}

// ---- Onboarding: los dos caminos, el codigo recien creado y la sala de espera ----
// Cada pantalla necesita un backend distinto, asi que no encajan en el bucle de PAGES.
const SIN_HOGARES = { ...PROFILE, households: [] };
const CREADO = {
  id: HOUSEHOLD_ID, name: 'Casa Rivas', joinCode: 'K7M2QP9X',
  role: 'ADMIN', memberCount: 1, createdAt: '2026-09-04T09:15:02Z',
};
const MIS_SOLICITUDES = [
  { id: 's1', householdId: HOUSEHOLD_ID, householdName: 'Casa Rivas',
    status: 'PENDING', requestedAt: '2026-09-06T09:15:02Z', resolvedAt: null },
  { id: 's2', householdId: 'b41d0f77-6c58-4e92-8a03-5fd91c2e7a64', householdName: 'Depa \u00d1u\u00f1oa',
    status: 'APPROVED', requestedAt: '2026-09-02T18:40:00Z', resolvedAt: '2026-09-03T08:12:00Z' },
  { id: 's3', householdId: 'c72e1a55-1111-4a22-9b33-4c5d6e7f8090', householdName: 'Casa de la playa',
    status: 'REJECTED', requestedAt: '2026-08-28T20:41:17Z', resolvedAt: '2026-08-29T08:03:55Z' },
  // Aceptada y despues expulsada: el hogar no esta en el perfil.
  { id: 's4', householdId: 'd83f2b66-2222-4b33-8c44-5d6e7f809112', householdName: 'Casa Soto',
    status: 'APPROVED', requestedAt: '2026-08-20T20:41:17Z', resolvedAt: '2026-08-21T08:03:55Z' },
];
const CON_DEPA = { ...PROFILE, households: [
  { id: 'b41d0f77-6c58-4e92-8a03-5fd91c2e7a64', name: 'Depa \u00d1u\u00f1oa', role: 'MEMBER', memberCount: 2 }] };

const json = (body) => (r) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const ONBOARDING = [
  { slug: 'onboarding', path: '/onboarding', perfil: SIN_HOGARES,
    rutas: [['**/api/v1/join-requests/mine', json([])]] },
  {
    slug: 'onboarding-created', path: '/onboarding', perfil: SIN_HOGARES,
    rutas: [
      ['**/api/v1/join-requests/mine', json([])],
      ['**/api/v1/households', (r) => (r.request().method() === 'POST' ? json(CREADO)(r) : json([])(r))],
    ],
    // El codigo solo aparece despues de crear: hay que crear.
    async interactuar(page) {
      await page.getByLabel('Nombre del hogar').fill('Casa Rivas');
      await page.getByRole('button', { name: 'Crear hogar' }).click();
      await page.getByText('K7M2QP9X').waitFor({ timeout: 5000 });
    },
  },
  {
    // Con navigator.share disponible. Chromium de escritorio NO lo expone, asi que sin
    // este caso la rama de compartir no se veria en ninguna captura.
    slug: 'onboarding-created-share', path: '/onboarding', perfil: SIN_HOGARES,
    conShare: true,
    rutas: [
      ['**/api/v1/join-requests/mine', json([])],
      ['**/api/v1/households', (r) => (r.request().method() === 'POST' ? json(CREADO)(r) : json([])(r))],
    ],
    async interactuar(page) {
      await page.getByLabel('Nombre del hogar').fill('Casa Rivas');
      await page.getByRole('button', { name: 'Crear hogar' }).click();
      await page.getByText('K7M2QP9X').waitFor({ timeout: 5000 });
    },
  },
  { slug: 'onboarding-pending', path: '/onboarding/pending', perfil: CON_DEPA,
    rutas: [['**/api/v1/join-requests/mine', json(MIS_SOLICITUDES)]] },
  { slug: 'onboarding-pending-failed', path: '/onboarding/pending', perfil: SIN_HOGARES,
    rutas: [['**/api/v1/join-requests/mine', (r) => r.abort()]] },
  { slug: 'onboarding-requests-failed', path: '/onboarding', perfil: SIN_HOGARES,
    rutas: [['**/api/v1/join-requests/mine', (r) => r.abort()]] },
  { slug: 'onboarding-pending-empty', path: '/onboarding/pending', perfil: SIN_HOGARES,
    rutas: [['**/api/v1/join-requests/mine', json([])]] },
  {
    slug: 'onboarding-pending-loading', path: '/onboarding/pending', perfil: SIN_HOGARES,
    // Respuesta que no llega dentro de la ventana de captura: asi se fotografia el
    // esqueleto, que es lo que ve alguien con una conexion lenta.
    rutas: [['**/api/v1/join-requests/mine', () => {}]],
    esperaMs: 900,
  },
];

// ---- Selector de hogar y distintivo de pendientes ----
const CON_PENDIENTES = [
  { id: 'r1', userId: 'u9', displayName: 'Camila Soto', email: 'camila@example.com',
    avatarUrl: null, status: 'PENDING', requestedAt: '2026-09-06T09:15:02Z',
    resolvedAt: null, resolvedByUserId: null },
  { id: 'r2', userId: 'u8', displayName: 'Diego Paz', email: 'diego@example.com',
    avatarUrl: null, status: 'PENDING', requestedAt: '2026-09-05T18:02:00Z',
    resolvedAt: null, resolvedByUserId: null },
];

for (const abierto of [false, true]) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const page = await context.newPage();
      // Catch-all primero: una llamada sin simular llega al backend real, tumba la
      // sesion y la captura acaba en /login pareciendo un fallo del producto.
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      await page.route('**/api/v1/**/join-requests**', json(CON_PENDIENTES));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/pantry`, { waitUntil: 'commit' });
      await page.waitForTimeout(900);
      // Estas dos comprobaciones LANZABAN, y una excepcion aqui aborta el script entero:
      // un fallo en la captura 21 escondia las 171 siguientes. Ahora se acumulan como
      // todas las demas, el recorrido termina y el informe sale completo.
      const problemas = [];
      if (abierto) {
        // El chasis monta DOS selectores (barra lateral y cabecera) y oculta uno por CSS
        // segun el ancho. Se comprueba que solo uno sea visible: si los dos lo fueran,
        // habria dos disparadores del mismo control en la misma pantalla.
        const disparadores = page.getByRole('button', { name: /Hogar activo/ });
        const visibles = await disparadores.evaluateAll(
          (nodos) => nodos.filter((n) => n.checkVisibility()).length);
        if (visibles !== 1) {
          problemas.push(`se esperaba 1 selector visible y hay ${visibles}`);
        }

        if (visibles > 0) {
          await disparadores.filter({ visible: true }).first().click();
          await page.waitForTimeout(600);

          // Comprobacion explicita en vez de esperar por un selector: el chasis monta los
          // dos contenedores y solo uno se muestra, asi que lo que importa es que haya
          // exactamente UN panel visible, no que exista alguno.
          const panelesVisibles = await page.evaluate(() =>
            [...document.querySelectorAll('.ui-menu-panel, dialog.ui-sheet')]
              .filter((n) => n.checkVisibility()).length);
          if (panelesVisibles !== 1) {
            problemas.push(`se esperaba 1 panel visible y hay ${panelesVisibles}`);
          }
        }
      }

      const name = `switcher-${abierto ? 'open' : 'closed'}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, problemas });
      await context.close();
    }
  }
}

for (const target of ONBOARDING) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const page = await context.newPage();
      // Catch-all primero: una llamada sin simular llega al backend real, tumba la
      // sesion y la captura acaba en /login pareciendo un fallo del producto.
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(target.perfil));
      for (const [patron, handler] of target.rutas ?? []) {
        await page.route(patron, handler);
      }
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);
      if (target.conShare) {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'share', { value: async () => {}, configurable: true });
        });
      }

      await page.goto(BASE + target.path, { waitUntil: 'commit' });
      await page.waitForTimeout(target.esperaMs ?? 800);
      if (target.interactuar) await target.interactuar(page);
      await page.waitForTimeout(250);

      const name = `${target.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow });
      await context.close();
    }
  }
}

// ---- Administrar el hogar ----
const MIEMBROS = [
  { userId: 'u0', displayName: 'Ana Rivas', email: 'ana.rivas@gmail.com', avatarUrl: null,
    role: 'ADMIN', joinedAt: '2026-08-24T20:15:30Z' },
  { userId: 'u1', displayName: 'Camila Soto', email: 'camila.soto@gmail.com', avatarUrl: null,
    role: 'MEMBER', joinedAt: '2026-09-01T10:00:00Z' },
  { userId: 'u2', displayName: 'Diego Paz', email: 'diego.paz@gmail.com', avatarUrl: null,
    role: 'ADMIN', joinedAt: '2026-09-02T11:30:00Z' },
];
const SOLICITUDES = [
  { id: 'r1', userId: 'u9', displayName: 'Camila Soto', email: 'camila.otra@gmail.com',
    avatarUrl: null, status: 'PENDING', requestedAt: '2026-09-06T09:15:02Z',
    resolvedAt: null, resolvedByUserId: null },
  { id: 'r2', userId: 'u8', displayName: 'Diego Paz', email: 'diego.otro@gmail.com',
    avatarUrl: null, status: 'PENDING', requestedAt: '2026-09-05T18:02:00Z',
    resolvedAt: null, resolvedByUserId: null },
];
const DETALLE = {
  id: HOUSEHOLD_ID, name: 'Casa Rivas', joinCode: 'K7M2QP9X',
  role: 'ADMIN', memberCount: 3, createdAt: '2026-09-01T10:00:00Z',
};
const PERFIL_ADMIN = {
  ...PROFILE,
  id: 'u0',
  // El recuento del perfil tiene que cuadrar con la lista que devuelve el mock: una
  // captura que dice "4 miembros" sobre una lista de 3 se contradice sola.
  households: PROFILE.households.map((h) =>
    h.id === HOUSEHOLD_ID ? { ...h, memberCount: 3 } : h),
};

const MANAGE = [
  { slug: 'manage', miembros: MIEMBROS, solicitudes: SOLICITUDES },
  {
    // Hogar recien creado: sin solicitudes y con una sola persona dentro.
    slug: 'manage-empty', miembros: [MIEMBROS[0]], solicitudes: [],
  },
  {
    slug: 'manage-confirm', miembros: MIEMBROS, solicitudes: SOLICITUDES,
    async interactuar(page) {
      await page.getByRole('button', { name: 'Acciones sobre Camila Soto' }).click();
      await page.getByRole('button', { name: 'Expulsar del hogar' }).click();
      await page.getByText('Expulsar a Camila Soto del hogar').waitFor({ timeout: 5000 });
    },
  },
  {
    // El unico administrador: acciones deshabilitadas y el motivo a la vista.
    slug: 'manage-last-admin', miembros: [MIEMBROS[0], MIEMBROS[1]], solicitudes: [],
    async interactuar(page) {
      await page.getByRole('button', { name: 'Acciones sobre Ana Rivas' }).click();
      await page.getByText('conservar al menos un administrador').waitFor({ timeout: 5000 });
    },
  },
  { slug: 'manage-loading', miembros: null, solicitudes: null, esperaMs: 400 },
];

// ---- Pantalla del hogar y menu de cuenta ----
// Ambas cierran agujeros de navegacion: la primera es el camino a la gestion, la segunda
// es el unico acceso a Ajustes en movil y el unico a cerrar sesion en cualquier ancho.
for (const caso of ['home', 'account-menu']) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const page = await context.newPage();
      // Catch-all primero: una llamada sin simular llega al backend real, tumba la
      // sesion y la captura acaba en /login pareciendo un fallo del producto.
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PERFIL_ADMIN));
      await page.route('**/api/v1/households/*/members', json(MIEMBROS));
      await page.route('**/api/v1/**/join-requests**', json(SOLICITUDES));
      await page.route(`**/api/v1/households/${HOUSEHOLD_ID}`, json(DETALLE));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/home`, { waitUntil: 'commit' });
      await page.waitForTimeout(1100);
      if (caso === 'account-menu') {
        await page.getByRole('button', { name: /Cuenta de/ }).filter({ visible: true }).click();
        await page.waitForTimeout(500);
      }

      const name = `${caso}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && caso === 'home' });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow });
      await context.close();
    }
  }
}

for (const target of MANAGE) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const page = await context.newPage();
      // Catch-all primero: una llamada sin simular llega al backend real, tumba la
      // sesion y la captura acaba en /login pareciendo un fallo del producto.
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PERFIL_ADMIN));
      const colgada = () => {};
      await page.route('**/api/v1/households/*/members', target.miembros ? json(target.miembros) : colgada);
      await page.route('**/api/v1/**/join-requests**', target.solicitudes ? json(target.solicitudes) : colgada);
      await page.route(`**/api/v1/households/${HOUSEHOLD_ID}`, target.miembros ? json(DETALLE) : colgada);
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/manage`, { waitUntil: 'commit' });
      await page.waitForTimeout(target.esperaMs ?? 1100);
      if (target.interactuar) await target.interactuar(page);
      await page.waitForTimeout(350);

      const name = `${target.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !target.interactuar });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow });
      await context.close();
    }
  }
}


// ---- Despensa ---------------------------------------------------------------
// Los cuatro estados que comparten hueco no se pueden confundir entre si, asi que
// cada uno tiene su captura: con datos, vacia de verdad, cargando, y sin resultados.
// Las fechas se calculan contra el dia en que se corre el script; fijarlas a mano
// haria que "vence en 2 dias" fuera mentira manana.
const enDias = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

const producto = (name, unit, category) => ({ id: `p-${name}`, name, unit, category });

const DESPENSA = [
  { id: 'i1', product: producto('Huevos', 'UNIT', 'Nevera'), quantity: 4, parLevel: 12,
    expiresAt: enDias(2), version: 3 },
  { id: 'i2', product: producto('Leche entera', 'L', 'Nevera'), quantity: 0.5, parLevel: 2,
    expiresAt: enDias(-1), version: 7 },
  { id: 'i3', product: producto('Lechuga', 'UNIT', 'Nevera'), quantity: 2, parLevel: null, version: 1 },
  { id: 'i4', product: producto('Salsa de tomate', 'ML', 'Despensa'), quantity: 690, parLevel: 1000,
    expiresAt: enDias(170), version: 2 },
  { id: 'i5', product: producto('Aceite de oliva extra virgen', 'ML', 'Despensa'), quantity: 250,
    parLevel: 1000, version: 4 },
  { id: 'i6', product: producto('Arroz grano largo', 'G', 'Despensa'), quantity: 1500, parLevel: 2000,
    version: 1 },
  // Los dos extremos del significado tienen que estar en la misma captura: este esta LLENO
  // (cantidad = objetivo) y la lechuga no tiene objetivo. En gris deben poder separarse.
  { id: 'i9', product: producto('Café en grano', 'G', 'Despensa'), quantity: 340, parLevel: 340,
    version: 6 },
  { id: 'i7', product: producto('Pan de molde', 'UNIT', 'Despensa'), quantity: 0, parLevel: 1, version: 9 },
  { id: 'i8', product: producto('Palta', 'UNIT', 'Nevera'), quantity: 0, parLevel: null, version: 5 },
];

const ESCENAS_DESPENSA = [
  { slug: 'despensa-lista', items: DESPENSA },
  { slug: 'despensa-vacia', items: [] },
  { slug: 'despensa-cargando', colgar: true, esperaMs: 700 },
  {
    slug: 'despensa-sin-resultados',
    items: DESPENSA,
    // La busqueda no encaja con nada: la lista queda vacia a proposito.
    filasEsperadas: 0,
    async interactuar(page) {
      // Al buscar, la respuesta pasa a vacia: es el estado "no encaja nada", que tiene
      // salida propia y no debe parecerse a la despensa vacia.
      await page.route('**/api/v1/households/*/pantry/items**', json([]));
      await page.getByLabel(/Buscar en la despensa/).fill('quinoa');
      await page.waitForTimeout(600);
    },
  },
  {
    // El grupo del final, capturado a la altura a la que de verdad se lee: la captura
    // completa pinta la barra inferior a media pagina y tapa justo este titulo.
    slug: 'despensa-se-acabo',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
    },
  },
  {
    // El alta: hoja en movil, dialogo en escritorio. Se captura el formulario recien
    // abierto y, aparte, con el autocompletado desplegado.
    slug: 'despensa-agregar',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page, label) {
      const abrir = label === '375'
        ? page.getByRole('button', { name: 'Agregar producto', exact: true })
        : page.getByRole('button', { name: /Agregar producto/ });
      await abrir.first().click();
      await page.waitForTimeout(400);
    },
  },
  {
    slug: 'despensa-agregar-sugerencias',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page, label) {
      await page.route('**/api/v1/households/*/products**', json([
        { id: 'c1', name: 'Leche entera', unit: 'L', category: 'Nevera' },
        { id: 'c2', name: 'Leche de almendras', unit: 'L', category: 'Nevera' },
        { id: 'c3', name: 'Leche condensada', unit: 'ML', category: 'Despensa' },
      ]));
      const abrir = label === '375'
        ? page.getByRole('button', { name: 'Agregar producto', exact: true })
        : page.getByRole('button', { name: /Agregar producto/ });
      await abrir.first().click();
      await page.waitForTimeout(300);
      await page.locator('dialog[open] input').first().fill('leche');
      await page.waitForTimeout(600);
    },
  },
  {
    slug: 'despensa-agregar-nuevo',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page, label) {
      await page.route('**/api/v1/households/*/products**', json([]));
      const abrir = label === '375'
        ? page.getByRole('button', { name: 'Agregar producto', exact: true })
        : page.getByRole('button', { name: /Agregar producto/ });
      await abrir.first().click();
      await page.waitForTimeout(300);
      await page.locator('dialog[open] input').first().fill('Quinoa');
      await page.waitForTimeout(600);
    },
  },
  {
    // El detalle con su bitacora: el estado activo del panel, que es donde se ha roto
    // dos veces un componente de shared/ui sin que nadie lo viera.
    slug: 'despensa-detalle',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.route('**/api/v1/**/movements**', json({
        content: [
          { id: 'm1', type: 'CONSUMPTION', delta: -2, performedAt: '2026-09-13T18:30:00Z',
            performedByUserId: 'u2', performedByName: 'Bruno Soto' },
          { id: 'm2', type: 'ADJUSTMENT', delta: 1, performedAt: '2026-09-12T09:05:00Z',
            performedByUserId: 'u1', performedByName: 'Ana Rivas' },
          { id: 'm3', type: 'PURCHASE', delta: 12, performedAt: '2026-09-10T20:15:00Z',
            performedByUserId: 'u1', performedByName: 'Ana Rivas' },
        ],
        page: 0, size: 10, totalElements: 3, totalPages: 1,
      }));
      await page.getByRole('button', { name: 'Ver Huevos' }).click();
      await page.waitForTimeout(500);
    },
  },
  {
    slug: 'despensa-supermercado',
    items: DESPENSA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: /Llegué del súper/ }).click();
      await page.waitForTimeout(300);
      await page.locator('dialog[open] input').first().fill('lech');
      await page.waitForTimeout(250);
    },
  },
  {
    slug: 'despensa-supermercado-resumen',
    items: DESPENSA,
    // Registrar la compra de Huevos y Lechuga saca esas dos del grupo "se acabo".
    filasEsperadas: 7,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: /Llegué del súper/ }).click();
      await page.waitForTimeout(300);
      for (const nombre of ['Huevos', 'Lechuga']) {
        await page.locator('dialog[open] input').first().fill(nombre);
        await page.waitForTimeout(250);
        await page.locator('dialog[open] ul button').first().click();
        await page.waitForTimeout(200);
        await page.getByRole('button', { name: 'Sumar', exact: true }).click();
        await page.waitForTimeout(250);
      }
      await page.getByRole('button', { name: 'Terminar', exact: true }).click();
      await page.waitForTimeout(300);
    },
  },
  { slug: 'despensa-error', error: true },
];

for (const escena of ESCENAS_DESPENSA) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const page = await context.newPage();

      // Catch-all primero: cualquier /api sin simular respondia 401, el interceptor
      // cerraba la sesion y la captura acababa en /login pareciendo un fallo del producto.
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      if (escena.colgar) {
        await page.route('**/api/v1/households/*/pantry/items**', () => {});
      } else if (escena.error) {
        await page.route('**/api/v1/households/*/pantry/items**', (r) => r.fulfill({ status: 500 }));
      } else {
        await page.route('**/api/v1/households/*/pantry/items**', json(escena.items));
      }

      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/pantry`, { waitUntil: 'commit' });
      await page.waitForTimeout(escena.esperaMs ?? 1100);
      if (escena.interactuar) await escena.interactuar(page, label);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);

      // La banda de nivel y las areas tactiles se miden, no se miran.
      //
      // `altoFila` NO es un area tactil: una fila mide 87 o 149 px, asi que compararla
      // contra 44 habria pasado siempre. Lo que hay que medir son los controles, uno a uno.
      // El campo de busqueda mide 44 px exactos, o sea que el limite esta vivo: cualquier
      // recorte lo cruza.
      const geometria = await page.evaluate(() => {
        const MIN = parseInt(getComputedStyle(document.documentElement)
          .getPropertyValue('--touch-min'), 10);
        const SELECTOR = 'button, input, select, textarea, [role="switch"], [role="checkbox"]';
        const pequenos = [];
        for (const el of document.querySelectorAll(SELECTOR)) {
          if (!el.checkVisibility()) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.height >= MIN && r.width >= MIN) continue;
          const nombre = el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 24)
            ?? el.tagName;
          pequenos.push(`${nombre || el.tagName}: ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        const fila = document.querySelector('app-pantry-row article');
        const campo = document.querySelector('input[type="search"]');
        return {
          touchMin: MIN,
          pequenos,
          altoFila: fila ? Math.round(fila.getBoundingClientRect().height) : null,
          altoCampo: campo ? Math.round(campo.getBoundingClientRect().height) : null,
          filas: document.querySelectorAll('app-pantry-row').length,
        };
      });

      const problemas = [];
      if (!geometria.touchMin) problemas.push('no se pudo leer --touch-min');
      geometria.pequenos.forEach((p) =>
        problemas.push(`area tactil por debajo de ${geometria.touchMin}px -> ${p}`));
      // Lo que el fixture dice que tiene que haber: si el listado se queda corto, la
      // captura sale creible y el resto de la escena no comprueba nada.
      //
      // El numero esperado es de la ESCENA, no del fixture: una escena que busca o que
      // registra una compra cambia la lista a proposito. Comparar contra el fixture a
      // secas daba tres fallos falsos. Una escena que interactua y no declara cuantas
      // filas espera no se comprueba, y eso se dice en el informe en vez de callarse.
      const esperadas = escena.filasEsperadas ?? (escena.interactuar ? null : escena.items?.length);
      if (esperadas != null && geometria.filas !== esperadas) {
        problemas.push(`se esperaban ${esperadas} filas y hay ${geometria.filas}`);
      } else if (esperadas == null && escena.items?.length) {
        geometria.filasSinComprobar = geometria.filas;
      }
      results.push({ name, overflowPx: overflow, ...geometria, problemas });
      await context.close();
    }
  }
}


const DESPENSA_LARGO = DESPENSA.length;

// ---- La despensa sin color --------------------------------------------------
// El aviso de vencimiento no puede depender del tono: --warn y --danger tienen
// luminancias casi identicas, asi que en gris son el mismo gris. Lo que tiene que
// seguir separando "vence en 2 dias" de "vencio ayer" es el icono y el texto.
for (const theme of THEMES) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, colorScheme: theme,
  });
  const page = await context.newPage();
  await page.route('**/api/**', json([]));
  await page.route('**/api/v1/me', json(PROFILE));
  await page.route('**/api/v1/households/*/pantry/items**', json(DESPENSA));
  await page.addInitScript((t) => {
    localStorage.setItem('cellier.theme', t);
    localStorage.setItem('cellier.refreshToken', 'shot-token');
  }, theme);
  await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/pantry`, { waitUntil: 'commit' });
  await page.waitForTimeout(1100);
  await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
  await page.waitForTimeout(200);

  const name = `despensa-gris-375-${theme}.png`;
  await page.screenshot({ path: OUT + name, fullPage: true });
  // Lo que esta escena existe para garantizar: que en gris sigan distinguiendose las
  // filas y que el aviso de vencimiento siga teniendo icono, no solo color.
  const overflow = await medirDesborde(page);
  const gris = await page.evaluate(() => ({
    filas: document.querySelectorAll('app-pantry-row').length,
    iconos: document.querySelectorAll('app-pantry-row svg').length,
  }));
  const problemas = [];
  if (gris.filas !== DESPENSA_LARGO) problemas.push(`se esperaban ${DESPENSA_LARGO} filas y hay ${gris.filas}`);
  if (!gris.iconos) problemas.push('en gris no queda ningun icono: el estado dependeria del color');
  results.push({ name, overflowPx: overflow, ...gris, problemas });
  await context.close();
}


// ---- Toasts, que sólo existen cuando ocurren --------------------------------
// Un componente con estado activo no está verificado hasta que se captura EN ese
// estado. El toast-host en reposo es un contenedor vacío: lo que hay que mirar es
// el aviso encima de la pantalla, en los tres tonos y en los dos temas.
for (const [label, vp] of Object.entries(VIEWPORTS)) {
  for (const theme of THEMES) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
    });
    const page = await context.newPage();
    await page.route('**/api/**', json([]));
    await page.route('**/api/v1/me', json(PROFILE));
    await page.addInitScript((t) => {
      localStorage.setItem('cellier.theme', t);
      localStorage.setItem('cellier.refreshToken', 'shot-token');
    }, theme);
    await page.goto(`${BASE}/dev/ui`, { waitUntil: 'commit' });
    await page.waitForTimeout(1000);

    for (const nombre of ['Aviso correcto', 'Aviso de atención', 'Aviso de error']) {
      await page.getByRole('button', { name: nombre }).click();
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(300);

    const name = `toasts-${label}-${theme}.png`;
    await page.screenshot({ path: OUT + name });
    const overflow = await medirDesborde(page);
    // Antes contaba `[role="status"], [role="alert"]` en toda la pagina y daba 15: cada
    // ui-skeleton lleva role="status" y cada ui-input un role="alert". Un numero que
    // parecia una medicion. Los avisos se cuentan donde viven.
    const visibles = await page.locator('.toast-host > .toast').count();
    const problemas = [];
    if (visibles !== 3) problemas.push(`se pulsaron 3 avisos y hay ${visibles} visibles`);
    results.push({ name, overflowPx: overflow, avisos: visibles, problemas });
    await context.close();
  }
}


// ---- Plantillas -------------------------------------------------------------
const PLANTILLAS = [
  { id: 't1', name: 'Compra semanal', itemCount: 12, createdByName: 'Ana Rivas',
    createdAt: '2026-08-24T15:00:00Z', updatedAt: '2026-09-02T11:20:00Z' },
  { id: 't2', name: 'Asado del domingo', itemCount: 5, createdByName: 'Bruno Soto',
    createdAt: '2026-08-30T19:45:00Z', updatedAt: '2026-08-30T19:45:00Z' },
  { id: 't3', name: 'Despensa de emergencia', itemCount: 8,
    createdAt: '2026-07-11T10:00:00Z', updatedAt: '2026-07-11T10:00:00Z' },
];

const ESCENAS_PLANTILLAS = [
  { slug: 'plantillas-lista', datos: PLANTILLAS },
  { slug: 'plantillas-vacia', datos: [] },
  { slug: 'plantillas-cargando', colgar: true, esperaMs: 700 },
  {
    slug: 'plantillas-nueva',
    datos: PLANTILLAS,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: 'Nueva plantilla' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    slug: 'plantillas-acciones',
    datos: PLANTILLAS,
    sinPaginaEntera: true,
    async interactuar(page, label) {
      await page.getByRole('button', { name: /Acciones sobre Compra semanal/ }).first().click();
      await page.waitForTimeout(400);
      return medirAcciones(page, label);
    },
  },
];

/**
 * Un menu abierto en el sitio equivocado no desborda el documento, no oculta nada y no
 * tira ningun error: la captura lo retrata y nadie lo mira. Esta escena existia desde el
 * PR A y el fallo salia en ella. Lo que faltaba era esto: afirmar donde tiene que estar.
 *
 * En escritorio, panel anclado junto al disparador. En movil, hoja modal a ancho completo
 * con fondo atenuado y el resto inerte.
 */
async function medirAcciones(page, label) {
  const m = await page.evaluate(() => {
    const disparador = [...document.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Acciones sobre Compra semanal'));
    const panel = document.querySelector('.ui-menu-panel');
    const hoja = document.querySelector('dialog.ui-sheet[open]');
    const caja = (e) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom,
               left: r.left, right: r.right };
    };
    const flotante = panel ?? hoja?.querySelector('.ui-sheet-panel') ?? null;
    const r = flotante?.getBoundingClientRect();
    let enElCentro = null;
    if (r && r.width > 0) {
      const golpe = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      enElCentro = golpe === flotante ? 'el propio panel'
        : flotante.contains(golpe) ? 'dentro del panel'
        : 'TAPADO por ' + (golpe ? golpe.tagName + '.' + String(golpe.className).slice(0, 30) : 'nada');
    }
    // El primero VISIBLE: en 375 el enlace del sidebar de escritorio existe con caja de
    // 0x0, y medir sobre el hacia que la comprobacion se contestara sola.
    const debajo = [...document.querySelectorAll('aside a, nav[aria-label] a')]
      .find((a) => a.getBoundingClientRect().width > 0) ?? null;
    return {
      hayPanel: !!panel, hayHoja: !!hoja,
      panel: caja(flotante), disparador: caja(disparador),
      // `offsetParent` body significa que el panel perdio su bloque contenedor.
      anclaEsBody: panel ? (panel.offsetParent === document.body || !panel.offsetParent) : null,
      titulo: document.querySelector('.ui-menu-title')?.textContent?.trim()
        ?? hoja?.querySelector('h2')?.textContent?.trim() ?? null,
      navTapada: (() => {
        if (!debajo) return 'SIN NAVEGACION QUE COMPROBAR';
        const r = debajo.getBoundingClientRect();
        const golpe = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (golpe === null || golpe === debajo || debajo.contains(golpe)) {
          return 'ALCANZABLE: ' + debajo.textContent.trim().slice(0, 24);
        }
        if (golpe === hoja) return 'tapada por el ::backdrop';
        if (hoja?.contains(golpe)) return 'tapada por la hoja';
        return 'tapada por ' + golpe.tagName;
      })(),
      vp: { w: innerWidth, h: innerHeight },
    };
  });

  const fallos = [];
  const p = m.panel;
  if (!p) return ['no se abrio ningun panel'];

  if (m.titulo !== 'Compra semanal') {
    fallos.push(`el panel no se titula con la plantilla (titulo=${JSON.stringify(m.titulo)})`);
  }
  if (m.enElCentro?.startsWith('TAPADO')) fallos.push(`elementFromPoint en el centro: ${m.enElCentro}`);
  if (p.top < 0 || p.left < 0 || p.right > m.vp.w || p.bottom > m.vp.h) {
    fallos.push(`el panel se sale de vista: ${JSON.stringify(p)} en ${JSON.stringify(m.vp)}`);
  }

  if (label === '1440') {
    if (!m.hayPanel) fallos.push('en 1440 tiene que ser panel anclado, no hoja inferior');
    if (m.anclaEsBody) fallos.push('el panel no tiene ancestro posicionado: se ancla al viewport');
    if (p.w > 360) fallos.push(`el panel mide ${Math.round(p.w)}px de ancho: no esta anclado al disparador`);
    // Anclado significa junto al disparador, no en cualquier sitio de la pantalla.
    const d = m.disparador;
    if (d) {
      if (Math.abs(p.right - d.right) > 4) {
        fallos.push(`el panel no se alinea por la derecha con el disparador (${Math.round(p.right)} vs ${Math.round(d.right)})`);
      }
      const separacion = Math.min(Math.abs(p.top - d.bottom), Math.abs(d.top - p.bottom));
      if (separacion > 24) fallos.push(`el panel esta a ${Math.round(separacion)}px del disparador`);
    }
  } else {
    if (!m.hayHoja) fallos.push('en 375 tiene que ser hoja inferior modal');
    // Sin nada que comprobar la comprobacion no se omite: se reporta. Una hoja modal que
    // deja la navegacion pulsable y una sonda que no encuentra navegacion se parecen
    // demasiado si la segunda calla.
    if (!String(m.navTapada).startsWith('tapada')) {
      fallos.push(`la hoja modal no cubre la navegacion de debajo (${m.navTapada})`);
    }
  }
  return fallos;
}

for (const escena of ESCENAS_PLANTILLAS) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      // El patron va a la ruta de la API y NO a '**/templates**' a secas: eso tambien
      // casa con la navegacion a /h/:id/templates, y el documento se quedaba colgado.
      const RUTA_API = '**/api/v1/households/*/templates**';
      if (escena.colgar) {
        await page.route(RUTA_API, () => {});
      } else {
        await page.route(RUTA_API, json(escena.datos));
      }
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/templates`, { waitUntil: 'commit' });
      await page.waitForTimeout(escena.esperaMs ?? 1100);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}


// ---- Editor de plantilla ----------------------------------------------------
const DETALLE_PLANTILLA = {
  id: 't1', name: 'Compra semanal', createdByName: 'Ana Rivas',
  createdAt: '2026-08-24T15:00:00Z', updatedAt: '2026-09-02T11:20:00Z',
  items: [
    { id: 'i1', productId: 'p1', productName: 'Huevos', unit: 'UNIT', category: 'Frescos',
      desiredQuantity: 10 },
    { id: 'i2', productId: 'p2', productName: 'Leche entera', unit: 'L', category: 'Frescos',
      desiredQuantity: 2 },
    { id: 'i3', productId: 'p3', productName: 'Salsa de tomate', unit: 'ML', category: 'Despensa',
      desiredQuantity: 1000 },
    { id: 'i4', productId: 'p4', productName: 'Arroz grano largo', unit: 'G', category: 'Despensa',
      desiredQuantity: 1000 },
  ],
};

const ESCENAS_EDITOR = [
  { slug: 'editor-plantilla', detalle: DETALLE_PLANTILLA },
  { slug: 'editor-vacio', detalle: { ...DETALLE_PLANTILLA, name: 'Asado del domingo', items: [] } },
  {
    slug: 'editor-sugerencias',
    detalle: DETALLE_PLANTILLA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.route('**/api/v1/households/*/products**', json([
        { id: 'p9', name: 'Pan de molde', unit: 'UNIT', category: 'Panadería' },
        { id: 'p8', name: 'Papas', unit: 'KG', category: 'Frescos' },
      ]));
      await page.getByLabel(/Agregar un producto/).fill('pa');
      await page.waitForTimeout(600);
    },
  },
  {
    slug: 'editor-sin-guardar',
    detalle: DETALLE_PLANTILLA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: /Añadir 1 un/ }).first().click();
      await page.waitForTimeout(300);
    },
  },
  {
    slug: 'editor-confirmar-salida',
    detalle: DETALLE_PLANTILLA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: /Añadir 1 un/ }).first().click();
      await page.waitForTimeout(250);
      await page.getByRole('link', { name: 'Plantillas' }).first().click();
      await page.waitForTimeout(500);
    },
  },
];

for (const escena of ESCENAS_EDITOR) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      await page.route('**/api/v1/households/*/templates/*', json(escena.detalle));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/templates/t1`, { waitUntil: 'commit' });
      await page.waitForTimeout(1100);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}


// ---- Reporte de compras -----------------------------------------------------
const linea = (nombre, categoria, deseado, hay) => ({
  productId: nombre, productName: nombre, unit: 'UNIT', category: categoria,
  desiredQuantity: deseado, availableQuantity: hay,
  missingQuantity: Math.max(0, deseado - hay),
  status: hay >= deseado ? 'COMPLETE' : 'MISSING',
});

const REPORTE = {
  templateId: 't1', templateName: 'Compra semanal',
  generatedAt: '2026-09-15T14:30:00Z',
  summary: { totalItems: 7, missingItems: 4, completionRate: 0.43 },
  items: [
    linea('Huevos', 'Frescos', 10, 4),
    linea('Leche entera', 'Frescos', 2, 0),
    linea('Lechuga', 'Frescos', 2, 1),
    linea('Pan de molde', 'Panadería', 2, 0),
    linea('Arroz grano largo', 'Despensa', 1000, 2500),
    linea('Salsa de tomate', 'Despensa', 1000, 1000),
    linea('Sal', undefined, 500, 500),
  ],
};

const REPORTE_COMPLETO = {
  ...REPORTE,
  summary: { totalItems: 3, missingItems: 0, completionRate: 1 },
  items: [
    linea('Huevos', 'Frescos', 10, 12),
    linea('Arroz grano largo', 'Despensa', 1000, 2500),
    linea('Sal', undefined, 500, 500),
  ],
};

const ESCENAS_REPORTE = [
  { slug: 'reporte', datos: REPORTE },
  { slug: 'reporte-sin-faltantes', datos: REPORTE_COMPLETO },
  {
    slug: 'reporte-marcando',
    datos: REPORTE,
    sinPaginaEntera: true,
    async interactuar(page) {
      const casillas = page.locator('input[type="checkbox"]');
      await casillas.nth(0).check();
      await casillas.nth(2).check();
      await page.waitForTimeout(250);
    },
  },
  {
    slug: 'reporte-completos-abierto',
    datos: REPORTE,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.locator('details summary').click();
      await page.waitForTimeout(300);
    },
  },
  { slug: 'reporte-impresion', datos: REPORTE, impresion: true },
];

for (const escena of ESCENAS_REPORTE) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      // La vista de impresion sale una sola vez: el papel no tiene tema ni ancho de pantalla.
      if (escena.impresion && !(label === '1440' && theme === 'light')) continue;

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      await page.route('**/api/v1/households/*/templates/*/report', json(escena.datos));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/templates/t1/report`, { waitUntil: 'commit' });
      await page.waitForTimeout(1200);
      if (escena.interactuar) await escena.interactuar(page, label);

      if (escena.impresion) {
        // El medio de impresion se emula: es la unica forma de ver la hoja @media print
        // sin abrir el dialogo del sistema.
        await page.emulateMedia({ media: 'print' });
        await page.waitForTimeout(250);
      }

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: escena.impresion || (label === '375' && !escena.sinPaginaEntera) });
      const overflow = await medirDesborde(page);

      const problemas = [...erroresConsola];
      if (escena.impresion) {
        // Lo que la hoja de impresion tiene que conseguir, medido y no mirado.
        const impreso = await page.evaluate(() => {
          const visible = (sel) => [...document.querySelectorAll(sel)].some((el) => el.checkVisibility());
          return {
            navegacion: visible('nav'),
            barra: visible('[data-completitud]'),
            titulo: visible('h1'),
            botones: visible('[data-print="hide"]'),
            fondoBlanco: getComputedStyle(document.body).backgroundColor,
            lineas: document.querySelectorAll('section li').length,
          };
        });
        if (impreso.navegacion) problemas.push('la navegacion se imprime');
        if (impreso.barra) problemas.push('la barra de completitud se imprime');
        if (!impreso.titulo) problemas.push('la hoja sale sin titulo');
        if (impreso.botones) problemas.push('los botones de accion se imprimen');
        if (!impreso.fondoBlanco.includes('255, 255, 255')) problemas.push('el fondo no es blanco');
        if (impreso.lineas === 0) problemas.push('no se imprime ninguna linea de la lista');
      }

      results.push({ name, overflowPx: overflow, problemas });
      await context.close();
    }
  }
}

// ---- Recetas: listado --------------------------------------------------------
const RECETAS = [
  { id: 'r1', name: 'Tarta de manzana', ingredientCount: 6, missingCount: 1, availability: 'MISSING',
    createdByName: 'Ana Rivas', createdAt: '2026-08-24T15:00:00Z', updatedAt: '2026-09-02T11:20:00Z' },
  { id: 'r2', name: 'Tortilla de patatas', ingredientCount: 4, missingCount: 0, availability: 'READY',
    createdByName: 'Bruno Soto', createdAt: '2026-08-30T19:45:00Z', updatedAt: '2026-08-30T19:45:00Z' },
  { id: 'r3', name: 'Bizcocho de canela', ingredientCount: 5, missingCount: 2, availability: 'MISSING',
    createdAt: '2026-07-11T10:00:00Z', updatedAt: '2026-07-11T10:00:00Z' },
];

const ESCENAS_RECETAS = [
  { slug: 'recetas-lista', datos: RECETAS },
  { slug: 'recetas-vacia', datos: [] },
  { slug: 'recetas-cargando', colgar: true, esperaMs: 700 },
  {
    slug: 'recetas-filtro-puedo-cocinarla',
    datos: RECETAS,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('radio', { name: 'Puedo cocinarla' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    slug: 'recetas-filtro-me-faltan',
    datos: RECETAS,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('radio', { name: 'Me faltan' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    slug: 'recetas-buscando',
    datos: RECETAS,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByLabel('Buscar recetas').fill('tarta');
      await page.waitForTimeout(500);
    },
  },
];

for (const escena of ESCENAS_RECETAS) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      // Un solo * tras 'recipes': no cruza '/', así que no casa con /recipes/{id}. Con
      // query params (?availability=&search=) sigue casando, porque el '?' no es '/'.
      const RUTA_LISTA = '**/api/v1/households/*/recipes*';
      if (escena.colgar) {
        await page.route(RUTA_LISTA, () => {});
      } else {
        await page.route(RUTA_LISTA, json(escena.datos));
      }
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/recipes`, { waitUntil: 'commit' });
      await page.waitForTimeout(escena.esperaMs ?? 1100);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}

// ---- Recetas: detalle y modo cocina ------------------------------------------
const DETALLE_RECETA = {
  id: 'r1', name: 'Tarta de manzana', description: 'Clásica, con canela y un toque de limón.',
  servings: 6, prepMinutes: 45, createdByName: 'Ana Rivas',
  createdAt: '2026-08-24T15:00:00Z', updatedAt: '2026-09-02T11:20:00Z',
  ingredients: [
    { id: 'ri1', productId: 'p1', productName: 'Manzana', unit: 'UNIT', category: 'Frescos', quantity: 6, optional: false },
    { id: 'ri2', productId: 'p2', productName: 'Canela', unit: 'G', category: 'Despensa', quantity: 5, optional: true },
  ],
  steps: [
    { position: 1, instruction: 'Pelar y laminar las manzanas.' },
    { position: 2, instruction: 'Colocarlas sobre la masa y hornear 40 minutos a 180°C.' },
    { position: 3, instruction: 'Dejar enfriar 10 minutos antes de desmoldar.' },
  ],
};
const DISPONIBILIDAD_RECETA = {
  recipeId: 'r1', recipeName: 'Tarta de manzana', generatedAt: '2026-08-24T15:00:00Z',
  availability: 'MISSING', missingCount: 1,
  items: [
    { productId: 'p1', productName: 'Manzana', unit: 'UNIT', category: 'Frescos',
      quantity: 6, availableQuantity: 2, missingQuantity: 4, optional: false, sufficient: false },
    { productId: 'p2', productName: 'Canela', unit: 'G', category: 'Despensa',
      quantity: 5, availableQuantity: 0, missingQuantity: 5, optional: true, sufficient: false },
  ],
};
const PANTRY_PARA_RECETA = [
  { id: 'pi1', product: { id: 'p1', name: 'Manzana', unit: 'UNIT', category: 'Frescos' },
    quantity: 2, parLevel: null, version: 0 },
];

const ESCENAS_DETALLE_RECETA = [
  { slug: 'receta-detalle', datos: DETALLE_RECETA },
  {
    slug: 'receta-modo-cocina',
    datos: DETALLE_RECETA,
    sinPaginaEntera: true,
    conWakeLock: true,
    async interactuar(page) {
      await page.getByRole('button', { name: 'Modo cocina' }).click();
      await page.waitForTimeout(400);
      // La navegacion inferior los tapaba: se veian a medias en la captura y nadie miraba.
      const problemas = [];
      for (const nombre of ['Anterior', 'Siguiente', 'Salir']) {
        const alcanzable = await page.getByRole('button', { name: nombre, exact: true }).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        });
        if (!alcanzable) problemas.push(`el boton ${nombre} del modo cocina esta tapado`);
      }
      return problemas;
    },
  },
];

for (const escena of ESCENAS_DETALLE_RECETA) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      if (escena.conWakeLock) {
        // Chromium de escritorio bajo Playwright no expone Wake Lock por defecto: sin este
        // relleno, el modo cocina nunca ejercitaría esa rama ni en una captura.
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'wakeLock', {
            value: { request: async () => ({ release: async () => {}, addEventListener: () => {} }) },
            configurable: true,
          });
        });
      }
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      await page.route('**/api/v1/households/*/recipes/*/availability', json(DISPONIBILIDAD_RECETA));
      await page.route('**/api/v1/households/*/recipes/*', json(escena.datos));
      await page.route('**/api/v1/households/*/pantry/items**', json(PANTRY_PARA_RECETA));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/recipes/r1`, { waitUntil: 'commit' });
      await page.waitForTimeout(1100);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}

// ---- Editor de receta ---------------------------------------------------------
const ESCENAS_EDITOR_RECETA = [
  { slug: 'editor-receta-nueva', path: `/h/${HOUSEHOLD_ID}/recipes/new`, detalle: null },
  { slug: 'editor-receta-editando', path: `/h/${HOUSEHOLD_ID}/recipes/r1/edit`, detalle: DETALLE_RECETA },
  {
    slug: 'editor-receta-sugerencias',
    path: `/h/${HOUSEHOLD_ID}/recipes/r1/edit`,
    detalle: DETALLE_RECETA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.route('**/api/v1/households/*/products**', json([
        { id: 'p9', name: 'Harina', unit: 'KG', category: 'Despensa' },
        { id: 'p8', name: 'Huevos', unit: 'UNIT', category: 'Frescos' },
      ]));
      await page.getByRole('button', { name: 'Añadir' }).first().click();
      await page.waitForTimeout(300);
      await page.getByLabel('Ingrediente').fill('h');
      await page.waitForTimeout(500);
    },
  },
  {
    slug: 'editor-receta-confirmar-salida',
    path: `/h/${HOUSEHOLD_ID}/recipes/r1/edit`,
    detalle: DETALLE_RECETA,
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByLabel('Nombre').fill('Tarta francesa');
      await page.waitForTimeout(250);
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page.waitForTimeout(400);
    },
  },
];

for (const escena of ESCENAS_EDITOR_RECETA) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() === 'error') erroresConsola.push('error en consola: ' + m.text().split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      if (escena.detalle) {
        await page.route('**/api/v1/households/*/recipes/*', json(escena.detalle));
      }
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}${escena.path}`, { waitUntil: 'commit' });
      await page.waitForTimeout(1100);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}

// ---- Ajustes: perfil, apariencia, mis hogares y baja de cuenta --------------
const ESCENAS_AJUSTES = [
  { slug: 'ajustes' },
  {
    slug: 'ajustes-eliminar-cuenta',
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: 'Eliminar cuenta' }).click();
      await page.waitForTimeout(300);
      await page.getByLabel('Escribe ELIMINAR para confirmar').fill('ELIMINAR');
      await page.waitForTimeout(200);
    },
  },
  {
    // El 409 de "ultimo administrador": la propia respuesta de la API decide cuando se
    // ve esta pantalla, asi que se simula en vez de fabricarla a mano.
    slug: 'ajustes-eliminar-bloqueada',
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.route('**/api/v1/me', (r) => {
        if (r.request().method() === 'DELETE') {
          return r.fulfill({
            status: 409, contentType: 'application/json',
            body: JSON.stringify({ blockingHouseholds: [{ id: HOUSEHOLD_ID, name: 'Casa Rivas' }] }),
          });
        }
        return json(PROFILE)(r);
      });
      await page.getByRole('button', { name: 'Eliminar cuenta' }).click();
      await page.waitForTimeout(300);
      await page.getByLabel('Escribe ELIMINAR para confirmar').fill('ELIMINAR');
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: 'Sí, eliminar mi cuenta' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    // El primer hogar del perfil es donde administra (R1): es el caso que ensena el
    // aviso de "unico administrador" antes de que se intente salir, no despues.
    slug: 'ajustes-salir-hogar',
    sinPaginaEntera: true,
    async interactuar(page) {
      await page.getByRole('button', { name: 'Salir del hogar' }).first().click();
      await page.waitForTimeout(300);
    },
  },
];

for (const escena of ESCENAS_AJUSTES) {
  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, colorScheme: theme,
      });
      const page = await context.newPage();
      const erroresConsola = [];
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const texto = m.text();
        // Chrome vuelca aqui TODO recurso que responda fuera de 2xx, aunque la aplicacion
        // lo capture y lo muestre bien: "ajustes-eliminar-bloqueada" provoca un 409 A
        // PROPOSITO para fotografiar ese estado, y ese aviso de red no es un error de script
        // sin capturar. Silenciar solo esta familia de mensaje deja intacta la deteccion de
        // errores de verdad (TypeError, errores de Angular, etc.).
        if (/failed to load resource: the server responded with a status of/i.test(texto)) return;
        erroresConsola.push('error en consola: ' + texto.split('\n')[0].slice(0, 180));
      });
      await page.route('**/api/**', json([]));
      await page.route('**/api/v1/me', json(PROFILE));
      await page.addInitScript((t) => {
        localStorage.setItem('cellier.theme', t);
        localStorage.setItem('cellier.refreshToken', 'shot-token');
      }, theme);

      await page.goto(`${BASE}/settings`, { waitUntil: 'commit' });
      await page.waitForTimeout(900);
      const problemas = escena.interactuar ? ((await escena.interactuar(page, label)) ?? []) : [];
      problemas.push(...erroresConsola);

      const name = `${escena.slug}-${label}-${theme}.png`;
      await page.screenshot({ path: OUT + name, fullPage: label === '375' && !escena.sinPaginaEntera });
      const overflow = await medirDesborde(page);
      results.push({ name, overflowPx: overflow, ...(problemas.length ? { problemas } : {}) });
      await context.close();
    }
  }
}

// ---- Holgura del boton flotante sobre la ultima fila -------------------------
// Esta comprobacion estuvo MIDIENDO NADA desde que se escribio: apuntaba a /dev/ui, donde
// el boton flotante no existe —solo lo pinta la despensa—, y ademas buscaba una etiqueta
// que cambio en el Incremento 6. Devolvia { fab: null } y nadie se enteraba, porque el
// script se limitaba a imprimirlo. Ahora mide donde el boton existe y FALLA si no lo
// encuentra: una comprobacion que solo sabe decir que si no se distingue de una rota.
{
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.route('**/api/**', json([]));
  await page.route('**/api/v1/me', json(PROFILE));
  await page.route('**/api/v1/households/*/pantry/items**', json(
    Array.from({ length: 8 }, (_, i) => ({
      id: `h${i}`,
      product: { id: `p${i}`, name: `Producto ${i}`, unit: 'UNIT', category: 'Despensa' },
      quantity: 3, parLevel: null, version: 0,
    }))));
  await page.addInitScript(() => localStorage.setItem('cellier.refreshToken', 'shot-token'));
  await page.goto(`${BASE}/h/${HOUSEHOLD_ID}/pantry`, { waitUntil: 'commit' });
  await page.waitForSelector('app-pantry-row', { timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(500);

  const geometry = await page.evaluate(() => {
    const fab = document.querySelector('button[aria-label="Agregar producto"]');
    const nav = document.querySelector('nav[aria-label="Secciones"], footer nav, nav');
    const filas = [...document.querySelectorAll('app-pantry-row')];
    const ultima = filas.at(-1);
    const box = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    return {
      fab: box(fab),
      nav: box(nav),
      ultimaFila: box(ultima),
      viewportH: window.innerHeight,
    };
  });

  await page.screenshot({ path: OUT + 'fab-clearance-375-light.png' });

  // Lo que de verdad hay que garantizar: que ni el boton ni la barra tapen la ultima fila.
  const problemas = [];
  if (!geometry.fab) problemas.push('no se encontro el boton flotante');
  if (!geometry.nav) problemas.push('no se encontro la navegacion inferior');
  if (!geometry.ultimaFila) problemas.push('no se encontro ninguna fila de despensa');
  if (geometry.fab && geometry.ultimaFila && geometry.ultimaFila.bottom > geometry.fab.top) {
    problemas.push('el boton flotante tapa la ultima fila');
  }
  results.push({ name: 'fab-clearance-375-light.png', geometry, problemas });
  await context.close();
}

await browser.close();
console.log(JSON.stringify(results, null, 2));

// ---- El arnes tiene que saber decir que NO --------------------------------------
// Sin esto, shots.mjs era un instrumento sin alarma: medía el desbordamiento y lo imprimía,
// y descubrirlo dependía de que alguien leyera 175 objetos JSON con atencion. Una
// herramienta de verificacion que solo sabe reportar exito no se distingue de una rota.
const desbordes = results.filter((r) => r.overflowPx);
const rotos = results.filter((r) => r.problemas?.length);

if (desbordes.length || rotos.length) {
  console.error('\nFALLOS:');
  desbordes.forEach((r) => console.error(`  ${r.name}: desborda ${r.overflowPx}px en horizontal`));
  rotos.forEach((r) => r.problemas.forEach((p) => console.error(`  ${r.name}: ${p}`)));
  process.exit(1);
}
console.error(`\n${results.length} capturas, sin desbordes.`);
