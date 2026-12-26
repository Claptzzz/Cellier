# Cellier

Cellier administra la despensa compartida de un hogar. Es un proyecto universitario de
arquitectura de sistemas.

- **Web (fase 1, cerrada y desplegada):** Angular 22 + Spring Boot 4.1 + PostgreSQL 16,
  empaquetados en un único JAR. API REST documentada con OpenAPI.
- **Fase 2, en curso:** app móvil en `/mobile` (Expo, React Native, TypeScript). El backend
  ya está migrado a Azure (Container Apps + PostgreSQL Flexible Server): CI en verde en
  `main` sube la imagen (si cambió algo que entre en ella) y el despliegue es manual, con
  `infra/desplegar.sh`. `/backend` y
  `/frontend` siguen igual; la web se mantiene dentro del JAR. Las
  decisiones de base de la fase están en
  [ADR 020](docs/adr/020-decisiones-de-la-fase-2.md).

Hay mucho decidido. Lee este archivo entero antes de proponer nada, y si vas a decidir algo
que huela a decidido, búscalo antes en los documentos del índice de abajo.

## Reglas permanentes, sin excepciones

 1. NO ejecutes git commit, push, merge ni branch. El control de versiones lo lleva el
    usuario a mano. Tu trabajo termina cuando el código compila, los tests pasan y has
    enseñado la salida real.
 2. NO añadas líneas Co-authored-by, ni "Generated with", ni firmas de agente en ningún
    sitio.
 3. Trunk-Based Development. Antes de escribir código propón el corte en PRs, cada uno
    mergeable el mismo día y verificable solo. Si un encargo previo se convierte en algo más
    grande de lo que parecía, entrégalo como cambio propio en vez de mezclarlo con la
    funcionalidad nueva.
 4. Nunca inventes versiones de dependencias. Verifícalas contra el registro real.
 5. Todo endpoint nuevo se documenta en OpenAPI con ejemplos de todas sus respuestas,
    incluidos los errores, en el mismo cambio en que se crea.
 6. Todo endpoint con householdId pasa por HouseholdAccessService al inicio del caso de uso.
    Un hogar del que el usuario no es miembro responde 404 con el MISMO cuerpo que uno
    inexistente. El 403 es solo para el miembro con rol insuficiente.
 7. Las entidades JPA no salen ni entran por los controllers. Siempre DTOs con Bean
    Validation.
 8. El esquema se cambia solo con migraciones Flyway nuevas. Nunca edites una ya aplicada.
    ddl-auto=validate. Y las migraciones SOLO AMPLÍAN: columnas nuevas que admiten nulos,
    tablas nuevas, índices. Borrar o renombrar va en dos pasos, en despliegues distintos,
    cuando ya no lo usa ni la versión en marcha ni la anterior. Redesplegar el SHA anterior es
    la única vuelta atrás, y solo funciona si el esquema nuevo sigue sirviendo a la versión
    vieja. Es la regla 19 aplicada a la base; los casos, en
    [docs/reglas-esquema.md](docs/reglas-esquema.md), sección 7.
 9. Frontend: Angular standalone, signals, zoneless, control flow nuevo. Sin NgModules, sin
    `any`, sin console.log en el código entregado.
10. En la web, todo lo visual funciona en 375px y 1440px, en tema claro Y oscuro, y al 200%
    de zoom. En el móvil, todo lo visual funciona con el tamaño de fuente del sistema al
    máximo, en tema claro Y oscuro, y en escala de grises.
11. Al terminar: qué archivos tocaste, cómo se verifica a mano, y el mensaje de commit
    sugerido en Conventional Commits (solo el texto, no lo ejecutes). En cada informe van también
    todo lo que encontraste, aunque no se haya pedido ni arreglado, y el resultado de lo que
    dejaste corriendo; si no ha terminado, dilo.
12. Ejecuta tú mismo los criterios de aceptación y pega la salida real. No des por hecho
    que algo funciona porque el código se ve correcto. Incluye arrancar la aplicación contra
    la base de datos real, no solo compilar.
13. Si un diseño o mockup necesita un dato que el backend no tiene, decláralo antes de
    escribir código. No introduzcas requisitos de esquema por la vía de un wireframe.
14. Ningún default de application.yml puede contradecir un valor de docker-compose.yml o
    .env.example.
15. Un test que pasa a la primera es sospechoso. Falsifícalo: quita la protección que dice
    comprobar y verifica que falla. Si sigue pasando, no probaba nada. Esto ya ha cazado
    cuatro tests falsos en este proyecto.
16. Lo mismo vale para los scripts del arnés. Una herramienta que solo sabe decir que sí no
    se distingue de una rota. Un caso que no se puede ejercitar se reporta como error, nunca
    se omite en silencio.
17. No entregues controles muertos: un botón sin acción o un enlace a una ruta inexistente
    es peor que no ponerlo.
18. Cuando algo que pida el usuario sea incorrecto, díselo con evidencia en vez de obedecer.
    Ha pasado varias veces y las correcciones fueron acertadas.

### Fase 2: móvil y Azure

19. CONTRATO DE LA API. Hay clientes que no se actualizan solos: una app instalada puede
    tener semanas. En /api/v1 solo se permiten cambios ADITIVOS. Prohibido renombrar o
    eliminar campos o endpoints, volver obligatorio un campo de petición que era opcional,
    cambiar tipos o el significado de un valor existente. El CI lo comprueba; si hace falta
    romper algo, se discute antes y va a /api/v2.
20. El móvil NUNCA define a mano tipos de la API. Se generan desde la especificación
    OpenAPI versionada en el repo. Si un tipo generado no sirve, se arregla la anotación en
    el backend, no se parchea en el cliente.
21. Ninguna operación contra la suscripción de Azure (az deployment, az containerapp,
    crear o borrar recursos) se ejecuta sin que el usuario la confirme en el chat. Escribes
    la infraestructura como código y el comando; el usuario lo ejecuta o te dice que lo
    hagas.
22. Móvil: Android primero. Áreas táctiles de 48dp mínimo, que es la guía de Android
    (en la web eran 44px). Tokens y tipografías salen de docs/design-system.md; no se
    inventa paleta nueva.
23. Móvil: los tokens de sesión van en almacenamiento seguro del sistema
    (expo-secure-store), nunca en AsyncStorage.
24. Móvil: todo lo que requiera cámara se verifica en un dispositivo físico. El emulador
    finge la cámara y no prueba nada sobre lectura de códigos.
25. Antes de crear o tocar cualquier pantalla o componente de /mobile, carga
    cellier-mobile-design. Manda en lo visual sobre cualquier otra skill; en lo técnico
    mandan las de Expo y Callstack. impeccable solo se usa para revisar (critique,
    audit, polish), nunca para decidir la estética.
26. Nunca leas ni imprimas archivos con secretos (gradle.properties, keystores, .env,
    .env.local), tampoco desde un script ni para sacar solo un dato como la longitud. Para
    comprobar que una clave existe, usa `grep -c` sobre su nombre, sin mostrar el valor. Si
    hay que saber si el valor es correcto, lo dice el programa que lo usa (la build, el
    arranque) o lo comprueba el usuario. `.claude/settings.json` bloquea la lectura directa con
    la herramienta Read, pero no un comando de terminal: para eso está esta regla.
27. Antes de capturar pantalla o grabar en el teléfono, comprueba que "No molestar" esté activo
    (`adb shell settings get global zen_mode`; `0` es apagado). Si no lo está, pídeselo al
    usuario y espera; no lo actives tú. Si igual se cuela una notificación, borra la captura y
    no transcribas su texto. Si aparece un diálogo de permisos del sistema, de cualquier app, no lo
    toques: detente y pide al usuario que lo responda. Todo script que toque o deslice en el
    teléfono comprueba antes de CADA gesto que Cellier (o la app de prueba) está en primer plano, y
    se detiene si no. No basta con comprobarlo al principio.

Las lecciones de la fase web siguen aplicando: "vacío" contra "todavía no lo sé"; un test
que pasa a la primera se falsifica; una herramienta que solo dice que sí no se distingue de
una rota; ningún control muerto; la documentación va donde se lee.

Si algo parece ambiguo o contradictorio, pregunta antes de asumir.

## Invariantes que no se negocian

**Aislamiento por hogar.** Es el riesgo central del proyecto. Toda tabla que guarde su propio
household_id y referencie otra tabla de hogar lleva la clave foránea al PAR
(id, household_id), no solo al id. Así una fila cruzada entre hogares es imposible incluso
con SQL directo. Aplica a pantry_items, template_items y recipe_ingredients. Verifícalo
siempre con INSERT directo, no solo con un test de servicio.

**Unidad canónica por producto** ([ADR 015](docs/adr/015-unidad-canonica-por-producto.md)).
Cada producto define una unidad y no hay conversión. Comparar lo que hay con lo que hace
falta es una resta. La unidad no se puede cambiar una vez creado el producto.

**La cantidad es la suma de los movimientos (D1).** Gobierna el módulo de despensa: consumir
registra lo gastado y no lo pedido, un ajuste sin cambio no escribe fila, y la comprobación
de versión va antes de tocar nada para que una escritura rechazada no deje su movimiento.

**Relativo contra absoluto (D2).** consume y restock son deltas y componen en cualquier orden.
El PATCH de cantidad exacta es absoluto y viaja con la versión leída; si no coincide, 409 con
currentVersion y currentQuantity en el cuerpo.

**parLevel y desiredQuantity son dos números (P2).** Con varias plantillas por hogar no hay
derivación que sobreviva. El reporte no lee par_level y la API no llama igual a las dos
cosas. Un test fija esa divergencia como deseada: no lo "arregles".

**Roles en BD, no en el token** ([ADR 014](docs/adr/014-roles-en-bd-no-en-token.md)). La
expulsión tiene efecto inmediato. La respuesta de refresh trae la lista de hogares fresca.

**"Vacío" y "todavía no lo sé" son estados distintos.** Confundirlos produce decisiones
tomadas sobre información que aún no existe. Ha mordido cuatro veces: en el guard de rutas,
en la raíz de la app, en la banda de nivel y en el estado de la lista.

## Dónde viven las reglas: léelas antes de tocar su módulo

| Documento | Qué tiene |
|---|---|
| [docs/reglas-hogares.md](docs/reglas-hogares.md) | R1–R8: invariantes de hogar, roles y solicitudes. Orden de adquisición de bloqueos pesimistas |
| [docs/reglas-sesion.md](docs/reglas-sesion.md) | S1–S4: rotación del refresh token, ventana de gracia y el escenario del móvil que la motiva |
| [docs/reglas-esquema.md](docs/reglas-esquema.md) | Invariantes del esquema. La regla de la FK compuesta. La trampa del bytea en consultas con parámetro null. Las migraciones solo amplían |
| [docs/reglas-despensa.md](docs/reglas-despensa.md) | D1–D12. El invariante del módulo y la distinción entre escritura relativa y absoluta |
| [docs/reglas-plantillas.md](docs/reglas-plantillas.md) | P1–P5 (más P2b). Por qué parLevel y desiredQuantity no se unifican |
| [docs/reglas-recetas.md](docs/reglas-recetas.md) | RC1–RC9. Disponibilidad READY/MISSING calculada en la base |
| [docs/design-system.md](docs/design-system.md) | Trece tokens con sus ratios WCAG más cuatro fondos de estado. Tipografía, radios, elevación, reglas de copy y de campos editables |
| [docs/arquitectura.md](docs/arquitectura.md), [docs/modelo-datos.md](docs/modelo-datos.md) | Visión del monolito modular y el esquema |
| [docs/openapi.json](docs/openapi.json) | La especificación OpenAPI versionada: de ella salen los tipos del móvil (regla 20). La regenera `./mvnw verify`; no se edita a mano |
| [docs/politica-compatibilidad-api.md](docs/politica-compatibilidad-api.md) | Qué cambio de API es compatible, qué comprueba el CI, qué no puede ver y qué hacer si hay que romper algo (regla 19) |
| [docs/frontend-orden-de-ejecucion.md](docs/frontend-orden-de-ejecucion.md) | Las trampas de framework ya encontradas en la web |
| [docs/frontend-verificacion.md](docs/frontend-verificacion.md) | Qué afirma cada script del arnés y qué deudas quedan |
| [docs/adr/](docs/adr/) | ADR 009–020, decisiones formales escritas |
| [docs/adr/020](docs/adr/020-decisiones-de-la-fase-2.md) | Decisiones de base de la fase 2: Android primero, builds locales sin EAS, Expo Router, TanStack Query, tipos desde OpenAPI, sin NativeWind, Phosphor, alcance del móvil, Azure |
| [infra/README.md](infra/README.md) | Bicep de Azure: qué crea y por qué cabe en el gratuito, la regla de firewall, los logs, las extensiones permitidas de Postgres, el despliegue manual, la revisión única y el arranque en frío |
| [mobile/README.md](mobile/README.md) | Skills del móvil, cómo instalarlas, cómo compilar y firmar la app, los parches propios y cómo despierta al servidor |

Detalle para agentes, enlazado desde aquí para no cargarlo entero en cada sesión:

- [docs/agentes/trampas.md](docs/agentes/trampas.md): trampas de backend y frontend ya
  encontradas. Léelo antes de tocar Hibernate, consultas con filtros opcionales, señales,
  guards o componentes posicionados.
- [docs/agentes/arnes.md](docs/agentes/arnes.md): los scripts del arnés de verificación de
  la web y sus reglas.

## Estado

Backend: módulos identity, household, catalog, pantry, template, recipe y shared.
Migraciones V1 baseline · V2 identity · V3 household · V4 pantry · V5 templates ·
V6 recipes · V7 refresh_token_grace; la siguiente es V8. Las deudas con nombre de la web están en
[docs/frontend-verificacion.md](docs/frontend-verificacion.md).
