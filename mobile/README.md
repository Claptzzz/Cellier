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

# La primera vez, antes de compilar: "Firmar la app", más abajo.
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

### Firmar la app

La app se firma con una clave propia que vive **fuera del repositorio**, la misma para desarrollo
y para el APK que se reparta. Google solo entrega tokens de Cellier a una app con nuestro
identificador y una huella registrada, y el `debug.keystore` de la plantilla de Expo es público:
registrar su huella dejaría que cualquiera se hiciera pasar por la app.

`plugins/with-signing.js` hace que Gradle la lea de `~/.gradle/gradle.properties`, así que
sobrevive a regenerar `android/`. Si falta, la build se detiene y lo dice.

```bash
mkdir -p ~/Android/keys
keytool -genkeypair -v -keystore ~/Android/keys/cellier.keystore -alias cellier \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Cellier"
chmod 600 ~/Android/keys/cellier.keystore
```

```properties
# ~/.gradle/gradle.properties (chmod 600). La ruta, completa: Gradle no entiende "~".
CELLIER_KEYSTORE=/home/<usuario>/Android/keys/cellier.keystore
CELLIER_KEYSTORE_PASSWORD=<la que elegiste>
```

- **La huella** se registra en Google Cloud Console, en un cliente OAuth de tipo Android del mismo
  proyecto que el cliente web, con el paquete `io.github.claptzzz.cellier`. Sale de
  `keytool -list -v -keystore ~/Android/keys/cellier.keystore -alias cellier`. Otra persona que
  compile con su propia clave necesita su propio cliente.
- **Google abre el selector, pero falla al elegir la cuenta:** el paquete o la huella registrados
  no coinciden, letra por letra (nos pasó con un punto de más al final del paquete). Lo dice
  `adb logcat`, con `UNREGISTERED_ON_API_CONSOLE`; a la app solo le llega un error genérico.
- **Guarda una copia de la clave.** Sin ella no se puede actualizar una app ya instalada: hay que
  desinstalarla, y registrar otra huella.
- **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`:** la app instalada está firmada con otra clave.
  Desinstálala una vez con `adb uninstall io.github.claptzzz.cellier`.

### La URL de la API

`EXPO_PUBLIC_API_URL`, que se inlina al compilar: `.env.development` apunta al backend local y
`.env.production`, a Azure. Para usar otra en desarrollo, crea `.env.local`, que no se versiona.
Fuera de desarrollo la app exige `https`.

**Un APK de release lleva los valores de `.env.production` o no existe**
(`plugins/with-release-env.js`). Gradle no sabía que las `EXPO_PUBLIC_*` entran en el paquete: si solo
cambiaban ellas, reutilizaba el anterior y la build salía en verde con la URL vieja. Ahora lo
regenera. Además, cada build de release lee el APK, y si no coincide, falla y lo borra. Eso también
detiene un `.env.local` olvidado, que Expo prefiere a `.env.production`. Solo cubre el APK: si algún
día se genera un AAB para Play, hay que añadirlo.

En los mismos archivos está `EXPO_PUBLIC_GOOGLE_CLIENT_ID`: el cliente OAuth **web**, no el de
Android, porque es el `aud` que comprueba el backend. No es un secreto.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run api:gen` | Regenera `src/api/schema.d.ts` desde `docs/openapi.json` |
| `npm run api:check` | Falla si ese archivo no está al día. Lo corre el CI |
| `npm run typecheck` · `npm run lint` · `npm test` | Lo mismo que corre el job Mobile |
| `npm run test:backend` | Las reglas de sesión contra un backend de verdad. [Cómo](#la-sesión) |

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
- **`worklets` va declarado aunque nadie lo importe.** Es un peer sin versión, como `reanimated`
  y `gesture-handler`: si no está aquí, npm instala la última, que no es la del SDK 58, y el
  build nativo falla. `expo install --check` solo mira lo declarado.
- **ESLint 9 y no 10:** `eslint-plugin-react` y `eslint-plugin-import`, que trae
  `eslint-config-expo`, todavía no admiten la 10.
- **Hoja inferior: `@gorhom/bottom-sheet`.** `@expo/ui` 58.2.1 admite color de fondo
  (`containerColor`) y un asa propia, pero **no la forma**: falta en
  `@expo/ui/build/jetpack-compose/ModalBottomSheet/index.d.ts` y `ModalBottomSheetView.kt`
  tampoco la pasa a Compose, así que el radio 16 no se puede poner.
- **Cambiar el tamaño de fuente no reinicia la app** (`plugins/with-config-changes.js`), así que
  no se pierde lo escrito. A cambio, si se cambia con la app a la vista (ajustes rápidos, pantalla
  partida), el texto se reescala al momento, pero los iconos y el stepper esperan a que la app
  vuelva a primer plano. No se arregla en JS: ya usan `useWindowDimensions().fontScale`, y React
  Native solo relee la escala en `onHostResume` (`DeviceInfoModule.kt`).
- **`sonner-native` va fijado exacto** porque sigue en 0.x. Solo lo importa `toast.tsx`.

## Parches propios y cuándo quitarlos

### `modules/navigation-bar-icons`

- **Por qué existe:** entre Android 12 y 14 los iconos de la barra de navegación no seguían al
  tema con la app abierta, y en claro quedaban blancos sobre blanco. `expo-navigation-bar` usa
  AndroidX, que ahí escribe la bandera antigua (`systemUiVisibility`). El `StatusBar` de React
  Native usa la API moderna (`setSystemBarsAppearance`), y desde ese momento Android ignora la
  antigua. Expo Router monta siempre un `StatusBar`, así que no se evita desde JS.
- **Enlaces:** no encontramos una incidencia abierta de este caso. La mezcla está en
  [`WindowInsetsControllerCompat`](https://android.googlesource.com/platform/frameworks/support/+/androidx-main/core/core/src/main/java/androidx/core/view/WindowInsetsControllerCompat.java)
  (`Impl30.setAppearanceLight`) y en
  [`WindowUtil.kt`](https://github.com/react/react-native/blob/v0.88.2/packages/react-native/ReactAndroid/src/main/java/com/facebook/react/views/view/WindowUtil.kt)
  (`setStatusBarStyle`). La misma mezcla causó
  [react-native#34350](https://github.com/react/react-native/issues/34350) en los modales.
- **Se quita cuando** `expo-navigation-bar` o AndroidX usen la API moderna también en esas
  versiones, o cuando la versión mínima de la app sea Android 15, donde AndroidX ya la usa.
  Antes de quitarlo, cambia el tema con la app abierta en un Android 12-14: los iconos tienen que
  cambiar.

### `modules/night-mode`

- **Por qué existe:** `Appearance.setColorScheme` no sobrevive al cierre de la app, así que con un
  tema distinto al del teléfono la app abría con el contrario hasta cargar React Native. Android 12 y
  posteriores recuerdan dos cosas, y hacen falta las dos: `setApplicationNightMode` para la ventana de
  la app y `setSplashScreenTheme` para la pantalla de arranque, que pinta el sistema.
- **Medido en un Xiaomi con Android 14**, grabando la apertura en frío:

  | Teléfono / app | Sin el módulo | Solo `setApplicationNightMode` | Con las dos |
  |---|---|---|---|
  | Claro / oscuro | Blanco y salto brusco | Blanco y fundido | Oscuro desde el principio |
  | Oscuro / claro | Oscuro y salto brusco | Oscuro y fundido | Oscuro y fundido |

- **Lo que queda:** con el teléfono en oscuro, Xiaomi oscurece la pantalla de arranque clara (unos
  0,2 s). Ni `forceDarkAllowed=false` ni `isLightTheme=false` lo evitan. En Android 11 y anteriores
  el módulo no hace nada.
- **Se quita cuando** React Native o Expo guarden el tema de la app en el sistema.

### La guarda de `dismiss()` en `src/components/ui/bottom-sheet.tsx`

- **Por qué existe:** en `@gorhom/bottom-sheet` 5.2.14, un `dismiss()` a una hoja que no está
  presentada la bloquea, y los `present()` siguientes no hacen nada. Pasa al montarla cerrada y al
  cerrarla dos veces. `BottomSheet` recuerda si está presentada y la cierra una sola vez. Por eso
  las pantallas usan `BottomSheet` y nunca gorhom (`_layout.tsx` solo monta su proveedor).
- **Enlace:**
  [react-native-bottom-sheet#2669](https://github.com/gorhom/react-native-bottom-sheet/issues/2669).
  **Figura como cerrada, pero no está arreglada:** la cerró un bot por inactividad y los dos PR que
  la corregían (#2670 y #2711) se cerraron sin fusionar.
- **Se quita cuando** una versión posterior a la 5.2.14 lo corrija. Antes de quitarla, comprueba en
  el teléfono sin la guarda: abrir, cerrar con atrás y volver a abrir. `bottom-sheet.test.tsx`
  no sirve para esto, porque simula gorhom. El botón atrás es aparte: gorhom no lo atiende y ese
  código se queda.

## Tema y componentes

- Un test compara `src/theme/colors.ts` **y los colores de la web** con `docs/design-system.md`, y
  recalcula sus contrastes. Los demás tokens están en `tokens.ts`. Los componentes toman el color de `useTheme()`, nunca un hex.
- `src/components/ui/` tiene los componentes base. Un icono nuevo se añade en `phosphor.js`,
  `phosphor.d.ts` e `icon.tsx`.
- **El tema se elige en Ajustes** (`/settings`, desde la pestaña Hogar) y es de este teléfono: no lee
  ni escribe el `themePreference` de la cuenta, que es el de la web. Se guarda de forma síncrona, y la
  barra de navegación lo sigue por `setNavigationBarIconsDark`.
- **`showToast` avisa a TalkBack** con `announceForAccessibility`. `sonner-native` no anuncia nada, y
  una región viva dentro del aviso tampoco se oyó en el teléfono.
- **`/dev/ui`** los enseña todos y deja elegir el tema. En desarrollo se abre con
  `adb shell am start -a android.intent.action.VIEW -d cellier://dev/ui`, con la app ya abierta; no
  se incluye en el bundle de producción.

## El icono y la pantalla de arranque

- **El dibujo está en `assets/icon/*.svg`**, sobre el lienzo de 108 dp de Android y dentro del círculo
  seguro de 66: `foreground` (la capa del icono adaptable), `monochrome` (Android la tiñe con el fondo de
  pantalla) e `icon` (Android 7 y anteriores). Los PNG salen de ahí:

  ```bash
  for f in foreground monochrome icon; do
    rsvg-convert -w 1024 -h 1024 assets/icon/$f.svg -o assets/icon/$f.png
  done
  ```

- **La pantalla de arranque está en `modules/night-mode`**, porque depende del tema elegido en Ajustes.
  `plugins/with-splash-theme.js` la pone también para la primera vez y para «Sistema». Es el dibujo
  monocromático copiado a mano; un test compara los trazos y los colores.
- **Entre el arranque y la primera pantalla se ve la ventana**, así que lleva el fondo del tema
  (`cellier_fondo`). El plugin va **antes** que `expo-system-ui` en `app.json`, que si no lo borra.
- **Después de cambiar algo de esto:** `npx expo prebuild --platform android` y recompilar.
- **Pendiente para M7:** las notificaciones necesitan su propio icono pequeño para la barra de estado, una
  silueta de un solo color sobre transparente. No sirve el monocromático: está dibujado para el lienzo
  de 108, con márgenes, y a 24 dp la banda se cerraría.

## Despertar el servidor al abrir la app

El backend escala a cero y su arranque en frío tarda 24-28 s
([cifras](../infra/README.md#arranque-en-frío)). `src/server/wake.ts` hace que esa espera empiece
al abrir la app, antes de que la persona haga nada. Pregunta por `/actuator/health`, que es
público, y no bloquea ninguna pantalla.

| Lo que pasa | Lo que se ve |
|---|---|
| Responde en menos de 2 s | Nada. Solo `/dev/ui` enseña ese estado |
| Pasan 2 s sin respuesta | «Despertando el servidor. Puede tardar medio minuto.» No es un error |
| 60 s sin respuesta, o no hay red | «El servidor no responde», con «Reintentar» |

- **Un 5xx no es un fallo todavía:** se repite cada 2 s hasta el límite, porque puede ser el proxy
  de Azure o la base arrancando.
- **También al volver a primer plano:** Azure lo duerme tras unos minutos sin tráfico. Mientras
  conteste rápido, el aviso no cambia.
- **TalkBack anuncia los dos avisos.** La región viva tiene que ser un grupo `accessible`: en un
  `View` corriente, `accessibilityLiveRegion` no anuncia lo que cambia dentro. Se comprobó en un
  teléfono; un test solo puede mirar que las dos propiedades estén.
- **`despertarServidor()` es una promesa compartida.** La sesión la espera antes de
  cada refresh: un canje enviado con el servidor dormido queda medio minuto en el aire, y si
  Android cierra la app antes de guardar el par nuevo se pierden todas las sesiones
  ([reglas de sesión](../docs/reglas-sesion.md)).

## La sesión

`src/session/`. Las pantallas usan `useApi()` (`src/session/scope.tsx`), que pone el access token y lo
renueva; `apiPublica` es solo para `/auth/**`. `useSesion()` dice `cargando`, `abierta` o
`cerrada`: `cargando` no es "sin sesión".

- **El par va en una sola entrada de `expo-secure-store`,** y se guarda antes de usarlo.
- **Un solo canje a la vez,** y siempre después de `despertarServidor()`.
- **Solo un 401 del refresh cierra la sesión.** Sin red, sin respuesta o con un 5xx se conserva y
  se repite con el mismo token: 3 intentos de 10 s como mucho, para que quepan en los 60 s de
  gracia ([reglas de sesión](../docs/reglas-sesion.md)).
- **Tamaño de la entrada.** Los 2048 bytes de los que se habla son un límite de algunas versiones
  de iOS; en Android se guardaron 8000 sin problema. La más grande posible mide 1211 y los tests
  fallan por encima de 1536: `tokens.test.ts` aquí y `TokenServiceTest` en el backend.

- **Las rutas dependen de la sesión** (`src/app/_layout.tsx`): `login` si está cerrada, lo demás si
  está abierta, y el fondo vacío mientras es `cargando`.
- **Cerrar sesión funciona sin red.** El refresh token se apunta en `cellier.revocaciones` (también
  en `expo-secure-store`) antes de borrar el par, y se quita cuando el servidor contesta. Lo
  pendiente se manda en cuanto el servidor responde: al abrir la app, al volver a ella o con
  «Reintentar».
- **Nunca se revoca durante un canje.** Se espera a que termine y se revoca también el par nuevo:
  si no, el canje contaría como reuso y cerraría todas las sesiones de la persona.
- **Cada petición es de la sesión que la creó.** `SessionScope` (`src/session/scope.tsx`) crea un
  cliente de la API y una caché por sesión. Al cerrarla, lo que está en camino se cancela y lo que se
  pida después con ese cliente falla con `SinSesionError`, aunque ya haya entrado otra persona.
- **No hay un cliente de la API que importar.** Se pide con `useApi()` en la pantalla y se pasa a
  quien haga las peticiones. Así, algo de varios pasos, con temporizador o en cola sigue siendo de
  quien lo empezó sin comprobar nada. No llames a `crearApi(leerSesionActual())` a mitad de una
  operación: tomaría la sesión de ese momento.
- **Lo que se guarde fuera de React entre peticiones** va por cliente (`WeakMap<Api, …>`) o por
  usuario, como en `src/household/create.ts`.

### Inicio de sesión con Google

`modules/google-sign-in` es un módulo propio sobre Credential Manager
([ADR 020](../docs/adr/020-decisiones-de-la-fase-2.md), punto 10). Da el ID token, o `null` si la
persona cancela.

- **Google llama «cancelado» a cosas que no lo son.** Un rechazo suyo también llega como
  `GetCredentialCancellationException` («Account reauth failed»). El módulo mira el mensaje: solo
  calla si dice que se canceló.
- **`googleid` se queda en la 1.2.0.** La 1.2.1 está publicada con Kotlin 2.4 y el compilador del
  SDK 58 no la puede leer.

### Tests contra un backend de verdad

Los tests de la ventana de gracia y de la revocación usan el código de la app contra el backend con el perfil `test`
y su Postgres efímero, y tardan algo más de un minuto porque esperan los 60 s de verdad. No los
corre el CI: allí la ventana la cubre `RefreshTokenGraceIntegrationTest`.

```bash
# Desde la raíz, con JDK 25. Compila antes: un JAR viejo no sabe proteger la base
(cd backend && ./mvnw -q package -DskipTests)
docker compose -f docker-compose.e2e.yml up -d --wait
# Las variables van escritas porque el backend lee el .env de la raíz, que apunta a otra base
DB_HOST=localhost DB_PORT=5555 DB_NAME=cellier_e2e DB_USER=cellier DB_PASSWORD=cellier \
  SPRING_PROFILES_ACTIVE=test java -jar backend/target/cellier-0.0.1-SNAPSHOT.jar
# En otra terminal, en mobile/
npm run test:backend
```

**Si la base no es la efímera, no se escribe nada:** el backend no arranca con el perfil `test`, y
`test:backend` aborta si el backend no lo confirma. La efímera se reconoce por un ajuste con el que
arranca su Postgres (`cellier.efimera=on`), no por el nombre ni el puerto.

### Probar con TalkBack desde `adb`

`adb shell input tap` y `input swipe` **se saltan TalkBack**: pulsan directamente, así que la prueba
parece pasar sin probarlo. Hay que tocar con el dedo o crear una pantalla táctil virtual con
`adb shell uinput`. `uiautomator dump` tampoco sirve: desconecta TalkBack mientras se ejecuta.

## La despensa y las pestañas

- **`HouseholdTabs` es la barra**, con nuestros tokens. Una pestaña entra en `PESTANAS` cuando existe
  su pantalla. La primera es la inicial, y a ella vuelve «atrás».
- **Dentro de un hogar, su id sale de `useHogarAbierto()`**, no de `useLocalSearchParams`: Expo Router
  no le pasa los parámetros de la ruta a una pestaña que no estaba en ella al abrir.
- **La posición de una pestaña («1 de 2») va en `accessibilityHint`.** React Native da el rol y si está
  elegida, pero no le dice a TalkBack cuántas hay.
- **Lo que dice una fila sale de `describirFila`** (`src/pantry/describe.ts`), y la prioridad de los
  avisos, de [design-system.md](../docs/design-system.md). Para TalkBack la fila es una sola frase.
- **La lista se pide entera** y se vuelve a pedir al volver a la app o al tirar hacia abajo. No se
  sondea ni se guarda en disco: sin red al abrir, es un error y nunca «vacía».
- **Buscar, ordenar y filtrar se hacen en el teléfono**, sobre esa lista (`src/pantry/filter.ts`). La
  búsqueda ignora mayúsculas y tildes, y mira el nombre y la categoría.
- **«pina» encuentra «Piña», y al revés.** El hogar es compartido y cada persona escribe como quiere:
  una fila de más no molesta, y no encontrar algo hace comprarlo dos veces. Al ordenar, la ñ sí va
  después de la n.
- **La lista es un `SectionList` y basta.** Medido en un Xiaomi con Android 14, versión de producción y
  240 artículos: sin huecos en blanco al desplazar, y entre 4 y 7 % de cuadros tardíos (15 % con gestos
  muy bruscos). Lo que se trababa era escribir: con la ventana de serie, el peor cuadro tardaba 200 ms.
  Con `windowSize` en 5 y `PantryRow` con `memo`, entre 65 y 97 ms.

## Los hogares

`src/household/` tiene los datos y `src/screens/` las pantallas. Las rutas son como las de la web:
`/h/[householdId]/…`.

- **`GET /me` es lo único que dice a qué hogares perteneces.** Una solicitud `APPROVED` no lo prueba:
  sobrevive a una expulsión.
- **`/` decide a dónde vas** (`entry.tsx`). Si falla la carga de los hogares o de las solicitudes, lo
  dice: nunca enseña «no tienes un hogar» sin saberlo.
- **`HouseholdGate` envuelve todo `/h/[householdId]/…`.** Si el hogar no está en tu lista, avisa y
  te lleva a otro.
- **Un 403 o un 404 de `/households/{id}/…` vuelve a pedir `/me`** (`access.ts`, conectado en
  `src/api/client.ts`), y con esa respuesta decide `HouseholdGate`. No expulsa directamente porque un 404 también
  puede ser un producto borrado, y un 403, un cambio de rol: ahí sigues siendo miembro. Las pantallas
  nuevas no tienen que hacer nada.
- **El último hogar se guarda por usuario** (`last.ts`), y solo se usa si sigue en la lista. Se
  escribe de forma síncrona: la entrada lo lee en el mismo instante en que se crea un hogar.
- **Crear un hogar no lo duplica** (`create.ts`). La API no reconoce un envío repetido, así que si no
  llega la respuesta se mira `/me`, y se vuelve a mirar antes de cada intento posterior. La duda se
  guarda en memoria: si la app muere, al abrirla la entrada ya encuentra el hogar.
- **Al unirse se puede pegar el mensaje entero** de «Compartir código»; `join-code.ts` saca el código.
- **La O, la I y la L no se convierten en 0 y 1**: el código tampoco lleva esas cifras. El campo no
  cambia lo tecleado (las mayúsculas se ponen al enviar) porque TalkBack lo releería en cada letra.
- **Los errores de un formulario se dicen con `useAnunciar`** (`components/ui/announce.ts`): una región
  viva que se monta ya con su texto no siempre se lee. Espera un momento para no caer bajo el eco del
  teclado.
- **La sala de espera pregunta cada 15 s** (`useMisSolicitudes`), solo con la pantalla a la vista y la
  app en primer plano: cada consulta mantiene encendido el servidor. Al volver a la app pregunta
  enseguida. No hay avisos con la app cerrada.
- **Que te aceptaron lo dice `/me`** (`waiting.ts`), y la pantalla no salta: aparece «Entrar a…». Al
  ver una aceptación nueva se piden los hogares antes de entregar la lista de solicitudes, para no
  enseñar ni un momento «no tienes un hogar».
- **Se cambia de hogar desde su nombre** (`household-switcher.tsx`), que abre la hoja «Tus hogares».
  Esa pantalla no sondea: puede quedarse abierta horas. El sondeo está en `/requests`, que es la sala
  de espera de quien ya tiene algún hogar.
- **«Solicitudes enviadas» sale si hay alguna pendiente o si la última fue rechazada**; si no, un
  rechazo haría desaparecer la solicitud sin explicarlo.
- **Con una hoja abierta, `BehindSheet` esconde el resto al lector de pantalla** y el foco pasa a su
  título. gorhom no hace ninguna de las dos: TalkBack recorría la pantalla tapada y no llegaba a la
  hoja. Lo hace `BottomSheet`, así que las hojas nuevas no tienen que hacer nada.
- **La hoja se pinta fuera de la navegación** (el proveedor de gorhom está en la raíz): lo que
  necesite `useIsFocused` va en el componente que la abre, no dentro.
- **Tras crear o pedir ingreso se vacía la pila** (`go-home.ts`), para que «atrás» no vuelva al
  formulario. Un hogar recién creado se abre en Hogar esa vez, con el código a la vista; en adelante
  la app abre en Despensa.
- **`Screen` lleva `KeyboardAvoidingView`:** Android ya no encoge la ventana al abrir el teclado, y
  con la fuente grande tapaba el botón sin poder desplazarse hasta él.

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
