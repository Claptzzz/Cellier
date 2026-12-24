# syntax=docker/dockerfile:1
#
# Imagen de Cellier para Azure Container Apps. Una sola imagen sirve la API y la SPA: el
# perfil `frontend` del pom construye Angular y deja el resultado en
# target/classes/static, dentro del propio JAR.
#
# La construye y sube a ghcr.io el workflow "Deploy Azure". Para construirla en local:
#   docker build --build-arg GOOGLE_CLIENT_ID=<el real> -t cellier .
#
# Java 25 en las dos etapas: es el <java.version> real de backend/pom.xml.

# ---------------------------------------------------------------------------
# 1. Compilacion: JDK + Maven wrapper + Node (lo baja frontend-maven-plugin)
# ---------------------------------------------------------------------------
FROM eclipse-temurin:25-jdk AS build

# Imagen Debian a proposito, no Alpine: frontend-maven-plugin descarga un Node
# enlazado contra glibc y en musl no arranca.
WORKDIR /build

# Node 26 enlaza contra libatomic, que la imagen base de Temurin no trae: sin esto el
# binario que descarga frontend-maven-plugin muere con
# "error while loading shared libraries: libatomic.so.1" y el build falla en `npm ci`.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libatomic1 \
 && rm -rf /var/lib/apt/lists/*

# El client id de Google se INLINA en el bundle de Angular, asi que tiene que estar
# presente en tiempo de compilacion. Llega como build arg porque no es un secreto
# —viaja al navegador de todos modos— pero tampoco se versiona.
#
# Va tambien como ENV porque quien lo lee no es Docker: es
# frontend/scripts/sync-environment.mjs, que corre como subproceso de Maven y busca
# process.env.GOOGLE_CLIENT_ID. Sin .env en disco cae a la variable de entorno, que es
# justo el caso del contenedor (comprobado: "generado desde variable de entorno").
ARG GOOGLE_CLIENT_ID=""
ENV GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}

COPY . .

# El wrapper viene con modo 755 desde git, pero no se da por supuesto: en Windows o tras
# un `git archive` el bit se pierde y el build falla con "permission denied".
# distributionType=only-script, asi que no hace falta maven-wrapper.jar en el repo.
RUN chmod +x backend/mvnw

# -DskipTests: los tests necesitan una base de datos y ya se ejecutan en el repositorio.
RUN cd backend && ./mvnw -B -ntp -Pfrontend package -DskipTests

# Forma extraida del JAR: cellier.jar con solo las clases propias y lib/ con las
# dependencias. La cache AOT de la etapa 2 solo funciona con esta forma; con el fat jar
# la JVM no la usa (Spring Boot, "AOT Cache"). Extraer ya arranca algo mas rapido por si
# solo, porque la JVM deja de leer JARs anidados.
RUN java -Djarmode=tools -jar backend/target/*.jar extract \
      --destination /build/extraido --application-filename cellier.jar

# ---------------------------------------------------------------------------
# 2. Ejecucion: el JRE, la aplicacion extraida y su cache AOT
# ---------------------------------------------------------------------------
FROM eclipse-temurin:25-jre AS runtime

WORKDIR /app

# Sin esto la JVM mira la memoria del HOST, no la del contenedor, y calcula un heap que
# no cabe: el proceso muere por OOM del cgroup sin dejar ni un stacktrace.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"

# Usuario sin privilegios. La imagen no escribe en disco en ejecucion: el estado vive en
# Postgres. /app es suyo solo para que el entrenamiento de abajo pueda escribir la cache;
# WORKDIR lo crea como root.
RUN useradd --system --create-home --uid 10001 cellier && chown cellier:cellier /app
USER cellier

COPY --from=build --chown=cellier:cellier /build/extraido/lib/ /app/lib/
COPY --from=build --chown=cellier:cellier /build/extraido/cellier.jar /app/cellier.jar

# Cache AOT de Java 25 (JEP 483 y 514): clases ya cargadas y enlazadas de un arranque de
# entrenamiento. A 0,5 vCPU y 1 GiB, Spring arranca en un 45-48 % menos de tiempo (medido
# en local, ver infra/README.md). Vale mientras no cambien ni el JDK ni el classpath, y los
# dos salen de esta misma imagen.
#
# El entrenamiento arranca el contexto de Spring con el perfil prod y sale
# (spring.context.exit=onRefresh). En el build no hay base de datos, asi que se apagan
# solo las piezas que conectarian: Flyway, la validacion del esquema de Hibernate y su
# consulta de metadatos, con el dialecto fijado a mano. Las variables son FICTICIAS y
# solo existen durante este RUN: ningun secreto real entra en el build.
#
# `test -s`: si la JVM no puede escribir la cache, lo dice en el log pero sale con 0, y
# el build terminaria en verde con una imagen sin cache. Asi falla. El `rm` quita el
# archivo de contadores de la JVM y los directorios vacios de Tomcat que el entrenamiento
# deja en /tmp: si no, se quedarian en la capa publicada.
RUN SPRING_PROFILES_ACTIVE=prod \
    DB_HOST=entrenamiento-sin-base DB_PORT=5432 DB_NAME=x DB_USER=x DB_PASSWORD=x \
    GOOGLE_CLIENT_ID=entrenamiento JWT_SECRET=valor-ficticio-de-entrenamiento-no-es-un-secreto \
    java -XX:AOTCacheOutput=/app/cellier.aot \
      -Dspring.context.exit=onRefresh \
      -Dspring.flyway.enabled=false \
      -Dspring.jpa.hibernate.ddl-auto=none \
      -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false \
      -Dspring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect \
      -jar /app/cellier.jar \
 && test -s /app/cellier.aot \
 && rm -rf /tmp/hsperfdata_cellier /tmp/tomcat.* /tmp/tomcat-docbase.*

# Documental: el puerto real lo decide PORT en ejecucion (ver el perfil prod).
EXPOSE 8080

# Sin -XX:AOTMode=on a proposito: si la cache no encaja, la JVM escribe "Unable to use AOT
# cache" en stderr y arranca igual, mas lento. Con on, no arrancaria.
ENTRYPOINT ["java", "-XX:AOTCache=/app/cellier.aot", "-jar", "/app/cellier.jar"]
