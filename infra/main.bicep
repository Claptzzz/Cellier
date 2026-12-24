// Infraestructura de Cellier en Azure: una Container App (API + SPA en la misma imagen) y
// un PostgreSQL Flexible Server. Se despliega en un grupo de recursos existente:
//
//   az deployment group create -g <grupo> -f infra/main.bicep -p containerImage=... (ver README)
//
// Ajustada a una suscripcion Azure for Students: todo lo que aqui se crea cabe en los
// servicios gratuitos (Container Apps de consumo con su cuota mensual, Postgres B1MS con
// 32 GB durante 12 meses, Log Analytics por debajo de la cuota gratuita de ingesta). Las
// razones de cada valor estan en infra/README.md.
//
// Versiones de API: las ultimas no preview segun la referencia de plantillas de Microsoft
// Learn, consultada el 2026-12-15.

targetScope = 'resourceGroup'

// ---------------------------------------------------------------------------
// Parametros
// ---------------------------------------------------------------------------

@description('Region de la Container App, su entorno y Log Analytics. Por defecto, la del grupo de recursos (brazilsouth segun el README).')
param location string = resourceGroup().location

@description('Region del PostgreSQL. Aparte porque las suscripciones de estudiante a veces restringen Flexible Server en una region y no Container Apps. Si difieren, cada consulta cruza regiones.')
param postgresLocation string = location

@description('Imagen del contenedor, SIEMPRE por SHA: ghcr.io/<owner>/cellier:<sha>. Sin valor por defecto a proposito.')
param containerImage string

@description('Nombre de la Container App. Forma parte de la URL publica.')
param appName string = 'cellier'

@description('Nombre del entorno de Container Apps.')
param environmentName string = 'cellier-env'

@description('Nombre del workspace de Log Analytics.')
param workspaceName string = 'cellier-logs'

@description('Nombre del servidor PostgreSQL. Es GLOBAL en Azure (forma parte de <nombre>.postgres.database.azure.com), de ahi el sufijo.')
param postgresServerName string = 'cellier-pg-${uniqueString(resourceGroup().id)}'

@description('Nombre de la base de datos de la aplicacion.')
param databaseName string = 'cellier'

@description('Usuario administrador del PostgreSQL; la aplicacion se conecta con el (Flyway necesita crear el esquema). No puede ser admin, root, azure_superuser, guest ni public, ni empezar por pg_.')
param dbAdminLogin string = 'cellier'

@secure()
@minLength(8)
@description('Contrasena del administrador del PostgreSQL. Llega al contenedor como secreto DB_PASSWORD.')
param dbAdminPassword string

@secure()
@minLength(32)
@description('Clave HMAC de los access token (minimo 32 bytes). Llega al contenedor como secreto JWT_SECRET.')
param jwtSecret string

@description('Client id de OAuth de Google. El mismo que se inlina en el bundle al construir la imagen.')
param googleClientId string

@description('Claim iss de los tokens que emite Cellier. Mismo valor por defecto que application.yml.')
param jwtIssuer string = 'https://cellier.app'

@minValue(0)
@maxValue(1)
@description('Replicas minimas. 0 = escala a cero (arranque en frio en la primera peticion tras el reposo).')
param minReplicas int = 0

@minValue(1)
@maxValue(3)
@description('Replicas maximas. 1 basta para el uso del proyecto y deja el pool de Hikari (10) muy lejos del maximo de conexiones de B1MS.')
param maxReplicas int = 1

@description('Tope diario de ingesta de Log Analytics en GB. 0.1 GB/dia como maximo suma unos 3,1 GB al mes, por debajo de los 5 GB gratuitos por cuenta de facturacion (ver README).')
param logDailyCapGb string = '0.1'

// ---------------------------------------------------------------------------
// Logs: Log Analytics con 30 dias y tope diario
// ---------------------------------------------------------------------------

resource logs 'Microsoft.OperationalInsights/workspaces@2026-03-01' = {
  name: workspaceName
  location: location
  properties: {
    sku: {
      // Pago por uso: es el plan al que aplica la cuota gratuita de 5 GB/mes. El plan Free
      // heredado no admite workspaces nuevos desde el 1 de julio de 2022.
      name: 'PerGB2018'
    }
    // 30 dias: entra en los 31 que incluye el precio de ingesta. Bajarla de ahi no ahorra
    // nada; subirla si cuesta.
    retentionInDays: 30
    workspaceCapping: {
      // La API lo trata como numero decimal; Bicep no tiene literales decimales.
      dailyQuotaGb: json(logDailyCapGb)
    }
    features: {
      enableLogAccessUsingOnlyResourcePermissions: true
      // NO se desactiva la autenticacion local: Container Apps envia los logs con la
      // clave compartida del workspace (logAnalyticsConfiguration.sharedKey).
      disableLocalAuth: false
    }
  }
}

// ---------------------------------------------------------------------------
// Entorno de Container Apps
// ---------------------------------------------------------------------------

resource environment 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: environmentName
  location: location
  properties: {
    // Entorno EXPRESS. La primera version de esta plantilla no fijaba environmentMode (API
    // 2026-07-01, que no documenta valor por defecto) y Azure creo el entorno express el
    // 2026-12-16, aunque la FAQ de express dice que una plantilla crea uno estandar. Se
    // declara para que la plantilla diga lo que hay: sin la propiedad, what-if la marca
    // como borrada. Express (Microsoft Learn, "Azure Container Apps express overview"):
    // precio de consumo sin cuota de entorno, una sola revision activa, sondeos HTTP y TCP
    // (no exec), sin perfiles de carga (aunque el recurso devuelve workloadProfiles con uno
    // llamado Consumption) y SIN "Azure Monitor logging". Pasar a estandar es recrear el
    // entorno, con URL nueva. Ver "Logs del sistema: deuda" en infra/README.md.
    environmentMode: 'Express'
    // Los logs de la consola llegan a ContainerAppConsoleLogs_CL. Los del sistema NO
    // llegan: deuda con nombre en infra/README.md, "Logs del sistema: deuda".
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
    zoneRedundant: false
  }
}

// ---------------------------------------------------------------------------
// PostgreSQL Flexible Server: B1MS, 32 GB, PostgreSQL 16
// ---------------------------------------------------------------------------

resource postgres 'Microsoft.DBforPostgreSQL/flexibleServers@2026-10-01' = {
  name: postgresServerName
  location: postgresLocation
  sku: {
    // La oferta gratuita de 12 meses cubre exactamente esta instancia: 750 h/mes de
    // Burstable B1MS, 32 GB de almacenamiento y 32 GB de backup.
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    version: '16'
    administratorLogin: dbAdminLogin
    administratorLoginPassword: dbAdminPassword
    authConfig: {
      activeDirectoryAuth: 'Disabled'
      passwordAuth: 'Enabled'
    }
    storage: {
      storageSizeGB: 32
      // Sin autocrecimiento: creceria por encima de los 32 GB gratuitos sin avisar.
      // Lleno, el servidor pasa a solo lectura, que es preferible a una factura.
      autoGrow: 'Disabled'
    }
    backup: {
      backupRetentionDays: 7
      // El backup geo-redundante duplica el almacenamiento de backup en otra region.
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      // Alta disponibilidad = un segundo servidor en espera, facturado aparte.
      mode: 'Disabled'
    }
    network: {
      // Sin VNet. El firewall bloquea todo salvo la regla de abajo.
      publicNetworkAccess: 'Enabled'
    }
  }
}

// Flexible Server rechaza CREATE EXTENSION de toda extension que no este en esta lista, y
// el administrador no es superusuario. V1 crea pgcrypto (gen_random_uuid) y V2 crea citext
// (correo sin distinguir mayusculas): sin esto, Flyway falla en V1 en el primer arranque.
// Si una migracion futura anade otra extension, se anade aqui ANTES de desplegarla.
resource allowedExtensions 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2026-10-01' = {
  parent: postgres
  name: 'azure.extensions'
  properties: {
    value: 'CITEXT,PGCRYPTO'
    source: 'user-override'
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2026-10-01' = {
  parent: postgres
  name: databaseName
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
  // Flexible Server no admite dos operaciones a la vez sobre el mismo servidor: crear la
  // configuracion, la base y la regla en paralelo puede fallar con un conflicto. Se encadenan.
  dependsOn: [
    allowedExtensions
  ]
}

// start = end = 0.0.0.0 es la regla especial "permitir servicios de Azure": admite
// conexiones desde CUALQUIER IP de Azure, tambien de suscripciones de otros clientes.
// Lo que protege la base es la contrasena y TLS. Ver la seccion del README.
resource firewallAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2026-10-01' = {
  parent: postgres
  name: 'AllowAllAzureServicesAndResourcesWithinAzureIps'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
  // Encadenada tras la base: ver el comentario de `database`.
  dependsOn: [
    database
  ]
}

// ---------------------------------------------------------------------------
// Container App
// ---------------------------------------------------------------------------

var containerPort = 8080

resource app 'Microsoft.App/containerApps@2026-07-01' = {
  name: appName
  location: location
  properties: {
    environmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: containerPort
        transport: 'auto'
        // HTTP se redirige a HTTPS. La app ve el esquema original por X-Forwarded-Proto
        // (server.forward-headers-strategy: framework).
        allowInsecure: false
      }
      // Los sensibles como secretos de Container Apps, no como variables planas: no se
      // muestran en el portal ni en `az containerapp show`.
      secrets: [
        {
          name: 'db-password'
          value: dbAdminPassword
        }
        {
          name: 'jwt-secret'
          value: jwtSecret
        }
      ]
      // Sin registries: la imagen de ghcr.io es publica y se descarga sin credenciales.
    }
    template: {
      // Sin revisionSuffix: el entorno express lo ignora. El 2026-12-24 se desplego esta
      // plantilla con revisionSuffix 'bicep-<fecha>-<hora>'. El despliegue salio Succeeded,
      // pero template.revisionSuffix quedo en null y la unica revision siguio llamandose
      // cellier--latest, recreada a las 13:19:40 UTC con las probes nuevas. Express tiene
      // una sola revision: un despliegue reemplaza la que corre (infra/README.md,
      // "Revisiones").
      containers: [
        {
          name: 'cellier'
          image: containerImage
          resources: {
            // Combinacion valida del plan de consumo (0,5 vCPU : 1 GiB). La JVM usa el 75 %
            // como heap (JAVA_TOOL_OPTIONS en el Dockerfile).
            cpu: json('0.5')
            memory: '1Gi'
          }
          // Variables de la tabla del README raiz ("Variables de entorno en produccion").
          env: [
            { name: 'SPRING_PROFILES_ACTIVE', value: 'prod' }
            { name: 'PORT', value: string(containerPort) }
            { name: 'DB_HOST', value: postgres.properties.fullyQualifiedDomainName }
            { name: 'DB_PORT', value: '5432' }
            { name: 'DB_NAME', value: databaseName }
            { name: 'DB_USER', value: dbAdminLogin }
            { name: 'DB_PASSWORD', secretRef: 'db-password' }
            // Flexible Server rechaza conexiones sin TLS. require es ademas el valor por
            // defecto del perfil prod; se fija aqui para que no dependa de el.
            { name: 'DB_SSLMODE', value: 'require' }
            { name: 'GOOGLE_CLIENT_ID', value: googleClientId }
            { name: 'JWT_SECRET', secretRef: 'jwt-secret' }
            { name: 'JWT_ISSUER', value: jwtIssuer }
          ]
          probes: [
            // Arranque: el primer sondeo a los 15 s y despues cada 5 s, hasta 15 + 10 x 5 =
            // 65 s antes de dar el contenedor por muerto. failureThreshold no pasa de 10 en
            // Container Apps, asi que cada segundo menos de periodo es un segundo menos de
            // margen. Con la cache AOT, Spring arranca en Azure en 18-21 s desde que el
            // contenedor empieza (logs del 2026-12-23); sin ella, en unos 33 s. 65 s es el
            // doble del peor de los dos. Antes: primer sondeo a los 10 s y cada 10 s (hasta
            // 110 s de margen), y el arranque en frio esperaba hasta 10 s entre sondeos.
            // Contra /actuator/health, que incluye la base: si no conecta, no arranco.
            {
              type: 'Startup'
              httpGet: {
                path: '/actuator/health'
                port: containerPort
              }
              initialDelaySeconds: 15
              periodSeconds: 5
              timeoutSeconds: 5
              failureThreshold: 10
            }
            // Readiness: incluye la base. Si Postgres cae, la replica deja de recibir
            // trafico, pero no se reinicia. Cada 2 s, no 5: tras la startup, la replica no
            // recibe trafico hasta el primer readiness bueno. Con 5 fallos seguidos se sale
            // del balanceo a los 10 s, cerca de los 15 de antes.
            {
              type: 'Readiness'
              httpGet: {
                path: '/actuator/health'
                port: containerPort
              }
              periodSeconds: 2
              timeoutSeconds: 2
              failureThreshold: 5
            }
            // Liveness: SOLO el estado interno de la app, sin la base. Contra
            // /actuator/health, una caida de Postgres de unos segundos reiniciaria el
            // contenedor en bucle, y cada reinicio seria otro arranque en frio.
            {
              type: 'Liveness'
              httpGet: {
                path: '/actuator/health/liveness'
                port: containerPort
              }
              periodSeconds: 10
              timeoutSeconds: 3
              failureThreshold: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: maxReplicas
        rules: [
          {
            name: 'http'
            http: {
              metadata: {
                concurrentRequests: '50'
              }
            }
          }
        ]
      }
    }
  }
  dependsOn: [
    // Que las extensiones, la base y la regla existan antes de la primera revision: si
    // no, el primer arranque puede fallar contra un firewall que aun no deja pasar o en
    // un CREATE EXTENSION todavia no permitido.
    allowedExtensions
    database
    firewallAzure
  ]
}

// ---------------------------------------------------------------------------
// Salidas
// ---------------------------------------------------------------------------

@description('URL publica de la aplicacion. Es el origen que hay que autorizar en Google Cloud Console.')
output appUrl string = 'https://${app.properties.configuration.ingress.fqdn}'

@description('Nombre de la Container App, para az containerapp y para el workflow de despliegue.')
output containerAppName string = app.name

@description('Host del PostgreSQL, para la migracion de datos opcional.')
output postgresHost string = postgres.properties.fullyQualifiedDomainName

@description('Id del workspace (customerId), para consultar los logs con az monitor log-analytics query.')
output logAnalyticsWorkspaceId string = logs.properties.customerId
