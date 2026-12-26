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

**Límite conocido: el CI no corre los end-to-end, en ningún navegador.** Solo se comprueban a
mano, y hay que decir en qué proyecto pasaron. `mobile-safari` usa WebKit, que Playwright
distribuye para Ubuntu y Debian: en otras distribuciones puede fallar al arrancar por librerías
que faltan (`browserType.launch: Host system is missing dependencies`). Pasa en el equipo de
desarrollo actual, así que ahí solo se verifica `chromium-desktop`
(`npm run e2e -- --project=chromium-desktop`) y **nada queda probado en Safari**. Ese error es del
equipo, no de la aplicación, pero tampoco cuenta como prueba superada.

## Reglas del arnés

- Una captura es una fotografía, no una comprobación. Si una escena solo mide desbordes, no
  afirma nada sobre lo que se ve.
- Un componente con estado activo no está verificado hasta que se captura ABIERTO, y con una
  escena por cada rama de su condición: el caso móvil funcionando no dice nada del de
  escritorio.
- Cada script necesita un caso que DEBE fallar, ejercitado al tocarlo, para demostrar que
  sigue midiendo.

Las mismas reglas valen para la verificación del móvil; cómo se aplican allí está en la skill
`cellier-mobile-design` (sección "Cómo se verifica").
