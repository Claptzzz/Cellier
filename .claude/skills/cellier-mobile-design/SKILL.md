---
name: cellier-mobile-design
description: Identidad visual y reglas de interfaz de la app móvil de Cellier (Expo, React Native). Úsala antes de crear o cambiar cualquier pantalla, componente, color, tipografía, icono, animación o texto visible de /mobile, y al revisar capturas. Manda sobre cualquier otra skill de diseño cuando se contradicen.
---

# Cellier móvil · sistema de diseño

Cellier ya tiene identidad visual: se decidió y se midió en la web (Incremento 2) y vive en
`docs/design-system.md`. **Esta skill no inventa una estética nueva: traslada la existente a
Android sin perder lo que la hace reconocible.** Si algo de aquí contradice
`docs/design-system.md`, manda el documento y hay que corregir esta skill.

Las skills generales (expo-native-ui, expo-design-system, impeccable u otras) dicen *cómo*
construir bien en React Native. Esta dice *qué* es Cellier. Cuando choquen en lo visual,
gana esta; cuando choquen en lo técnico (rendimiento, APIs de Expo), ganan ellas.

## El producto en una frase

Inventario doméstico compartido que se consulta **de pie en la cocina o en el pasillo del
súper, con una mano y con prisa.** Lenguaje utilitario-preciso, no artesanal-cálido.
Variance baja, motion baja, densidad alta: es una herramienta de consulta, no una landing.

## Color

Tokens semánticos, nunca hex sueltos en un componente. Valores de `docs/design-system.md`:

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| surface | #F3F5F6 | #10161B | fondo de pantalla |
| surface-raised | #FBFCFC | #182128 | tarjetas, hojas |
| surface-sunken | #E4E9EC | #0A0F13 | campos, track de la banda |
| text | #16202A | #E4EBF0 | texto principal |
| text-muted | #5A6B78 | #94A6B3 | secundario |
| border | #CFD8DE | #26333C | hairline decorativa |
| border-strong | #7E888F | #617079 | contorno de controles (3:1) |
| accent | #0A5FBF | #6BB0F5 | **solo herramienta**: botones, enlaces, foco, activo |
| accent-contrast | #FFFFFF | #06121F | texto sobre accent |
| ok | #2B7449 | #5FBE84 | estado suficiente |
| warn | #8A5A00 | #E0A33A | por vencer / bajo |
| danger | #B3372C | #F0796B | vencido / agotado / destructivo |
| danger-contrast | #FFFFFF | #06121F | texto sobre danger |

Fondos de estado (`*-weak`): no son colores de texto y no llevan requisito de contraste
propio. Mismos valores que el documento y que `frontend/src/styles.scss`:

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| accent-weak | #E3EDF9 | #15293C | fondo de activo / selección |
| ok-weak | #E1EFE7 | #142C1F | fondo de estado ok |
| warn-weak | #F6EBD8 | #2E2410 | fondo de estado warn |
| danger-weak | #F8E4E1 | #331917 | fondo de estado danger |

Si el documento tiene un valor distinto, el documento manda.

**La regla que define la paleta:** el azul es el color del utillaje en contacto con
alimentos en cocina profesional, porque casi nada comestible es azul. En Cellier **el azul
marca la herramienta, nunca el contenido.** Los datos del inventario jamás son azules. Verde,
ámbar y rojo están comprometidos por semántica de estado y nunca se usan como acento.

Tema claro, oscuro y "sistema", persistido. En oscuro la elevación se expresa con un salto
de superficie y un borde más claro, no con sombra.

## Tipografía

| Rol | Familia | Regla |
|---|---|---|
| Display | Bricolage Grotesque | solo ≥20, solo títulos de pantalla. Nunca en chips ni botones. Por debajo de 20 sus terminales se emborronan |
| Cuerpo | Geist | todo el texto de interfaz, 15 de base |
| Campos editables | Geist | 16 (`text-control`), sin excepción, aunque el cuerpo sea 15 |
| Cantidades | Geist Mono | cifras tabulares; solo cifras de cantidad y el stepper; alineadas a la derecha en columna |

El nombre del hogar en el chip va a 15 y por tanto en Geist, no en Bricolage.

Las cantidades se leen como un registro: siempre en Mono y nunca con separador de miles en un
campo editable (el texto pintado vuelve a entrar al confirmar y el punto pasaría a ser
decimal: 1500 g se volverían 1,5). La agrupación de miles se queda para lo que solo se lee:
la fila, un resumen, un total. Y al revés: al leer lo que el usuario escribe hay que aceptar
la coma decimal, que es lo que teclea alguien en es-CL.

Respeta el tamaño de fuente del sistema. No desactives el escalado de forma global; si una
cifra rompe la fila al tamaño máximo, acota ese texto concreto con `maxFontSizeMultiplier` y
compruébalo en captura.

## Forma y elevación

- Espaciado con la escala del documento: `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64`. No vale
  cualquier múltiplo de 4: 20 o 28 no están en la escala.
- Radios pequeños. La referencia es la esquina de una etiqueta de conserva, no la de una
  tarjeta de iOS:

  | Radio | Valor | Aplica a |
  |---|---|---|
  | sm | 6 | campo de texto, selector, botón de icono |
  | md | 10 | botón, stepper, fila de inventario |
  | lg | 16 | tarjeta, diálogo, hoja inferior |
  | pill | 999 | solo chip de hogar y badge |
- **Modelo de estante, no de flotación**: nada flota en una despensa, todo se apoya.
  **Sombra solo en el botón flotante y las hojas.** Filas y tarjetas no llevan sombra: se
  apoyan sobre un canto duro de 1px hacia abajo.
- El mecanismo es `boxShadow` con token, nunca la prop `elevation` de Android ni las
  `shadow*` de iOS: `elevation` proyecta la sombra blanda y difusa de Material, que es
  exactamente el look genérico que esta app evita, y no se puede llevar a un token. Los dos
  niveles son los de la web (`frontend/src/styles.scss`):

  | Token | Claro | Oscuro | Uso |
  |---|---|---|---|
  | shadow-1 | `0 1px 0 rgb(22 32 42 / 0.06)` | `none` | canto de estante: filas, tarjetas |
  | shadow-2 | `0 8px 24px -8px rgb(22 32 42 / 0.18)` | `0 8px 24px -8px rgb(0 0 0 / 0.6)` | lo que flota: botón flotante, hojas |

  En oscuro el canto desaparece a propósito: ahí la elevación es el salto de superficie y el
  borde más claro.

## El elemento firma: la banda de nivel

Una banda vertical de 4dp en el canto de entrada de cada fila de despensa. Es lo único por lo
que esta app se recuerda; protégela.

- Altura rellena = cantidad respecto de `parLevel`. Color = estado.
- Lleva **track** de fondo en surface-sunken a altura completa: sin recorrido no se percibe la
  proporción.
- **Sin `parLevel` el relleno es neutro (`border-strong`)**, nunca ok. Un artículo del que no se sabe el
  objetivo no puede verse mejor surtido que uno medido al 75%. Su etiqueta accesible lo dice:
  "hay existencias, sin nivel objetivo definido".
- Como en gris una banda neutra llena y una llena de verdad son iguales, la fila muestra
  "de 340" cuando hay objetivo. Ese texto es el canal redundante.
- No es una barra de progreso: sin porcentaje ni relleno de marca.
- **Nunca en la pantalla del reporte de compras**: allí el denominador es otro
  (desiredQuantity, no parLevel) y ponerlas juntas invita a leerlas como una sola afirmación.
  La completitud del reporte es una barra horizontal con su etiqueta en palabras
  ("3 de 7 productos cubiertos").

## Estado sin depender del color

Cada estado lleva icono con **silueta** propia, no solo tono:

| Estado | Icono Phosphor | Silueta |
|---|---|---|
| ok | `check` | trazo abierto, sin contorno |
| warn | `warning` | triángulo |
| danger | `x-circle` | círculo con aspa |

Warn y danger tienen casi la misma luminancia y en deuteranopía son el mismo amarillo; la
forma y el texto son lo que los separa. Los tonos neutral y accent del badge **no** llevan
icono: no son estados, rotulan categorías ("Alacena", "Plantilla").

Una fila de despensa enseña un solo estado, y "Se acabó" manda sobre el vencimiento. Textos,
tonos y prioridad: "Los badges de una fila de despensa" en `docs/design-system.md`.

**Nunca atenúes contenido con opacidad.** El estado va en el texto, el badge o el tachado: un
producto agotado lleva el badge "Se acabó" (`danger`) y uno ya marcado en el reporte lleva la
casilla marcada y el nombre tachado. La opacidad baja el contraste de toda la fila a la vez (en
la web dejó texto en 2,2:1). Solo se atenúa un control deshabilitado.

Iconos: Phosphor, el mismo set de la web, en peso **regular** (el que usa la web) en toda la
app. Nada de emojis como iconos ni de mezclar sets.

## Tacto y movimiento

- Área táctil mínima **48dp** (guía de Android). Un mínimo escrito (`minHeight`), no un
  relleno que casualmente suma.
- El stepper es el control más usado: botones grandes para el pulgar y el número editable.
  Un toque de háptica ligera por paso, nunca en ráfaga.
- Acciones de fila en hoja inferior. Lo destructivo pide confirmación que **nombra** a qué
  afecta ("Quitar Huevos de la despensa"). Lo reversible no se confirma: si se confirma todo,
  la confirmación deja de significar algo.
- Movimiento solo donde explica un cambio de estado (una fila que se va, una hoja que sube).
  Nada decorativo. Respeta "reducir movimiento" del sistema.

## Estados de pantalla

Cargando, vacía, sin resultados y con error son **cuatro pantallas distintas**. "Vacío" y
"todavía no lo sé" no se confunden jamás: enseñar "tu despensa está vacía" mientras los datos
vienen en camino es decirle al usuario que perdió sus cosas. Mientras no cargó, el estado es
null y se pinta un esqueleto, no un vacío.

Un vacío es una invitación a actuar: dice qué hacer y ofrece el control para hacerlo. Ningún
control sin acción, en ninguna pantalla.

## Avisos que aparecen solos

Lo que aparece o cambia sin que la persona lo toque se anuncia con una región viva, y tiene que
ser **un grupo `accessible`, no un `View` corriente**: en un `View` corriente TalkBack no dice nada
de lo que cambia dentro, aunque lleve `accessibilityLiveRegion`.

```tsx
<View accessible accessibilityLiveRegion="polite">…los textos del aviso…</View>
<Button label="Reintentar" />  {/* fuera: dentro del grupo no se podría enfocar */}
```

Un aviso solo aparece si hay algo que esperar o que hacer. Si todo va bien, no dice nada.

## Texto

Español de Chile, voz de la interfaz, no de una persona.

- Mayúscula solo al inicio. Nunca Title Case.
- Botones con verbo y resultado: "Guardar cambios", no "Enviar". La misma acción se llama
  igual en todo el flujo: el botón "Agregar" produce el aviso "Agregado".
- Los nombres de hogar, producto y receta son libres y su género no se deduce. Concuerda con
  el sustantivo del sistema y deja el nombre en aposición: "Tu hogar está listo. Creaste Casa
  Rivas", nunca "Casa Rivas está listo".
- Los errores dicen qué pasó y cómo seguir, sin disculparse ni ser vagos.
- Etiqueta arriba del campo, siempre. El placeholder es un **valor de ejemplo** (`Casa Rivas`,
  `K7M2QP9X`), nunca la etiqueta, y no termina en "…": un ejemplo con puntos suspensivos se
  lee como un valor truncado.
- Fechas en es-CL.

## Lo que hace que esto parezca genérico — evítalo

- El violeta de Material o el azul por defecto de cualquier librería de componentes.
- Tarjetas blancas con sombra blanda, una debajo de otra.
- Degradados, glassmorphism, ilustraciones de stock en los vacíos.
- Una pestaña "Inicio" con tarjetas de resumen y números grandes con etiqueta pequeña.
- Iconos de distintos sets, emojis como iconos.
- Copiar el layout de iOS en Android o al revés sin pensar en la plataforma.

Antes de dar por buena una pantalla, pregúntate qué la haría indistinguible de cualquier app
de lista de tareas. Si la respuesta es "nada", falta la banda, la columna de cifras o la
regla del azul.

## Cómo se verifica

Una captura es una fotografía, no una comprobación. Para cada pantalla nueva:

1. Capturas con `adb` en claro y oscuro, y con el tamaño de fuente del sistema al máximo.
2. Una en escala de grises (simulación de color de Android): los estados se siguen separando.
3. Mira las capturas y critícalas antes de reportar; si usas la skill `impeccable`, su
   `critique`/`audit` es la revisión, no la dirección estética.
4. Lo que use la cámara, en un teléfono físico.
5. Si algo aparece solo, escúchalo con TalkBack en el teléfono. Un test solo ve las propiedades.
6. Afirma lo que importa, no solo que no reventó: áreas táctiles ≥48dp, la banda presente con
   su track, ningún control sin acción.
