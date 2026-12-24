# Trampas ya encontradas

Detalle del contexto permanente de [CLAUDE.md](../../CLAUDE.md). Cada una costó al menos un
incidente; no vuelvas a caer. Las del frontend web están contadas con más detalle en
[frontend-orden-de-ejecucion.md](../frontend-orden-de-ejecucion.md) y
[design-system.md](../design-system.md).

## Backend

- Un parámetro comparado con null no tiene tipo inferible y Postgres lo trata como bytea.
  Se resuelve partiendo la consulta, no con `is null`. Con más de dos filtros, Specification.
- Hibernate emite los INSERT antes que los DELETE en la misma descarga: reemplazar una
  colección hija choca contra el índice único. Reconcilia en vez de vaciar y rellenar.
- Los `id` y las fechas (`@CreationTimestamp`, `@UpdateTimestamp`) se rellenan al volcar a la
  base, no en `save()`. Una respuesta montada antes los pierde sin error, porque la API omite los
  nulos, o devuelve el `updatedAt` anterior. Vuelca (`saveAndFlush`, `flush`) antes de responder.
- Una excepción que sale de un `@Transactional` deshace lo que se escribió antes de lanzarla.
  Escribir y rechazar en el mismo caso de uso (revocar sesiones y responder 401) necesita
  `noRollbackFor` en **todos** los métodos transaccionales que atraviesa la excepción. Un
  repositorio falso no lo detecta: hay que mirar la fila en PostgreSQL.
- Una aserción sobre el cuerpo sin comprobar antes el status manda a buscar al sitio
  equivocado. `TestConventionsTest` lo comprueba sobre el código fuente; respétalo.

## Frontend: igualdad por referencia decidiendo si algo ocurre

Tres caras de la misma causa, ya documentadas: las señales comparan con `Object.is`, así que
un `computed` que devuelve el mismo primitivo no notifica; `[value]` solo escribe el DOM
cuando el valor cambia entre comprobaciones; `writeValue` actualizaba la señal sin tocar el
elemento. Solución uniforme: `mirrorToNative` en `shared/ui/native-value.ts`. Úsalo en
cualquier `ControlValueAccessor` nuevo y no enlaces `[value]` a la vez.

## Frontend: orden de ejecución

- `redirectTo` funcional corre ANTES que cualquier `canActivate`. El estado del que dependen
  las redirecciones va en `provideAppInitializer`.
- Las señales derivadas de `NavigationEnd` están obsoletas dentro de un guard: ahí se resuelve
  por el id de la propia ruta. `isAdmin()` es solo para plantillas.
- Un `effect` que llama a algo con guarda depende también de esa guarda y se redispara con su
  propia escritura. Lo que se lee para decidir va fuera con `untracked`; lo que se lee para
  trabajar, dentro.
- `NgModel` dentro de un `<form>` aplaza el paso de vista a modelo. Los controles con estado
  propio van standalone.

## Frontend: bloque contenedor

Tres incidentes: `backdrop-filter` en un ancestro, un `<dialog>` sin `margin: auto`, y un
host con `display: contents`. Todo componente que posicione algo en absoluto comprueba su
propio `offsetParent`, no lo supone. Y `min-width` gana siempre a `max-width`.

## Frontend: otras

- `align` es un atributo HTML de presentación: un input con ese nombre escrito estático deja
  `align="end"` en el DOM y Chromium lo traduce a `text-align` heredado.
- `aria-disabled` sobre un `<a>` solo lo anuncia; sigue navegando. Un enlace deshabilitado
  tiene que caer a `<button disabled>`.
- Sin agrupación de miles en campos editables: el texto pintado vuelve a entrar al confirmar
  y el separador cambia de significado. Vale también en el móvil.
- Inputs a 16px sin excepción: Safari en iOS hace auto-zoom por debajo.
- Áreas táctiles: mínimo escrito con `var(--touch-min)`, no relleno que casualmente suma. En
  el móvil el mínimo es 48dp (regla 22).
- Los patrones de interceptación del arnés se acotan a `/api/`: un patrón ancho intercepta
  también la navegación.
