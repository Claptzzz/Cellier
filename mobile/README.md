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

## Pendiente de M0

- **Antes de empezar M0: marcar como `required` los campos de las respuestas** (PR 4, después de
  la del contrato en CI). Hoy no lo está ninguno, así que los tipos generados saldrían todos
  opcionales. Se hace en las anotaciones del backend (regla 20) y es un cambio compatible. Solo
  se marcan los que vienen siempre: las respuestas omiten los nulos, y un campo que puede ser
  nulo tiene que seguir siendo opcional.
- **Hoja inferior: `@expo/ui` o `@gorhom/bottom-sheet`.** Se decide en la pasada 1 de M0, con
  evidencia: en los tipos instalados de `@expo/ui` (`node_modules/@expo/ui/.../BottomSheet`,
  versión de Jetpack Compose) comprobar si la hoja de Android acepta **color de fondo**,
  **forma con radio 16** y **color del asa**. Si admite los tres con nuestros tokens, va
  `@expo/ui`. Si falta cualquiera, `@gorhom/bottom-sheet`. Se anota aquí qué se encontró,
  con la ruta del `.d.ts`.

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
