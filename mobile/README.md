# Cellier móvil

## Skills de Claude Code que usa el proyecto

| Skill | De dónde viene | Para qué |
|---|---|---|
| `cellier-mobile-design` | Propia, versionada en `.claude/skills/cellier-mobile-design/` | Qué es Cellier en lo visual. **Manda en lo visual** sobre cualquier otra skill |
| Plugin `expo` (25 skills) | Marketplace oficial de Claude Code | Cómo se construye con Expo. Manda en lo técnico |
| `react-native-best-practices` | Callstack, con `npx skills` (solo esta skill, sin el plugin) | Rendimiento de React Native. Manda en lo técnico |
| `impeccable` | `npx skills`, fijada en `skills-lock.json` | **Solo para revisar** (`critique`, `audit`, `polish`), nunca para decidir la estética |

La fuente de verdad visual es `docs/design-system.md`; `cellier-mobile-design` la traslada a
Android. Si se contradicen, manda el documento.

## Ponerla en marcha

Hace falta Node 26, el **JDK 17** (no el 25 del backend) y el SDK de Android con
`platform-tools`, `platforms/android-37.0`, `build-tools/37.0.0`, `ndk/27.1.12297006` y
`cmake/3.22.1`. Gradle añade solo `build-tools/36.0.0`. No hace falta Android Studio. Con el teléfono por USB y la depuración activada:

```bash
export JAVA_HOME=~/Android/jdk-17 ANDROID_HOME=~/Android/Sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

cd mobile
npm ci
adb reverse tcp:8080 tcp:8080   # el localhost del teléfono pasa a ser el de este equipo
npm run android                 # compila, instala y arranca Metro
```

El backend local tiene que estar corriendo en el 8080. Después de la primera vez basta con
`npm start`, salvo que cambie una dependencia nativa o `app.json`.

- **`android/` no se versiona ni se edita a mano:** lo genera Expo desde `app.json`.
- **Xiaomi:** si la instalación falla con `INSTALL_FAILED_USER_RESTRICTED`, activa «Instalar vía
  USB» en las opciones de desarrollador. A veces se desactiva sola.

### La URL de la API

`EXPO_PUBLIC_API_URL`, que se inlina al compilar: `.env.development` apunta al backend local y
`.env.production`, a Azure. Para usar otra en tu máquina, crea `.env.local`, que no se versiona.
Fuera de desarrollo la app exige `https`.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run api:gen` | Regenera `src/api/schema.d.ts` desde `docs/openapi.json` |
| `npm run api:check` | Falla si ese archivo no está al día. Lo corre el CI |
| `npm run typecheck` · `npm run lint` · `npm test` | Lo mismo que corre el job Mobile |

**Una PR del backend que cambie `docs/openapi.json` tiene que incluir los tipos regenerados**
(`npm run api:gen`), o el job Mobile sale en rojo.

## Decisiones de M0

- **Los campos opcionales de los tipos generados pueden faltar de verdad.** Los que vienen
  siempre están en `required`
  ([política de compatibilidad](../docs/politica-compatibilidad-api.md)).
- **Toda llamada pasa por `unwrap`** (`src/api/error.ts`). `openapi-fetch` no lanza en un 4xx o
  5xx, y TanStack Query daría la petición por buena.
- **Sin `staleTime`:** al volver la app a primer plano todo se revalida (`src/query/focus.ts`),
  porque otro miembro del hogar pudo consumir algo.
- **`override` de TypeScript para `openapi-typescript`.** Declara `typescript@^5.x` y Expo 58 usa
  la 6. Se comprobó que genera el mismo archivo con las dos. Se quita cuando admita la 6.
- **`reanimated`, `worklets` y `gesture-handler` van declarados aunque nadie los importe
  todavía.** Son peers de Expo Router sin versión: si no están aquí, npm instala la última, que no
  es la del SDK 58, y el build nativo falla. `expo install --check` solo mira lo declarado.
- **ESLint 9 y no 10:** `eslint-plugin-react` y `eslint-plugin-import`, que trae
  `eslint-config-expo`, todavía no admiten la 10.
- **Hoja inferior: `@gorhom/bottom-sheet`.** `@expo/ui` 58.2.1 admite color de fondo
  (`containerColor`) y un asa propia, pero **no la forma**: falta en
  `@expo/ui/build/jetpack-compose/ModalBottomSheet/index.d.ts` y `ModalBottomSheetView.kt`
  tampoco la pasa a Compose, así que el radio 16 no se puede poner.

## Requisito de M1: despertar el servidor al abrir la app

El backend escala a cero y su arranque en frío tarda 24-28 s
([cifras](../infra/README.md#arranque-en-frío)). Para que esa espera ocurra mientras la
persona está en el login:

- **Lo primero que hace la app al abrirse es un ping a `/actuator/health`.** Es público, así
  que no necesita sesión, y no bloquea la pantalla de login.
- **Si el servidor tarda, la app muestra un estado de "despertando el servidor"**, distinto
  de un error: todavía no se sabe si algo ha fallado.

La petición se queda en espera mientras la réplica arranca, así que su tiempo límite tiene que
ser mayor que el arranque en frío. A partir de cuántos segundos se muestra el estado se decide
en M1.

## Instalarlas después de clonar

Solo `cellier-mobile-design` viene con el repositorio. Lo demás **no se instala solo al
clonar**: `.claude/settings.json` declara el plugin de Expo y `skills-lock.json` fija las
skills de terceros, pero cada persona tiene que instalarlos en su máquina. Desde la raíz del
repositorio:

```bash
# Plugin oficial de Expo
claude plugin install expo@claude-plugins-official --scope project

# react-native-best-practices, impeccable y web-design-guidelines (esta última es de la web),
# en la versión fijada en skills-lock.json
npx skills install -a claude-code
```

De Callstack se instala **solo** `react-native-best-practices`, no su plugin
`building-react-native-apps`: el plugin trae además una skill `react-navigation` que importa
React Navigation directamente, y eso choca con Expo Router.

Después, reinicia Claude Code o ejecuta `/reload-plugins` dentro de la sesión.

Con `npx skills install --dry-run -a claude-code` ves qué se restauraría sin instalar nada.

### Lo que no se ejecuta

- **`impeccable init` / `teach` / `document`.** Generan su propio `PRODUCT.md` o `DESIGN.md`,
  que serían una segunda fuente de verdad. El contexto de diseño de impeccable es
  `docs/design-system.md` más `cellier-mobile-design`. Si impeccable ofrece ejecutar `init`,
  la respuesta es no.
- **Builds en la nube de EAS** (`eas build` sin `--local`, EAS Workflows). Son de pago; las
  builds son locales.
