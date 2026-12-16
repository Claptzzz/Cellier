# Cellier en Azure

Infraestructura como código del backend de Cellier (API + SPA en la misma imagen) en una
suscripción **Azure for Students**. Todo está dimensionado para caber en los servicios
gratuitos. Cada comando de este documento lo ejecuta una persona, nunca un agente sin
confirmación (regla 21 de `CLAUDE.md`).

| Recurso | Qué es | Por qué no cuesta |
|---|---|---|
| Container App `cellier` | 0,5 vCPU, 1 GiB, de 0 a 1 réplica | Plan de consumo: cada mes y por suscripción son gratis 180 000 vCPU-s, 360 000 GiB-s y 2 millones de peticiones. Con escala a cero solo se consume mientras hay tráfico |
| Entorno `cellier-env` | Entorno solo de consumo, sin VNet | La gestión del plan solo se cobra con perfiles dedicados o VNet propia, y aquí no hay ninguna de las dos cosas |
| Log Analytics `cellier-logs` | Logs de la aplicación y del sistema, 30 días | Ver [Logs](#logs-log-analytics-con-tope-diario) |
| PostgreSQL `cellier-pg-<sufijo>` | Flexible Server, Burstable **B1MS**, PostgreSQL 16, 32 GB | La oferta de 12 meses cubre 750 h/mes de B1MS (un servidor encendido todo el mes son 744 h), 32 GB de almacenamiento y 32 GB de backup |

> **Los 12 meses gratis son para clientes nuevos de Azure** ("new Azure customers only", en
> la página de Azure for Students). Pasados esos 12 meses, el B1MS se cobra del crédito. Sin
> tarjeta asociada, la suscripción de estudiante se desactiva al agotar el crédito: no
> genera una factura, pero la aplicación se apaga.

Lo que **no** se activa, porque saldría del gratuito: autocrecimiento del almacenamiento,
alta disponibilidad, backup geo-redundante y perfiles dedicados de Container Apps.

## Orden del primer despliegue

El Bicep necesita una imagen que ya exista en `ghcr.io`, y esa imagen la construye el
workflow de despliegue. Por eso el primer despliegue sigue este orden:

1. [Preparar la suscripción](#1-preparar-la-suscripción) (una vez).
2. [Validar el Bicep sin desplegar](#2-validar-sin-desplegar).
3. Mergear el workflow de despliegue en `main`. Su primera ejecución sube la imagen a
   `ghcr.io/claptzzz/cellier:<sha>` y falla **a propósito** en el paso de Azure, porque la
   identidad todavía no existe. La identidad federada y las variables de GitHub se
   documentan junto con ese workflow.
4. [Crear el grupo de recursos y desplegar](#3-crear-el-grupo-de-recursos-y-desplegar) con
   esa imagen.
5. Configurar la identidad federada y relanzar el job fallido: ese es el primer despliegue
   verificado.
6. [Autorizar el origen nuevo en Google](#5-google-cloud-console-el-origen-nuevo).
7. Opcional: [migrar los datos desde Railway](#6-opcional-migrar-los-datos-desde-railway).
8. [Apagar Railway](#7-apagar-railway).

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
export IMAGEN="ghcr.io/claptzzz/cellier:<sha del commit que subió el workflow>"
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

- **La imagen.** Después del primer despliegue, la imagen la cambia el workflow, no el
  Bicep. Si vuelves a desplegar el Bicep con una imagen vieja, la app vuelve a esa imagen.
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
| Startup | `/actuator/health` | Hasta 110 s (10 de espera inicial + 10 intentos cada 10 s). La JVM con 0,5 vCPU arranca lenta, y el primer arranque aplica las migraciones. Incluye la base: si no conecta, la app no ha arrancado |
| Readiness | `/actuator/health` | Incluye la base. Si Postgres cae, la réplica deja de recibir tráfico, pero no se reinicia |
| Liveness | `/actuator/health/liveness` | **Sin** la base. Contra `/actuator/health`, una caída de Postgres de unos segundos reiniciaría el contenedor en bucle, y cada reinicio sería otro arranque en frío |

Las tres rutas son públicas (`SecurityConfig` permite `/actuator/health/**`). La startup se
comprueba cada 10 s, así que **el arranque en frío medido incluye hasta 10 s de espera entre
sondeos**. Es un parámetro que se puede ajustar después de medir.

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
# En directo (la réplica tiene que estar viva):
az containerapp logs show -g rg-cellier -n cellier --type console --follow
az containerapp logs show -g rg-cellier -n cellier --type system --tail 50

# Guardados (pueden tardar varios minutos en aparecer):
WS=$(az monitor log-analytics workspace show -g rg-cellier -n cellier-logs --query customerId -o tsv)
az monitor log-analytics query -w "$WS" -o table --analytics-query "
  ContainerAppConsoleLogs_CL
  | where ContainerAppName_s == 'cellier'
  | where TimeGenerated > ago(1h)
  | project TimeGenerated, RevisionName_s, Log_s
  | order by TimeGenerated asc"
# Logs del sistema (descarga de imagen, probes, reinicios): ContainerAppSystemLogs_CL,
# mismas columnas.
```

Para confirmar que Flyway encontró la base al día, busca `Schema "public" is up to date` o,
en el primer arranque, `Successfully applied 6 migrations`.

**Si el tope se alcanza.** Para enterarse, la documentación propone una alerta sobre
`_LogOperation | where Category =~ "Ingestion" | where Detail contains "OverQuota"`. No se
crea aquí. Para subir el tope: `--parameters logDailyCapGb=0.15`. 0,16 GB/día ya suma unos
5 GB al mes.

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
