# El arnés de verificación de la web

Detalle del contexto permanente de [CLAUDE.md](../../CLAUDE.md). Qué afirma cada script, con
sus mediciones y sus deudas, está en [frontend-verificacion.md](../frontend-verificacion.md).

## Scripts (`frontend/scripts/`)

| Script | Qué hace |
|---|---|
| `shots.mjs` | Capturas en 188/375/1440 × claro/oscuro (188 es 375 al 200% de zoom) y filtro de deuteranopía. Comprueba desbordes, áreas táctiles contra `--touch-min`, errores de consola, geometría de paneles anclados, la hoja de impresión, y la FRESCURA del bundle servido contra el árbol de fuentes. Sale con código distinto de cero si algo falla |
| `verify-routing.mjs` | 15 casos de enrutado |
| `verify-startup.mjs` | 5 casos de fallo de arranque |
| `verify-member-menu.mjs` | 4 casos de geometría del menú de miembros |
| `verify-reachability.mjs` | Recorre la app pulsando enlaces: ninguna pantalla sin camino |
| `check-templates.mjs` | Acentos graves sueltos dentro de template literals |
| `badge-shots.mjs` | Capturas del Badge en claro/oscuro × color/grises/deuteranopía |
| `build-icons.mjs`, `sync-environment.mjs` | Utilidades de build |

Los end-to-end con Playwright viven aparte, en `frontend/e2e/` (`npm run e2e`).

El CI los corre con backend y PostgreSQL reales en los dos proyectos, `chromium-desktop` y
`mobile-safari` (WebKit), cuando cambia el frontend, el backend o los propios e2e. Si fallan, el
informe con capturas y trazas queda como artefacto del job. En local, WebKit puede no arrancar en
distribuciones que no sean Ubuntu o Debian (`Host system is missing dependencies`): ahí se corre
solo `npm run e2e -- --project=chromium-desktop` y Safari lo comprueba el CI.

## Reglas del arnés

- Una captura es una fotografía, no una comprobación. Si una escena solo mide desbordes, no
  afirma nada sobre lo que se ve.
- Un componente con estado activo no está verificado hasta que se captura ABIERTO, y con una
  escena por cada rama de su condición: el caso móvil funcionando no dice nada del de
  escritorio.
- Cada script necesita un caso que DEBE fallar, ejercitado al tocarlo, para demostrar que
  sigue midiendo.

## Deudas

- **`shots.mjs`: las fechas de ejemplo pueden correrse un día.** `enDias` suma los días en hora local
  y los escribe con `toISOString()`, que es UTC. En Chile, desde las 20 o 21 h, «vence en 2 días» sale
  como 3. Hay que formar la fecha con el año, el mes y el día locales.

Las mismas reglas valen para la verificación del móvil; cómo se aplican allí está en la skill
`cellier-mobile-design` (sección "Cómo se verifica").
