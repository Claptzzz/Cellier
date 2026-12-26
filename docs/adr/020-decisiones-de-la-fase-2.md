# ADR 020 — Decisiones de base de la fase 2: app móvil y backend en Azure

- **Estado:** aceptada
- **Fecha:** 2026-12-15
- **Ámbito:** `/mobile` entero; despliegue del backend

## Contexto

La web (incrementos 0 a 13) está cerrada; al tomar esta decisión corría en Railway.
La fase 2 añade una app móvil en `/mobile` (Expo, React Native, TypeScript) y mueve el backend a Azure. El backend y la
web siguen siendo el mismo JAR.

La app móvil cambia dos supuestos de la fase 1. El primero: **hay clientes que no se
actualizan solos**; una app instalada puede tener semanas, así que el contrato de `/api/v1`
pasa a ser solo aditivo (regla 19 de `CLAUDE.md`). El segundo: **el uso cambia de sitio**; la
despensa se consulta de pie en la cocina o en el pasillo del súper, con una mano y con prisa.

Antes de escribir la primera pantalla hay que fijar las piezas que, cambiadas después,
obligarían a rehacer la app: plataforma, forma de compilar, navegación, acceso a datos,
estilos, iconos, alcance y dónde corre el backend. Las skills de Expo instaladas empujan
varias de ellas en otra dirección (builds en la nube de EAS, Material You, SF Symbols), así que
la decisión tiene que quedar escrita.

## Decisión

1. **Android primero.** Es la plataforma que se verifica en cada incremento: áreas táctiles
   de 48dp, guía de Android, capturas con `adb`. iOS no se bloquea a propósito, pero no se
   verifica en la fase 2 salvo que se decida explícitamente.
2. **Builds locales con development client, sin EAS.** La app se compila en la máquina de
   quien desarrolla (`npx expo run:android`, o `prebuild` y Gradle) con `expo-dev-client`. No
   se usan EAS Build, EAS Update, EAS Workflows, EAS Submit ni el simulador en la nube de EAS.
3. **Expo Router** para la navegación, con rutas por archivo. El móvil no tiene rutas de
   servidor (`+api.ts`): el único backend es el de Spring.
4. **TanStack Query** para todo acceso a la API: caché, reintentos, estados de carga y error.
5. **Tipos de la API generados desde `docs/openapi.json`.** El móvil no define a mano ningún
   tipo de la API (regla 20). Si un tipo generado no sirve, se corrige la anotación en el
   backend y se regenera la especificación.
6. **Sin NativeWind** ni ninguna otra capa de clases de utilidad. Estilos de React Native con
   los tokens de `docs/design-system.md`.
7. **Iconos Phosphor**, el mismo set que la web, en peso regular. Ni SF Symbols, ni Material
   Symbols, ni emojis.
8. **La app cubre el uso diario; la web, lo que se hace pocas veces o tiene consecuencias
   para otros miembros.** Ese es el criterio, y una función nueva se clasifica con él antes
   de escribirla:

   1. **Va a la web**, siempre, si cambia el acceso, el rol o la pertenencia de **otra
      persona** al hogar, o si destruye de forma irreversible una cuenta o un hogar entero.
      Esta pregunta va primero y gana a las demás.

      El contenido compartido del hogar (despensa, plantillas, recetas, catálogo) no cuenta
      aquí aunque otros lo vean cambiar: moverlo es justo el uso diario que la app existe
      para servir. Sin esta precisión, consumir un artículo «afectaría a otros» y la app se
      quedaría vacía.
   2. Si no, **va a la app** si cumple una de estas tres:
      - es de uso diario, de las que se hacen con el teléfono en la mano;
      - sin ella la app no se puede empezar a usar o no se puede dejar de usar con
        seguridad: entrar, salir, conseguir un hogar;
      - es una preferencia de cómo se ve o se comporta la propia app.
   3. Si no cumple ninguna, es de las que se hacen pocas veces: **va a la web**.

   Aplicado a la cuenta y al hogar:

   | App | Web |
   |---|---|
   | Iniciar y cerrar sesión | Aprobar y rechazar solicitudes de ingreso |
   | Crear un hogar | Cambiar el rol de un miembro |
   | Unirse a un hogar por código | Expulsar a un miembro |
   | Sala de espera de una solicitud propia | Regenerar el código de ingreso |
   | Ver y compartir el código de ingreso | Borrar el hogar |
   | Cambiar de hogar | Dar de baja la cuenta |
   | Cambiar el tema | Exportar los datos |

   Cómo sale cada fila: crear un hogar y unirse a uno se hacen pocas veces, pero sin ellos la
   app no se puede usar. El tema es una preferencia de la propia app. El código lo ve en la app
   todo el que la API deja verlo, que hoy es cualquier miembro, y puede compartirlo: conocerlo no
   da acceso, porque un administrador tiene que aceptar la solicitud. Se comparte como texto y no
   como un enlace que abra la app (decidido en M2). Aprobar, rechazar, cambiar roles y expulsar
   deciden el acceso de otra persona. Regenerar el código invalida el anterior para todos, y
   borrar el hogar y dar de baja la cuenta son irreversibles: todos van a la web por la
   pregunta 1. Exportar los datos no afecta a nadie
   ni es irreversible, pero se hace pocas veces y no cumple ninguna de las tres de la
   pregunta 2.

   **Excepción: el objetivo, el vencimiento y quitar un artículo van en la app** (decidida en M3,
   el 2026-12-26). Fijar un objetivo o quitar un artículo se hace pocas veces, y por la pregunta 3
   irían a la web. Pero la web no tiene pantalla para ninguna de las tres cosas, así que hoy no se
   podrían hacer en ningún sitio, y sin objetivo la banda de nivel nunca enseña una proporción. Que
   la web no las tenga es una deuda, anotada en
   [frontend-verificacion.md](../frontend-verificacion.md).
9. **Backend en Azure Container Apps, con Azure Database for PostgreSQL Flexible Server.**
   Una sola imagen de contenedor con la API y la web. La migración está hecha (diciembre de
   2026): CI en verde en `main` sube la imagen a `ghcr.io` y el despliegue es manual, con
   `infra/desplegar.sh`. Hay una sola revisión, que cada despliegue reemplaza. El detalle
   está en [infra/README.md](../../infra/README.md).

10. **Inicio de sesión con Google: módulo nativo propio sobre Credential Manager** (añadida el
   2026-12-25). Es la biblioteca vigente de Google (`androidx.credentials` y `googleid`), y lo que
   la app necesita de ella cabe en un archivo de Kotlin. Lo que se descartó:
   - `@react-native-google-signin/google-signin`, la versión gratuita: en Android va sobre el SDK
     antiguo de Google, obsoleto. Credential Manager solo está en la de pago.
   - `react-native-nitro-google-signin`: usa Credential Manager, pero añade otro runtime nativo
     (Nitro) y unas 1.800 líneas de Kotlin para un botón. Es la alternativa si el módulo propio
     diera problemas.
   - `react-native-credentials-manager`: sigue en 0.x y depende de una versión alfa de
     `androidx.credentials`.

   **iOS necesitará su equivalente.** Credential Manager solo existe en Android: el día que se
   compile para iOS hay que escribir la parte nativa con el SDK de Google para iOS, detrás de la
   misma interfaz de JavaScript, y crear su cliente OAuth.

   **El botón no usa Google Sans.** La
   [guía de marca](https://developers.google.com/identity/branding-guidelines) la pide, pero el
   archivo pesa 2,1 MB (`@expo-google-fonts/google-sans` 0.4.5, peso medio) y serviría para un solo
   texto. Usamos Geist Medium, que ya está en la app, con el tamaño de la guía (14/20). El logo, sus
   colores y los del botón sí son los suyos. Se revisa si Google lo exige al verificar la app.

## Consecuencias

1. **No hay coste de builds en la nube, pero cada persona necesita el SDK de Android y un
   JDK.** Una build depende de la máquina que la hace; `mobile/README.md` tiene que decir con
   qué versiones se compila.
2. **El número de versión de la app lo lleva el repositorio**, en la configuración de Expo, no
   un servidor de EAS (`appVersionSource: "remote"` queda descartado). Subirlo es parte del
   cambio que publica una versión.
3. **Sin EAS Update no hay actualizaciones por aire.** Una corrección llega solo con una build
   nueva instalada, lo que refuerza la regla 19: el backend no puede romper a una app vieja.
4. **Expo Go no basta.** El inicio de sesión nativo con Google no está incluido en Expo Go y
   pide un development client desde M0. Las skills de Expo que dicen
   "prueba primero en Expo Go" no aplican aquí.
5. **Las skills de Expo y de impeccable que proponen colores dinámicos de Material You, SF
   Symbols, sombras de `elevation` o rampas tipográficas propias quedan subordinadas a
   `docs/design-system.md`** a través de la skill `cellier-mobile-design` (regla 25).
6. **Un cambio en el backend que el móvil necesite pasa antes por OpenAPI.** El orden de un
   incremento con API nueva es: endpoint y anotaciones, especificación regenerada en
   `docs/openapi.json`, tipos regenerados en el móvil, pantalla.
7. **El alcance del móvil se mide contra el criterio del punto 8**, no contra la tabla: la
   tabla es el criterio aplicado a lo que existía el día de este ADR. Una función que el
   criterio manda a la web y se quiera en la app necesita una decisión nueva, no un
   incremento más. La app no puede quedarse sin una función de la columna de la izquierda:
   sin cerrar sesión, por ejemplo, un teléfono compartido o perdido deja el hogar abierto.
8. **Toda operación contra la suscripción de Azure va por la regla 21**: la infraestructura
   se escribe como código y el usuario confirma cada comando antes de ejecutarlo.
