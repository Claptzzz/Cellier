# Cellier en Azure

Infraestructura como código del backend de Cellier (API + SPA en la misma imagen) en una
suscripción **Azure for Students**. Todo está dimensionado para caber en los servicios
gratuitos. Cada comando de este documento lo ejecuta una persona, nunca un agente sin
confirmación (regla 21 de `CLAUDE.md`).

| Recurso | Qué es | Por qué no cuesta |
|---|---|---|
| Container App `cellier` | 0,5 vCPU, 1 GiB, de 0 a 1 réplica | Plan de consumo: cada mes y por suscripción son gratis 180 000 vCPU-s, 360 000 GiB-s y 2 millones de peticiones. Con escala a cero solo se consume mientras hay tráfico |
| Entorno `cellier-env` | Entorno **express** (`environmentMode: Express`), sin VNet. Azure lo creó así; ver [Logs del sistema: deuda](#logs-del-sistema-deuda) | Express usa el modelo de precios de consumo de Container Apps, sin cuota por entorno (*Azure Container Apps express overview*) |
| Log Analytics `cellier-logs` | Logs de la consola, 30 días. Los del sistema no llegan | Ver [Logs](#logs-log-analytics-con-tope-diario) |
| PostgreSQL `cellier-pg-<sufijo>` | Flexible Server, Burstable **B1MS**, PostgreSQL 16, 32 GB | La oferta de 12 meses cubre 750 h/mes de B1MS (un servidor encendido todo el mes son 744 h), 32 GB de almacenamiento y 32 GB de backup |

> **Los 12 meses gratis son para clientes nuevos de Azure** ("new Azure customers only", en
> la página de Azure for Students). Pasados esos 12 meses, el B1MS se cobra del crédito. Sin
> tarjeta asociada, la suscripción de estudiante se desactiva al agotar el crédito: no
> genera una factura, pero la aplicación se apaga.

Lo que **no** se activa, porque saldría del gratuito: autocrecimiento del almacenamiento,
alta disponibilidad, backup geo-redundante y perfiles dedicados de Container Apps.

> **Estado: el despliegue es manual.** La infraestructura está desplegada y la app corre,
> pero la identidad con la que GitHub Actions entra en Azure no se puede crear: el tenant
> de Entra de la universidad superó su cupo de objetos de directorio. Cada push a `main`
> con CI en verde sube la imagen a `ghcr.io` y deja en el resumen del workflow el comando
> para desplegarla con [`infra/desplegar.sh`](desplegar.sh). Ver
> [Despliegue manual](#despliegue-manual-el-tenant-no-deja-crear-la-identidad).

## Orden del primer despliegue

El Bicep necesita una imagen que ya exista en `ghcr.io`, y esa imagen la construye el
workflow de despliegue. Por eso el primer despliegue sigue este orden:

1. [Preparar la suscripción](#1-preparar-la-suscripción) (una vez).
2. [Validar el Bicep sin desplegar](#2-validar-sin-desplegar).
3. Mergear el workflow de despliegue (`.github/workflows/deploy-azure.yml`) en `main`. Su
   primera ejecución sube la imagen a `ghcr.io/claptzzz/cellier:<sha>`. Como la variable
   `AZURE_OIDC_ENABLED` no está definida, no toca Azure: el job *despliegue manual
   pendiente* deja la imagen y el comando para desplegarla en el resumen de la ejecución.
4. [Hacer público el paquete de ghcr.io](#hacer-público-el-paquete-de-ghcrio).
5. [Crear el grupo de recursos y desplegar](#3-crear-el-grupo-de-recursos-y-desplegar) con
   esa imagen, por SHA.
6. [Crear la identidad federada](#identidad-federada-para-github-actions) y
   [configurar el entorno de GitHub](#entorno-produccion-y-variables-de-github).
   **Hoy está bloqueado**: ver
   [Despliegue manual](#despliegue-manual-el-tenant-no-deja-crear-la-identidad). Mientras
   tanto, cada despliegue se hace con `./infra/desplegar.sh <sha>`.
7. [Autorizar el origen nuevo en Google](#5-google-cloud-console-el-origen-nuevo).
8. Opcional: [migrar los datos desde Railway](#6-opcional-migrar-los-datos-desde-railway).
9. [Apagar Railway](#7-apagar-railway).

Con la identidad y `AZURE_OIDC_ENABLED=true`, cada push a `main` con CI en verde despliega
solo. Sin ellas, cada push deja la imagen en `ghcr.io` y el comando en el resumen.

## 1. Preparar la suscripción

Hace falta la CLI de Azure (`sudo pacman -S azure-cli` en Arch/CachyOS, o la imagen
`mcr.microsoft.com/azure-cli`) e iniciar sesión:

```bash
az login
az account show --query "{suscripcion:name, id:id, tenant:tenantId}" -o table
```

Las suscripciones nuevas no siempre tienen registrados los proveedores. Registrarlos no crea
nada ni cuesta nada:

```bash
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
az provider register --namespace Microsoft.DBforPostgreSQL --wait
```

**Región.** Por defecto, `brazilsouth`, por cercanía a Chile. Las suscripciones de
estudiante suelen tener una política de regiones permitidas. Para verla:

```bash
az policy assignment list --query "[].{nombre:displayName, parametros:parameters}" -o json
```

Si Flexible Server está bloqueado en `brazilsouth` pero Container Apps no, despliega con
`postgresLocation=<otra región>`. La app sigue en `location`, pero cada consulta cruza
regiones, así que elige la más cercana que esté permitida.

## 2. Validar sin desplegar

```bash
az bicep build --file infra/main.bicep --stdout > /dev/null   # compila; avisos a stderr
az bicep lint  --file infra/main.bicep
```

`what-if` enseña lo que se crearía, sin crearlo. Necesita que el grupo de recursos exista
(paso 3, primer comando). Como todavía no hay imagen, se le pasa una de marcador:
`what-if` no la descarga.

```bash
az deployment group what-if \
  --resource-group rg-cellier \
  --template-file infra/main.bicep \
  --parameters containerImage=ghcr.io/claptzzz/cellier:marcador \
               googleClientId="$GOOGLE_CLIENT_ID" \
               dbAdminPassword="$(openssl rand -base64 32)" \
               jwtSecret="$(openssl rand -base64 48)"
```

## 3. Crear el grupo de recursos y desplegar

```bash
az group create --name rg-cellier --location brazilsouth
```

**Secretos.** Genera dos y guárdalos en un gestor de contraseñas: hacen falta otra vez en
cada redespliegue del Bicep y en la migración de datos.

```bash
export DB_PASSWORD="$(openssl rand -base64 32)"   # contraseña del admin de Postgres
export JWT_SECRET="$(openssl rand -base64 48)"    # clave HMAC de los access token
export GOOGLE_CLIENT_ID="<el mismo client id que el secret GOOGLE_CLIENT_ID del repo>"
export IMAGEN="ghcr.io/claptzzz/cellier:<sha del commit que subió el workflow>"   # lo imprime el job fallido
```

`GOOGLE_CLIENT_ID` tiene que ser **el mismo** que se inlinó en el bundle al construir la
imagen. Si no coincide, el backend rechaza el token que le manda la SPA.

```bash
az deployment group create \
  --resource-group rg-cellier \
  --template-file infra/main.bicep \
  --parameters containerImage="$IMAGEN" \
               googleClientId="$GOOGLE_CLIENT_ID" \
               dbAdminPassword="$DB_PASSWORD" \
               jwtSecret="$JWT_SECRET" \
  --query properties.outputs -o json
```

Las salidas incluyen `appUrl`, que es la URL pública y el origen que hay que autorizar en
Google.

**Parámetros que se pueden cambiar** (`--parameters nombre=valor`): `location`,
`postgresLocation`, `appName`, `environmentName`, `workspaceName`, `postgresServerName`,
`databaseName`, `dbAdminLogin`, `jwtIssuer`, `minReplicas` (0 o 1), `maxReplicas` y
`logDailyCapGb`. Todos tienen descripción en `main.bicep`.

### Redesplegar el Bicep más adelante

Hay dos trampas:

- **La imagen.** Después del primer despliegue, la imagen la cambia el despliegue
  (`infra/desplegar.sh`, o el workflow si hay identidad), no el Bicep. Si vuelves a desplegar el Bicep con una imagen vieja, la app vuelve a esa imagen.
  Pásale la que está corriendo:

  ```bash
  IMAGEN=$(az containerapp show -g rg-cellier -n cellier \
    --query "properties.template.containers[0].image" -o tsv)
  ```

- **Los secretos.** Si pasas otro `dbAdminPassword`, cambia la contraseña de Postgres (y la
  de la app, porque las dos salen del mismo parámetro). Si pasas otro `jwtSecret`, todos los
  access token vigentes dejan de valer; los refresh token siguen valiendo. Reutiliza los
  guardados.

### Qué hay en el contenedor

Son las mismas variables que en Railway (tabla del README raíz), más `DB_SSLMODE`:

| Variable | Valor | Cómo viaja |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` | variable |
| `PORT` | `8080` (el `targetPort` del ingress) | variable |
| `DB_HOST` | FQDN del Flexible Server | variable |
| `DB_PORT`, `DB_NAME`, `DB_USER` | `5432`, `cellier`, `cellier` | variable |
| `DB_PASSWORD` | parámetro `dbAdminPassword` | **secreto** de Container Apps `db-password` |
| `DB_SSLMODE` | `require` | variable |
| `GOOGLE_CLIENT_ID` | parámetro `googleClientId` | variable (no es secreto: va en el bundle) |
| `JWT_SECRET` | parámetro `jwtSecret` | **secreto** de Container Apps `jwt-secret` |
| `JWT_ISSUER` | `https://cellier.app` | variable |

Los secretos de Container Apps no aparecen en el portal ni en `az containerapp show`.
Llegan al proceso como variables de entorno, así que cualquiera con acceso a la consola
del contenedor los puede leer igualmente.

La app se conecta con el **administrador** del servidor. Flyway necesita crear y alterar el
esquema, así que un usuario sin esos permisos no le serviría. Separar un usuario de solo
datos exigiría ejecutar las migraciones con otro, y para este proyecto no compensa.

### Probes

| Probe | Ruta | Por qué |
|---|---|---|
| Startup | `/actuator/health` | Primer sondeo a los 15 s y después cada 5 s, hasta 65 s (15 + 10 × 5). Incluye la base: si no conecta, la app no ha arrancado |
| Readiness | `/actuator/health` | Cada 2 s. Incluye la base. Si Postgres cae, la réplica sale del balanceo a los 10 s (5 fallos), pero no se reinicia |
| Liveness | `/actuator/health/liveness` | **Sin** la base. Contra `/actuator/health`, una caída de Postgres de unos segundos reiniciaría el contenedor en bucle, y cada reinicio sería otro arranque en frío |

Las tres rutas son públicas (`SecurityConfig` permite `/actuator/health/**`).

**Por qué estos intervalos.** Una réplica no recibe tráfico hasta que pasan la startup y la
readiness. Todo lo que tarde el siguiente sondeo después de que Spring esté listo se suma
al arranque en frío. Antes la startup sondeaba cada 10 s y la readiness cada 5 s: hasta
unos 15 s de espera. Ahora son 5 s y 2 s.

Container Apps no deja subir `failureThreshold` por encima de 10 ("Maximum value is 10" en
la referencia de `Microsoft.App/containerApps`). Por eso el margen total es `initialDelay +
10 × periodo`, y cada segundo menos de periodo es un segundo menos de margen. Con la caché
AOT, Spring arranca en Azure en 18-21 s desde el primer log del contenedor (logs del
2026-12-23). Sin ella, en unos 33 s, que es el caso en que la caché deja de encajar. 65 s es
el doble del peor de los dos. El primer sondeo va a los 15 s porque ninguno anterior puede
salir bien. Si un arranque supera los 65 s, Container Apps reinicia el contenedor: el
síntoma es un bucle de reinicios: `restartCount` creciendo en `az containerapp replica show`.
Los logs del sistema no lo dirían, porque no llegan (ver
[Logs del sistema: deuda](#logs-del-sistema-deuda)).

### Caché AOT de arranque

La imagen lleva una caché AOT de Java 25 (`/app/cellier.aot`): las clases de un arranque de
entrenamiento, ya cargadas y enlazadas. El `Dockerfile` explica cómo se genera sin base de
datos. Para usarla, la aplicación va **extraída** (`/app/cellier.jar` con solo las clases
propias, y `/app/lib/`) y no como fat jar.

Medido en local el 2026-12-16 con los límites de Azure (`--cpus 0.5 --memory 1g`), contra
un Postgres en Docker con la base ya migrada. Las variantes se arrancaron intercaladas.
"Started" es la mediana de ocho `Started CellierApplication in` de Spring. "Hasta UP" es
el rango de tres medidas, desde `docker run` hasta el primer 200 con `UP`.

| Variante | Started | Hasta UP |
|---|---|---|
| Fat jar, la imagen anterior | 21,5 s | 22,8–24,3 s |
| Extraída, sin caché (`-XX:AOTMode=off`) | 18,5 s | 19,5–19,8 s |
| **Extraída, con caché** | **11,1 s** | 12,3–12,6 s |

Las cifras absolutas en local dependen del estado de la máquina. Una segunda tanda, ya con
la imagen definitiva y la máquina más cargada, dio 43,7 s para el fat jar y 24,1 s para
la caché (medianas de tres): las dos el doble que antes, y la proporción igual, un 45 %
menos. La cifra que vale para Azure es la proporción, no los segundos.

Precio: la caché ocupa 137 MB sin comprimir y unos 32 MB comprimidos, que se suman a cada
descarga de la imagen (antes eran 178 MB comprimidos).

**Cómo se sabe que la carga.** Con `-XX:AOTMode=on` la JVM sale con error si no puede usar
la caché. Arrancó así a 0,5 vCPU, aunque el build entrena con G1 y a 0,5 vCPU la JVM elige
SerialGC. La prueba se falsificó con una opción incompatible
(`-XX:-UseCompressedOops`): la JVM rechazó la caché. La imagen **no** usa `AOTMode=on`. Si
la caché deja de encajar, la app arranca igual, más lenta, y escribe en stderr `Unable to
use AOT cache` o `An error has occurred while processing the AOT cache`. Para comprobarlo
en Azure, busca esas cadenas en `ContainerAppConsoleLogs_CL`.

**Cuándo hay que regenerarla.** Nunca a mano: se genera en cada build a partir del mismo
JRE y el mismo classpath que usará en ejecución. Si el entrenamiento no consigue escribirla,
el build falla con `test -s`. Sin esa comprobación saldría en verde con una imagen sin
caché, y eso ya pasó durante la prueba: `/app` era de root.

### Extensiones de PostgreSQL

Flexible Server rechaza `CREATE EXTENSION` de toda extensión que no esté en el parámetro
`azure.extensions`, y su administrador no es superusuario. V1 crea `pgcrypto` y V2 crea
`citext`, así que el Bicep las permite (`CITEXT,PGCRYPTO`). Sin eso, Flyway fallaría en V1
en el primer arranque. **Si una migración futura añade una extensión, primero se añade al
Bicep y se despliega, y solo después se despliega la migración.**

## 4. La regla de firewall de PostgreSQL: qué expone

El servidor tiene acceso público y una única regla de firewall,
`AllowAllAzureServicesAndResourcesWithinAzureIps`, con inicio y fin `0.0.0.0`. Es la opción
"Permitir acceso público desde cualquier servicio de Azure". La documentación de Microsoft
avisa de que la regla:

> configures the firewall to allow all connections from Azure, including connections from
> the subscriptions of other customers.

Es decir, cualquier máquina que corra en Azure, de cualquier cliente, puede **intentar**
conectarse al puerto 5432. No queda limitado a esta suscripción ni a este tenant. Desde
fuera de Azure (tu portátil, Internet en general) el firewall rechaza la conexión antes
del login. Lo que protege la base frente a todo Azure es:

- **la contraseña del administrador**: 32 bytes aleatorios, que nadie va a adivinar por
  fuerza bruta;
- **TLS obligatorio**: el servidor rechaza conexiones sin cifrar, y la app usa
  `sslmode=require`.

La alternativa cerrada es una VNet con la app y la base en subredes privadas. No se usa
porque una VNet propia en Container Apps se factura aparte.

`require` cifra la conexión pero **no autentica al servidor**. Pasar a `verify-full` es
una deuda con nombre en el README raíz.

## Logs: Log Analytics con tope diario

**Elegido:** un workspace de Log Analytics en plan de pago por uso (`PerGB2018`), con **30
días** de retención y un **tope diario de 0,1 GB**.

**Por qué no `destination: none`.** No guardar logs cuesta 0 y deja ver los logs en
directo, pero los de una réplica que muere al arrancar se pierden. Ese es justo el caso del
primer despliegue: Flyway contra una base nueva, TLS, variables.

**Por qué estos números.** Lo dice la documentación actual de Azure Monitor:

- **Retención.** 30 días es el valor por defecto. El precio de ingesta incluye 31 días de
  retención ("31 days of analytics retention are included in the ingestion price"). Se
  puede bajar hasta 4 días, pero no abarata nada ("lowering the retention period below 31
  days doesn't reduce costs"). Subirla de 31 sí cuesta.
- **Cuota gratuita.** "The first 5 GB/month per billing account in this tier are free",
  en la fila de Analytics Logs de pago por uso. Es **por cuenta de facturación**, no por
  workspace: si tienes otros workspaces, comparten esos 5 GB. El plan `Free` heredado (500
  MB/día, 7 días) no admite workspaces nuevos desde el 1 de julio de 2022.
- **Tope diario.** 0,1 GB/día da, como mucho, unos 3,1 GB al mes, por debajo de los 5 GB.
  El margen cubre lo que la documentación avisa: el tope "can't stop data collection at
  precisely the specified cap level and some excess data is expected", y lo que entra por
  encima se factura. La hora de reinicio es distinta para cada workspace y no se puede
  configurar.

**Por qué 0,1 GB basta para ver los arranques.** Lo medí arrancando la imagen en perfil
`prod`. Un arranque normal escribe unos 1,7 KB de log; el primero, con las seis
migraciones, unos 3 KB. Uno que falla con la traza completa de la excepción escribe unos
25 KB. Un bucle de fallos cada 30 s todo el día serían unas 2 900 trazas: unos 72 MB, que
siguen por debajo del tope. Si alguna vez se alcanza, se pierde el resto de ese día, no el
arranque que hizo falta mirar.

**Cómo verlos.**

```bash
# En directo (la réplica tiene que estar viva; ojo: pedirlo puede despertar una réplica
# escalada a cero, así que no lo uses mientras mides un arranque en frío):
az containerapp logs show -g rg-cellier -n cellier --type console --follow

# Guardados (pueden tardar varios minutos en aparecer):
WS=$(az monitor log-analytics workspace show -g rg-cellier -n cellier-logs --query customerId -o tsv)
az monitor log-analytics query -w "$WS" -o table --analytics-query "
  ContainerAppConsoleLogs_CL
  | where ContainerAppName_s == 'cellier'
  | where TimeGenerated > ago(1h)
  | project TimeGenerated, RevisionName_s, ContainerGroupId_g, Log_s
  | order by TimeGenerated asc"
```

Los logs del sistema (revisiones, descarga de imagen, probes, reinicios) **no llegan**: ver
la deuda de abajo. Mientras tanto, el estado de una réplica que no arranca se ve con:

```bash
az containerapp revision list -g rg-cellier -n cellier --all -o table
az containerapp replica list  -g rg-cellier -n cellier -o json \
  --query "[].{replica: name, estado: properties.runningState, contenedores: properties.containers[].{listo: ready, reinicios: restartCount, estado: runningState}}"
```

### Logs del sistema: deuda

**Qué falta.** Los logs del sistema de Container Apps no llegan a Log Analytics, ni se
pueden ver en directo. La consola sí llega. Una réplica que muere al arrancar deja su traza
en `ContainerAppConsoleLogs_CL` si la JVM llegó a escribirla, pero no queda el motivo del
lado de la plataforma: imagen que no se descarga, probe que falla o reinicio.

**El error exacto.** `az containerapp env logs show -g rg-cellier -n cellier-env` responde
en cada intento:

```
{"Type":"Normal","Msg":"Connecting to the events collector...","Reason":"StartingGettingEvents","EventSource":"ContainerAppController"}
{"Type":"Error","Msg":"Internal server error happened. Closing the connection","Reason":"CloseConnectionDueToInternalError","EventSource":"ContainerAppController"}
```

`az containerapp logs show -g rg-cellier -n cellier --type system` devuelve `Got bad status
from the logstream API: 400`. Con `destination: log-analytics`, los logs del sistema van a
`ContainerAppSystemLogs_CL` (Microsoft Learn, *Monitor logs in Azure Container Apps with
Log Analytics*), y esa tabla no existe: Log Analytics la crea con el primer evento, y no
llegó ninguno.

**Lo que se descartó**, en los recursos reales, el 2026-12-23 y el 2026-12-24:

| Causa posible | Cómo se descartó |
|---|---|
| Nombre de tabla según el modo de logs | `search *` de 7 días: solo `ContainerAppConsoleLogs_CL` y `Usage`. Las tablas sin `_CL` existen, vacías. `ContainerAppSystemLogs_CL` no aparece en `az monitor log-analytics workspace table list` |
| Retraso de la primera ingesta | Siete días desde el 16 de diciembre, con revisiones creadas en medio (la última, el 23 a las 14:54). Los logs de consola de esa misma revisión llegaron en minutos |
| Autenticación local desactivada (con `disableLocalAuth: true` no se envía nada) | `disableLocalAuth: false` en el workspace |
| Private Link (Container Apps no envía directo a un workspace con Private Link) | No hay ningún private link scope en `rg-cellier` |
| El entorno apunta a otro workspace | El `customerId` de `appLogsConfiguration` es el de `cellier-logs` |
| Tope diario alcanzado | `dataIngestionStatus: RespectQuota`, y la consola seguía entrando |

**Lo que no se pudo probar: Azure Monitor.** El otro camino de Container Apps es
`destination: azure-monitor` con una configuración de diagnóstico. La validación previa de
Azure lo rechaza:

```
ExpressAzureMonitorLogDestNotSupported - Azure Monitor Log Destination is not supported for
environment 'cellier-env' on express environments. Please remove
'AppLogsConfiguration.Destination' from the request.
```

El entorno es **express** (`environmentMode: Express`). *Azure Container Apps express
overview* (actualizada el 2026-09-23) lista "Azure Monitor logging" entre lo no soportado.

**Causa probable, no confirmada: express.** Ninguna página de Microsoft dice si un entorno
express genera logs del sistema. La de express solo nombra "Logs (Log Analytics)" y "Live,
per-container log streams", y la FAQ de express (2026-11-20) habla de "Real-time log
streaming". Ni `ContainerAppSystemLogs`, ni `--type system`, ni `az containerapp env logs
show` aparecen en esas páginas. Lo que sí encaja: lo que funciona es justo lo que nombran
(la consola, por contenedor), y lo que falla es lo que no nombran (el flujo de eventos del
entorno, con un error interno en vez de una respuesta vacía). Hay un hilo de Microsoft Q&A
de 2026, sin respuesta, con logs que no llegan por ninguno de los dos caminos, pero no dice
si el entorno era express. Si Microsoft lo documenta, esta sección se corrige con la
causa.

**Por qué el entorno es express.** No lo pidió el Bicep. La plantilla que se desplegó el 16
de diciembre (`az deployment group export -g rg-cellier -n main`) usa la API `2026-07-01`
y no tiene `environmentMode`. La especificación REST de esa versión no da ningún valor por
defecto: solo enumera `ConsumptionOnly`, `WorkloadProfiles`, `Express` y `Archived`. La FAQ
de express dice lo contrario de lo que pasó: "Templates that create a new environment
create a standard Azure Container Apps environment by default". Tampoco fue una migración
automática, porque la FAQ avisa con 25 a 30 días y el entorno es express desde su creación:
el registro de actividad no tiene ninguna escritura después del 16 de diciembre a las 03:12.
Azure lo eligió por su cuenta, sin documentar por qué. Ahora el Bicep lo declara, para que
la plantilla diga lo que hay.

**Por qué no se arregla ahora.** Lo que queda es recrear el entorno como estándar. Eso
cambia el dominio de la URL pública (y con él, el origen autorizado en Google) y obliga a
recrear la app. Decidido el 2026-12-24: no se recrea ahora. Para retomarlo, el primer paso
es comprobar en un entorno estándar de prueba si `az containerapp env logs show` responde.

Para confirmar que Flyway encontró la base al día, busca `Schema "public" is up to date` o,
en el primer arranque, `Successfully applied 6 migrations`.

**Si el tope se alcanza.** Para enterarse, la documentación propone una alerta sobre
`_LogOperation | where Category =~ "Ingestion" | where Detail contains "OverQuota"`. No se
crea aquí. Para subir el tope: `--parameters logDailyCapGb=0.15`. 0,16 GB/día ya suma unos
5 GB al mes.

## Despliegue continuo: GitHub Actions

`.github/workflows/deploy-azure.yml` se dispara cuando **termina** el workflow `CI` sobre un
push a `main`, y solo si terminó en verde. No corre en paralelo con CI. Tiene tres jobs;
tras `imagen` corre **exactamente uno** de los otros dos, según la variable de repositorio
`AZURE_OIDC_ENABLED`:

1. **`imagen`**:
   - Hace checkout del commit exacto que verificó CI (`workflow_run.head_sha`). Usar
     `github.sha` sería un error: es la punta de `main` en ese momento, que puede ser un
     commit posterior sin verificar.
   - Comprueba que el checkout está en ese SHA. `actionlint` no tipa `github.event`, así
     que un campo mal escrito daría una cadena vacía y se construiría la punta de `main`
     en silencio. Con esa comprobación falla.
   - Construye con el `Dockerfile` y sube `ghcr.io/claptzzz/cellier:<sha>`. **Nunca**
     `latest`.
2. **`desplegar`**, en el entorno `produccion`, solo si `AZURE_OIDC_ENABLED` vale `true`
   (sin distinguir mayúsculas). **Hoy está desactivado**: ver
   [Despliegue manual](#despliegue-manual-el-tenant-no-deja-crear-la-identidad).
   - Inicia sesión en Azure por OIDC.
   - Ejecuta `az containerapp update --image <sha>`.
   - [`esperar-revision.sh`](../.github/scripts/esperar-revision.sh) exige que la última
     revisión esté lista **y** lleve esa imagen.
   - [`verificar-health.sh`](../.github/scripts/verificar-health.sh) exige 200 con
     `"status":"UP"` en `https://<fqdn>/actuator/health`. Reintenta porque, con escala a
     cero, la primera petición espera el arranque en frío.
   - Si algo falla después del login, vuelca los logs del sistema y de la consola.
3. **`despliegue-manual`**, cuando `AZURE_OIDC_ENABLED` no vale `true` (vacía o con
   cualquier otro valor). No toca Azure ni tiene permisos. Deja una anotación de aviso
   *Despliegue manual pendiente* en la ejecución y escribe en el resumen del job la imagen,
   el motivo (variable sin definir, o el valor que tiene) y el comando exacto:
   `./infra/desplegar.sh <sha>`. Si no tiene SHA o la imagen no es de ese SHA, falla.

Con `AZURE_OIDC_ENABLED=true` y configuración incompleta, `desplegar` **falla** con el
nombre de lo que falta. El despliegue nunca se omite en silencio: un workflow verde que no
desplegó nada solo es aceptable si dice, donde se mira, que no lo hizo y cómo hacerlo.
Termina en verde con aviso, no en rojo, porque la imagen está bien y un rojo en cada push a
`main` acostumbra a ignorar el rojo.

**Probado.** Los dos scripts y el guardia del SHA se ejercitaron en local con casos que
tienen que pasar y casos que tienen que fallar:

- **`esperar-revision.sh`**. La primera versión esperaba a que `latestReadyRevisionName`
  igualara a `latestRevisionName`, y la probé con un `az` falso que **devolvía** ese campo.
  La Container App real no lo devuelve: ni con la API 2024-03-01, ni con 2025-01-01, ni con
  2026-07-01, tampoco con la revisión `Running` y `Healthy` sirviendo 200. El script habría
  esperado siempre. El falso codificaba la suposición, no la respuesta de Azure. Ahora
  mira la propia revisión: `Provisioned`, activa, con el 100 % del tráfico y en `Running`
  o `ScaledToZero`. Si el campo aparece, también lo acepta.
  - Se probó con un `az` falso que devuelve la forma real: doce casos, entre ellos los dos
    estados reales leídos el 2026-12-16 (`ScaledToZero`/`None` y `Running`/`Healthy`).
  - El script **original** falla en esos dos, que es el bug reproducido. Las copias sin la
    comprobación de tráfico, sin la de revisión activa o que aceptan cualquier estado las
    caza su caso.
  - La comprobación de imagen se mantiene: "otra imagen" sigue fallando.
- **`verificar-health.sh`**, contra la imagen real con los límites de Azure (`--cpus 0.5
  --memory 1g`) y un Postgres con TLS obligatorio. Espera el arranque y pasa. Falla con la
  base caída (503 `DOWN`), sin servidor y con un 200 cuyo cuerpo dice `DOWN`.
- **El guardia del SHA**: falla con un SHA vacío y con un checkout en otro commit.

**Dato para el arranque en frío.** Con 0,5 vCPU y 1 GiB, Spring tarda unos **27 s** en
arrancar (`Started CellierApplication in 26.603 seconds`); sin límites, unos 5 s. El
arranque en frío en Azure suma a eso la descarga de la imagen y la cadencia de 10 s de la
startup probe.

### Revisiones: una sola, `cellier--latest`

El entorno es express y express tiene **una sola revisión**. *Azure Container Apps express
overview* lista "Multiple revisions and traffic splitting" entre lo no soportado y dice de
las actualizaciones: "Updates replace the active revision automatically. Traffic splitting
isn't supported." La revisión se llama siempre `cellier--latest` y cada cambio de plantilla
la recrea: su `createdTime` es el del último despliegue.

**El sufijo de revisión no sirve.** El 2026-12-24 se desplegó el Bicep con `revisionSuffix:
bicep-<fecha>-<hora>`, para tener una revisión por despliegue con nombre propio. El
despliegue salió `Succeeded`, pero `template.revisionSuffix` quedó en `null` y la revisión
siguió siendo `cellier--latest`, recreada a las 13:19:40 UTC con las probes nuevas. Express
lo descarta en silencio, sin error y sin aviso en la validación previa. Las páginas de
express no lo mencionan. Por eso ni el Bicep ni los scripts ponen sufijo.

**Lo que implica: un despliegue reemplaza la versión en marcha, sin reparto de tráfico.**
Si la imagen nueva no arranca, la app queda caída hasta que se vuelve a desplegar el SHA
anterior. Puede que la réplica vieja siga sirviendo un rato mientras la nueva arranca; la
documentación no lo aclara. Pero, a más tardar en cuanto la app escala a cero, no queda
ninguna revisión anterior que arrancar, y la siguiente petición arranca la imagen nueva.
Por eso `desplegar.sh` y el job `desplegar` verifican `/actuator/health` en la URL pública
y fallan en voz alta, con los logs de diagnóstico, si no responde 200 con `UP`. Un
despliegue que terminara en verde sin esa comprobación podría dejar la app caída sin que
nadie lo viera.

**Volver atrás** es desplegar el SHA anterior, cuya imagen sigue en ghcr.io:

```bash
./infra/desplegar.sh <sha anterior>
```

### Hacer público el paquete de ghcr.io

La Container App descarga la imagen sin credenciales, así que el paquete tiene que ser
público. Si fuera privado, haría falta un token de lectura guardado en Azure: un secreto
de larga vida, justo lo que el OIDC evita.

**Comprobado que la imagen no lleva secretos.** Sobre la imagen construida con este
`Dockerfile` y el client id real:

- **`docker history --no-trunc` y la configuración de la imagen.** Las capas publicadas son
  solo las de la etapa de ejecución: la base de Temurin, el usuario `cellier`,
  `JAVA_TOOL_OPTIONS`, `/app/lib/`, `/app/cellier.jar` y `/app/cellier.aot`. El build arg
  `GOOGLE_CLIENT_ID` y su `ENV` solo existen en la etapa de compilación, que no se publica.
  El `RUN` del entrenamiento de la caché AOT sí aparece en el historial, con sus variables
  **ficticias** (`JWT_SECRET=valor-ficticio-de-entrenamiento-no-es-un-secreto`). Ese
  entrenamiento no ve nunca un valor real.
- **La caché AOT** es memoria volcada del arranque de entrenamiento. Repetido el 2026-12-16
  sobre la imagen con caché, con los JAR descomprimidos: los valores reales de `.env` no
  aparecen. `PRIVATE KEY` sale en el binario, pero son solo las constantes de cabecera de
  `RsaKeyConverters` (`-----BEGIN PRIVATE KEY-----`), sin cuerpo base64 detrás.
- **Sistema de archivos final exportado y JAR descomprimido.** No hay `.env`, `.pem`,
  `.key`, almacenes de claves, `.npmrc`, `settings.xml`, `environment*.ts`, claves privadas
  en contenido (fuera de los almacenes de CA del sistema) ni tokens con formato conocido
  (`ghp_`, `github_pat_`, `AKIA`, `xox`).
- **Búsqueda literal de los valores reales de `DB_PASSWORD` y `JWT_SECRET`** del `.env`
  local: no aparecen.
- **Control positivo:** el client id de Google **sí** aparece, y solo en
  `BOOT-INF/classes/static/main-*.js`. Es público por diseño. Un escáner que no lo
  encontrara no estaría mirando dentro del JAR.
- **El escáner se falsificó** con una imagen trampa (un `.env`, una clave privada y un token
  `ghp_` plantados) y detectó los tres.

Lo que sí va dentro y no es secreto: `application.yml` con los valores por defecto de
`dev`, entre ellos el secreto JWT de desarrollo. Ese archivo ya es público en el repo, y el
perfil `prod` no tiene valor por defecto para `JWT_SECRET`.

**Procedencia.** En un repo público, `build-push-action` adjunta procedencia `mode=max`,
que publica los valores de los build args. Por eso **ningún secreto puede viajar como build
arg**; el workflow lo dice junto al paso. Hoy el único es `GOOGLE_CLIENT_ID`.

**Cómo hacerlo**, después de la primera ejecución del workflow (antes el paquete no existe):

1. `https://github.com/users/Claptzzz/packages/container/package/cellier` › *Package
   settings*.
2. *Danger Zone › Change visibility › Public*.
3. Comprueba que se descarga sin sesión, con una configuración de Docker vacía:

   ```bash
   DOCKER_CONFIG=$(mktemp -d) docker manifest inspect ghcr.io/claptzzz/cellier:<sha> > /dev/null && echo público
   ```

### Identidad federada para GitHub Actions

> **Hoy no se puede crear** (`The directory object quota limit for the Tenant has been
> exceeded`). Ver [Despliegue manual](#despliegue-manual-el-tenant-no-deja-crear-la-identidad).
> Los pasos siguen aquí para cuando se pueda.

Es una **identidad administrada asignada por el usuario**, no un *app registration*: en
suscripciones de estudiante el tenant puede no dejar registrar aplicaciones, y la identidad
administrada solo necesita permisos sobre la suscripción. No hay ningún secreto: Azure
acepta el token OIDC que GitHub firma para el entorno `produccion` de este repo.

```bash
RG=rg-cellier
ID=id-cellier-github

az identity create --resource-group "$RG" --name "$ID" --location brazilsouth

az identity federated-credential create \
  --resource-group "$RG" --identity-name "$ID" --name github-produccion \
  --issuer https://token.actions.githubusercontent.com \
  --subject repo:Claptzzz/Cellier:environment:produccion \
  --audiences api://AzureADTokenExchange

az role assignment create \
  --assignee-object-id "$(az identity show -g "$RG" -n "$ID" --query principalId -o tsv)" \
  --assignee-principal-type ServicePrincipal \
  --role Contributor \
  --scope "$(az group show -n "$RG" --query id -o tsv)"
```

- **El `subject` distingue mayúsculas.** Tiene que ser exactamente
  `repo:Claptzzz/Cellier:environment:produccion`.
- **`Contributor` sobre el grupo de recursos.** Puede actualizar la Container App, y también
  modificar o borrar cualquier cosa del grupo, la base incluida. Restringirlo a la
  Container App es más seguro, pero no está comprobado que `az containerapp update` funcione
  con ese alcance.
- **La asignación de rol tarda unos minutos en propagarse.** Si `azure/login` falla con
  "No subscriptions found", espera y relanza.

Valores para GitHub:

```bash
az identity show -g "$RG" -n "$ID" --query clientId -o tsv     # AZURE_CLIENT_ID
az account show --query tenantId -o tsv                        # AZURE_TENANT_ID
az account show --query id -o tsv                              # AZURE_SUBSCRIPTION_ID
```

### Entorno `produccion` y variables de GitHub

El subject del token, `environment:produccion`, no incluye la rama. Por eso el entorno se
restringe a `main`: si no, un workflow en otra rama que declarase `environment: produccion`
también obtendría acceso a Azure.

```bash
gh api -X PUT repos/Claptzzz/Cellier/environments/produccion \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/Claptzzz/Cellier/environments/produccion/deployment-branch-policies \
  -f name=main -f type=branch
```

Variables del **entorno** `produccion`. No son secretos: son identificadores.

```bash
gh variable set AZURE_CLIENT_ID       --env produccion --body "<clientId de la identidad>"
gh variable set AZURE_TENANT_ID       --env produccion --body "<tenantId>"
gh variable set AZURE_SUBSCRIPTION_ID --env produccion --body "<id de la suscripción>"
gh variable set AZURE_RESOURCE_GROUP  --env produccion --body rg-cellier
gh variable set AZURE_CONTAINER_APP   --env produccion --body cellier
```

Y la que enciende el job `desplegar`, que es de **repositorio**, no del entorno: el `if` de
un job se evalúa antes de entrar en el entorno y no ve sus variables.

```bash
gh variable set AZURE_OIDC_ENABLED --body true
```

**Secretos:** solo `GOOGLE_CLIENT_ID`, que ya existe en el repo porque lo usa CI. Tiene que
ser el mismo valor que el parámetro `googleClientId` del Bicep. El workflow no necesita
ningún otro secreto: el registro usa el `GITHUB_TOKEN` del propio job y Azure usa OIDC.

## Despliegue manual: el tenant no deja crear la identidad

### El bloqueo

La suscripción Azure for Students vive en el directorio de Entra de la universidad. Al
crear la identidad administrada (`az identity create`, primer comando de
[Identidad federada](#identidad-federada-para-github-actions)), Azure responde:

```
The directory object quota limit for the Tenant has been exceeded
```

El mensaje dice **Tenant**: el que está lleno es el cupo del directorio entero, no el de
esta cuenta. Según *Microsoft Entra service limits and restrictions* (Microsoft Learn), ese
cupo es de 50 000 objetos en un tenant Free y de 300 000 con un dominio verificado, y "to
go beyond the default quota, you must contact Microsoft Support". Eso solo lo puede pedir
un administrador del tenant. La misma página fija un límite aparte de 250 objetos por
usuario no administrador. Es otro límite, y no es el que salta aquí.

### Por qué no sirven las alternativas

La página de límites dice que se aplican a "all directory objects in a given Microsoft
Entra tenant, including users, groups, applications, and service principals". Todas las
formas de dar a GitHub una identidad propia en Azure crean al menos uno de esos objetos:

| Alternativa | Qué crea en el directorio |
|---|---|
| Identidad administrada asignada por el usuario (la elegida) | Un service principal: "A service principal of a special type is created in Microsoft Entra ID for the identity" (*What are managed identities for Azure resources?*) |
| App registration con credencial federada | Un objeto de aplicación y su service principal |
| Service principal con secreto (`az ad sp create-for-rbac`) | Lo mismo, y además un secreto de larga vida en GitHub |

Las tres chocan con el mismo cupo y fallarían con el mismo error. No se han intentado.

Lo que no crea objetos, que es guardar en GitHub la sesión de una cuenta personal, se
descarta: sería un secreto de larga vida con acceso a todo lo que esa cuenta puede tocar.

**Nada más depende de la identidad.** El Bicep no declara `identity` en ningún recurso. La
Container App descarga la imagen de `ghcr.io` sin credenciales y lleva los secretos en
línea, sin Key Vault. Postgres autentica por contraseña (`activeDirectoryAuth: Disabled`) y
Log Analytics recibe los logs con la clave compartida. Lo único que usa la identidad es el
job `desplegar`.

### Desplegar a mano: `infra/desplegar.sh`

Hace lo mismo que el job `desplegar`, con la sesión de `az` de quien lo ejecuta:

1. Elige el commit: el que se le pasa, o la punta de `main` en el remoto (`git ls-remote
   origin`, no la copia local de `origin/main`, que puede estar atrasada).
2. Comprueba que `ghcr.io/claptzzz/cellier:<sha>` existe y se descarga **sin
   credenciales**, igual que la descarga Azure. Si no existe, el job `imagen` no la subió, y
   ese job solo corre tras CI en verde en `main`: es la garantía de que se despliega un
   commit verificado. Distingue entre imagen inexistente (404) y paquete privado o
   inexistente (el registro niega el token anónimo).
3. Comprueba la sesión de `az` e imprime la suscripción y la imagen que corre ahora.
4. `az containerapp update --image`, y después los mismos scripts que el workflow:
   [`esperar-revision.sh`](../.github/scripts/esperar-revision.sh) y
   [`verificar-health.sh`](../.github/scripts/verificar-health.sh). Si algo falla después
   de tocar Azure, vuelca los logs del sistema y de la consola.

Sale con 0 solo si la revisión nueva está lista con esa imagen y `/actuator/health`
responde 200 con `"status":"UP"`. No hace falta la extensión `containerapp` de `az`:
`az containerapp update` ya viene en el núcleo de la CLI (comprobado con azure-cli 2.90).
Necesita `jq`, `curl` y `git`.

**Desde bash**, en la raíz del repo:

```bash
az login                                  # una vez
./infra/desplegar.sh                      # la punta de main en origin
./infra/desplegar.sh 79a28da              # un commit concreto, SHA completo o abreviado
./infra/desplegar.sh <sha anterior>       # volver atrás: cada imagen sigue en ghcr.io
```

**Desde fish** se llama igual. El script lleva `#!/usr/bin/env bash` y fish lo ejecuta con
bash; no lo cargues con `source`. Lo que cambia es la sintaxis de alrededor:

```fish
./infra/desplegar.sh (git rev-parse origin/main)       # sustitución de comandos de fish
INTENTOS=10 ./infra/desplegar.sh                        # VAR=valor delante, desde fish 3.1
env AZURE_CONTAINER_APP=otra ./infra/desplegar.sh <sha> # equivalente con env
bash infra/desplegar.sh <sha>                           # si se perdió el bit de ejecución
```

Variables opcionales: `AZURE_RESOURCE_GROUP` (`rg-cellier`), `AZURE_CONTAINER_APP`
(`cellier`), `IMAGEN_REPO` (`ghcr.io/claptzzz/cellier`), y las de los dos scripts de
verificación (`ESPERA_MAX_S`, `INTENTOS`, `TIMEOUT_S`...).

**Probado** con un `az` falso que registra cada llamada, en diez casos. En los cinco
primeros se exige que **no haya ninguna llamada a `az`**: dos argumentos, un nombre de rama
en vez de SHA, un SHA corto que no está en el repo, una imagen inexistente y un paquete sin
acceso anónimo. Luego: sin sesión (exige que no se llame a `update`), `update` que falla,
revisión con otra imagen y health que no responde. En estos tres últimos se exigen los
logs de diagnóstico. El décimo es un SHA corto real que llega hasta el health. El arnés se
falsificó con tres copias rotas del script: una deja pasar el 404, otra ignora el fallo de
la revisión y otra no vuelca los logs. Cada copia la detectó justo el caso que vigila esa
protección. Las llamadas desde fish 4.9 se probaron igual.

**Ejecutado contra Azure** el 2026-12-16 con `./infra/desplegar.sh 79a28da`: salió con 0
en 20 s, con la revisión `Provisioned`, `Running` y `Healthy` y `/actuator/health` en 200
`UP`. La app ya corría esa imagen, así que **no hubo cambio de revisión**. El primer
despliegue que cambie de imagen es el de la siguiente imagen de `main`. Antes, desde escala
a cero, el primer `/actuator/health` tardó 46 s (una sola medición).

### Reactivar el despliegue automático

Hay dos caminos. Ninguno se ha intentado:

- **Pedir cupo a TI de la universidad.** Un administrador del tenant puede liberar objetos
  del directorio o pedir a Microsoft Support que amplíe el cupo. Desde una cuenta de
  estudiante no se puede hacer ninguna de las dos cosas.
- **Mover la suscripción a un directorio propio.** Lo que dice Microsoft Learn
  (*Transfer an Azure subscription to a different Microsoft Entra directory* y
  *Associate or add an Azure subscription to your Microsoft Entra tenant*):
  - Hace falta el rol Owner de la suscripción asignado directamente, sin grupo, sin
    condiciones y sin PIM, y una cuenta en los dos directorios.
  - Todas las asignaciones de rol de Azure se borran **permanentemente** y no se trasladan.
  - Las identidades administradas existentes se rompen. Aquí no hay ninguna.
  - La página excluye las suscripciones CSP y "Azure for Students Starter
    (MS-AZR-0144P)". No menciona Azure for Students en general: hay que mirar el *Offer
    ID* de la suscripción en el portal antes de intentarlo.

Cuando la identidad exista:

1. Sigue [Identidad federada](#identidad-federada-para-github-actions) y
   [Entorno `produccion`](#entorno-produccion-y-variables-de-github).
2. `gh variable set AZURE_OIDC_ENABLED --body true`.
3. El siguiente push a `main` con CI en verde despliega solo, y `despliegue-manual` deja de
   correr. `infra/desplegar.sh` sigue sirviendo para volver a una imagen anterior.

## 5. Google Cloud Console: el origen nuevo

La SPA usa Google Identity Services en modo popup (`google.accounts.id.initialize` con
`callback` en `login-page.ts`). Por eso solo hace falta un **origen de JavaScript
autorizado**, no una URI de redirección.

1. [Google Cloud Console › APIs y servicios › Credenciales](https://console.cloud.google.com/apis/credentials).
2. Abre el client id de OAuth de tipo *aplicación web*: el mismo que `GOOGLE_CLIENT_ID`.
3. En **Orígenes de JavaScript autorizados**, añade el `appUrl` del despliegue, sin barra
   final, por ejemplo `https://cellier.<sufijo>.brazilsouth.azurecontainerapps.io`.
4. Guarda. Google avisa de que el cambio puede tardar de 5 minutos a unas horas en aplicarse.

El origen de Railway se quita al [apagar Railway](#7-apagar-railway), no antes: mientras
tanto, la web vieja sigue funcionando.

## 6. Opcional: migrar los datos desde Railway

Solo hace falta si se quieren conservar los usuarios, hogares y despensas de Railway. Si no,
la base de Azure empieza vacía y no hay que hacer nada.

**Método.** Se copian **solo los datos**, no el esquema. El esquema de Azure ya lo creó
Flyway en el primer arranque, y así es el que valida Hibernate. Se excluye
`flyway_schema_history`, porque la de Azure ya está escrita. Este método evita los
problemas de un volcado completo: dueños distintos (`postgres` en Railway, `cellier` en
Azure) y `CREATE EXTENSION` y `COMMENT ON EXTENSION`, que en Azure no se pueden ejecutar
sin ser superusuario. No hay secuencias que ajustar: todas las claves son `uuid`.

**Probado en local** con PostgreSQL 16 en origen y destino. El destino tenía TLS
obligatorio y un dueño sin superusuario, y Flyway ya había creado el esquema. Los datos
llegaron completos, la app arrancó con `Schema "public" is up to date` y un conflicto a
mitad de la restauración no dejó ninguna fila a medias.

### Requisitos

- Que las dos bases estén en la **misma versión de Flyway**:

  ```sql
  select max(version) from flyway_schema_history;   -- en Railway y en Azure: 6
  ```

- Que la app de Azure haya arrancado ya una vez (lo garantiza el workflow, que verifica
  `/actuator/health`) y que **nadie la haya usado todavía**. Si alguien inició sesión, la
  restauración choca con su usuario y aborta entera, sin dejar nada a medias. En ese caso
  hay que vaciar las tablas de datos y repetirla.
- `pg_dump` en una versión mayor o igual que la del Postgres de Railway:

  ```bash
  psql "$RAILWAY_URL" -Atc 'show server_version'
  ```

### Pasos

1. **Congela las escrituras en Railway.** Retira el despliegue activo del servicio de la
   app, no el del servicio de Postgres. En Railway, eso es *Remove* en el menú del
   despliegue. La base sigue viva.
2. **Abre el firewall de Azure solo para tu IP**, temporalmente:

   ```bash
   MI_IP=$(curl -s https://api.ipify.org)
   PG=$(az postgres flexible-server list -g rg-cellier --query "[0].name" -o tsv)
   az postgres flexible-server firewall-rule create -g rg-cellier --server-name "$PG" \
     --name migracion-temporal --start-ip-address "$MI_IP" --end-ip-address "$MI_IP"
   ```

3. **Vuelca los datos de Railway.** Usa la URL pública de su Postgres: la variable
   `DATABASE_PUBLIC_URL` del servicio de Postgres en Railway.

   ```bash
   pg_dump "$RAILWAY_URL" --format=custom --data-only \
     --exclude-table=flyway_schema_history --file=railway-datos.dump
   pg_restore --list railway-datos.dump | grep 'TABLE DATA'   # 13 tablas
   ```

4. **Restaura en Azure en una sola transacción:**

   ```bash
   AZ_URL="host=$PG.postgres.database.azure.com port=5432 dbname=cellier user=cellier sslmode=require"
   pg_restore --data-only --no-owner -f - railway-datos.dump \
     | grep -v '^SET transaction_timeout' \
     | PGPASSWORD="$DB_PASSWORD" psql "$AZ_URL" -v ON_ERROR_STOP=1 --single-transaction -q -f -
   ```

   **Por qué el `grep`.** `pg_restore` 17 o posterior emite `SET transaction_timeout = 0`,
   que PostgreSQL 16 no reconoce: la restauración directa con `pg_restore --dbname`
   abortaba en esa línea (comprobado con `pg_restore` 18). Es la única línea de ese tipo.
   Por eso el archivo se pasa a SQL con `pg_restore -f -`, se quita esa línea y se aplica
   con `psql`. `ON_ERROR_STOP` y `--single-transaction` hacen que cualquier error deshaga
   la restauración entera.

5. **Comprueba los recuentos** en las dos bases y compáralos:

   ```sql
   select (select count(*) from users) users, (select count(*) from households) hogares,
          (select count(*) from pantry_items) despensa, (select count(*) from recipes) recetas;
   ```

6. **Cierra el firewall:**

   ```bash
   az postgres flexible-server firewall-rule delete -g rg-cellier --server-name "$PG" \
     --name migracion-temporal --yes
   ```

7. Borra `railway-datos.dump` de tu disco cuando ya no lo necesites: tiene los correos de
   los usuarios.

Las sesiones abiertas en la web de Railway no pasan a Azure: los tokens viven en el
navegador, asociados al dominio viejo. Cada usuario vuelve a iniciar sesión una vez en la
URL nueva.

## 7. Apagar Railway

Cuando la app de Azure esté verificada y, si se migró, los recuentos coincidan:

1. **Backup final completo** de Railway, para guardarlo fuera de Railway:

   ```bash
   pg_dump "$RAILWAY_URL" --format=custom --file=railway-final-$(date +%F).dump
   ```

2. **Quita el origen de Railway** en Google Cloud Console (mismo sitio que en el paso 5).
3. **Borra el proyecto en Railway**, desde la pestaña *Danger* de los ajustes del proyecto.
   Así se borran la app y el Postgres, y dejan de consumir. La variable `DB_SSLMODE=prefer` que
   se añadió allí se va con el proyecto.
4. El README raíz deja de describir Railway como destino en el mismo cambio que fija la
   decisión sobre la réplica mínima.
