# Política de compatibilidad de la API

Una app instalada puede tener semanas, y sin EAS Update
([ADR 020](adr/020-decisiones-de-la-fase-2.md)) nadie puede corregirla a distancia. El servidor,
en cambio, cambia en cada despliegue. Por eso en `/api/v1` **solo se permiten cambios
aditivos**: la app de hace un mes tiene que seguir funcionando contra el servidor de hoy.

El contrato es [`openapi.json`](openapi.json). De él se generan los tipos del móvil.

## Qué se puede cambiar

| Compatible | Incompatible |
|---|---|
| Añadir un endpoint | Eliminar o mover un endpoint, aunque estuviera marcado como obsoleto |
| Añadir un campo a una respuesta | Eliminar o renombrar un campo de una respuesta |
| Añadir un campo **opcional** a una petición | Añadir uno obligatorio, volver obligatorio uno que no lo era, o eliminarlo |
| Relajar una validación | Endurecerla: una longitud máxima menor, un patrón nuevo |
| Cambiar descripciones y ejemplos | Cambiar el tipo o el formato de un campo |
| | Añadir un valor a un enum **de respuesta** |
| | Cambiar el valor por defecto de un campo o parámetro |
| | Cambiar un `operationId` |

Tres filas que sorprenden:

- **El enum de respuesta.** Parece añadir, pero la app vieja recibe un valor que no conoce y no
  tiene rama para él.
- **El valor por defecto.** La app que omite el parámetro empieza a recibir otra cosa sin haber
  cambiado nada.
- **El `operationId`** no viaja por la red y no rompe a ninguna app instalada, pero es el nombre
  de la función en el cliente generado. Va fijado en `@Operation`, así que renombrar el método
  Java no lo toca. `OpenApiContractTest` exige que cada operación tenga el suyo.

## Lo que el CI no ve

La comparación es de forma, no de significado. **Pasan en verde y rompen igual**:

- que un campo conserve nombre y tipo pero signifique otra cosa (cantidad en gramos en vez de en
  la unidad del producto);
- que un endpoint empiece a responder un error nuevo ante una petición que antes aceptaba;
- que un campo marcado como `required` empiece a faltar sin que nadie cambie la anotación. Las
  respuestas omiten los nulos, y `required` lo escribe una persona: nada comprueba que sea cierto.

Eso lo tiene que ver quien revisa la PR.

### Qué campos de respuesta llevan `required`

Solo los que vienen **siempre**, en todas las operaciones que devuelven ese esquema. Uno que
puede ser nulo se omite, así que es opcional. Quitar un `required` es incompatible; añadirlo, no:
ante la duda, se deja sin marcar.

Que la columna sea `NOT NULL` no basta. Hibernate rellena los `id` y las fechas al volcar a la
base, y si el servicio monta la respuesta antes, salen nulos y se omiten. Por eso los casos de
uso que escriben vuelcan antes de responder; `RespuestasCompletasIntegrationTest` lo comprueba.

`PantryItem.parLevel` es el único que viene siempre y puede valer `null` (D4): lleva `required` y
tipo `["number", "null"]`.

## Cómo se comprueba

1. **El build exporta la especificación.** `./mvnw verify`, desde `backend/`, reescribe
   `docs/openapi.json` (`OpenApiContractTest`). Se sube en la misma PR que cambia la API.
2. **El job Backend comprueba que está al día.** Si el archivo generado difiere del subido,
   falla.
3. **El job Contrato lo compara** con el de la rama de destino usando
   [oasdiff](https://github.com/oasdiff/oasdiff). Antes comprueba que el comparador sabe fallar
   (`.github/scripts/probar-comparador.sh`).

En local, con [oasdiff](https://github.com/oasdiff/oasdiff/releases) en el `PATH` y la versión
que fija `ci.yml`:

```bash
.github/scripts/comparar-contrato.sh origin/main
```

### Por qué hay niveles propios

`.github/oasdiff-niveles.txt` sube a error trece reglas que oasdiff solo trata como
informativas. La que más importa es `response-optional-property-removed`: con los niveles de
fábrica, **eliminar un campo de respuesta que no sea `required` pasa en verde**. Las demás son las eliminaciones «tras marcarlo como
obsoleto», los valores por defecto y el `operationId`.

## Si de verdad hay que romper algo

Primero, comprobar que hace falta. Casi siempre hay una versión aditiva:

| Quiero | En vez de romper |
|---|---|
| Renombrar un campo | Añadir el nuevo y seguir enviando el viejo con el mismo valor |
| Cambiar un tipo | Añadir un campo con otro nombre y el tipo nuevo |
| Exigir un campo nuevo | Aceptarlo como opcional y decidir en el servidor qué pasa si falta |
| Añadir un estado a un enum | Un campo nuevo con el detalle; el viejo sigue con el valor conocido más cercano |

Si aun así hay que romper:

1. **Se discute antes de escribir código** y queda un ADR con el motivo.
2. El endpoint cambiado se publica en **`/api/v2`**. Solo ese, no toda la API.
3. El de `/api/v1` **sigue funcionando** y se marca con `deprecated = true` en `@Operation`.
   Marcarlo es compatible.
4. El móvil pasa a `/api/v2` y se publica una versión nueva.
5. El de `/api/v1` se retira cuando ya no quede ninguna app instalada que lo use. El CI lo
   rechazará, y ahí toca una excepción explícita, en esa misma PR y a la vista de quien la revisa.

### Excepciones

Un archivo en `.github/excepciones-contrato/` autoriza cambios concretos, uno por línea
(`--err-ignore` de oasdiff), con un comentario que explica por qué. Se llama como el sha256 del
`docs/openapi.json` **del que parte** el cambio:

```bash
git show origin/main:docs/openapi.json | sha256sum
```

El comparador solo lo aplica contra esa base, así que sirve una vez: al entrar en `main`, la base
ya es otra. El detalle completo sigue saliendo en el log, y cualquier otro cambio incompatible de
la misma PR falla igual. Si `docs/openapi.json` cambia en `main` antes de mergear, el hash deja de
coincidir y hay que volver a justificarla.

La única hasta hoy es la de `parLevel` (2026-12-24): el servidor ya enviaba `null` y la
especificación no lo decía. Se permitió porque no había ninguna app instalada. Ese argumento
**caduca con la primera**.

Nunca se arregla un rojo de este job bajando un nivel en `oasdiff-niveles.txt`: eso no autoriza
un cambio, apaga la comprobación para todos los que vengan después.
