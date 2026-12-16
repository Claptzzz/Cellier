# ADR 020 — Decisiones de base de la fase 2: app móvil y backend en Azure

- **Estado:** aceptada
- **Fecha:** 2026-12-15
- **Ámbito:** `/mobile` entero; despliegue del backend

## Contexto

La web (incrementos 0 a 13) está cerrada y desplegada en Railway. La fase 2 añade una app
móvil en `/mobile` (Expo, React Native, TypeScript) y mueve el backend a Azure. El backend y la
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
8. **La app cubre el uso diario y la administración se queda en la web.** El móvil sirve lo
   que se hace con el teléfono en la mano. La gestión del hogar, sus miembros y roles, y de la
   cuenta sigue siendo de la web.
9. **Backend en Azure Container Apps, con Azure Database for PostgreSQL Flexible Server.**
   La misma imagen de contenedor que hoy va a Railway.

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
7. **El alcance del móvil se mide contra el punto 8**: una pantalla de administración en el
   móvil necesita una decisión nueva, no un incremento más.
8. **Toda operación contra la suscripción de Azure va por la regla 21**: la infraestructura
   se escribe como código y el usuario confirma cada comando antes de ejecutarlo. Hasta la
   migración, Railway sigue siendo el destino descrito en el README.
