#!/usr/bin/env bash
# Despliega en Azure Container Apps, desde la maquina de una persona con sesion de az, una
# imagen que el workflow "Deploy Azure" ya construyo y subio a ghcr.io.
#
#   infra/desplegar.sh [sha]
#
# Sin argumento toma la punta de main en el remoto (git ls-remote origin), no la copia local
# de origin/main, que puede estar desactualizada. Acepta un SHA abreviado si el commit esta
# en el repo local.
#
# Es el sustituto del job "desplegar" mientras el tenant de Entra no deje crear la identidad
# federada (infra/README.md, "Despliegue manual"). Hace lo mismo que ese job:
#   1. comprueba que ghcr.io sirve la imagen SIN credenciales, como la descarga Azure. Solo
#      existe si el job "imagen" la subio, y ese job solo corre tras CI en verde en main;
#   2. az containerapp update --image <imagen>;
#   3. .github/scripts/esperar-revision.sh: la ultima revision lista y con ESA imagen;
#   4. .github/scripts/verificar-health.sh: 200 con "status":"UP" en la URL publica.
# Sale con 0 solo si se cumplen los cuatro. Si falla despues de tocar Azure, vuelca los logs
# del sistema y de la consola.
#
# Variables opcionales: AZURE_RESOURCE_GROUP (rg-cellier), AZURE_CONTAINER_APP (cellier),
# IMAGEN_REPO (ghcr.io/claptzzz/cellier). Las de los dos scripts de verificacion
# (ESPERA_MAX_S, INTENTOS...) se heredan tal cual.
set -euo pipefail

grupo=${AZURE_RESOURCE_GROUP:-rg-cellier}
app=${AZURE_CONTAINER_APP:-cellier}
repo_imagen=${IMAGEN_REPO:-ghcr.io/claptzzz/cellier}

raiz=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
scripts="$raiz/.github/scripts"

error() {
  echo "ERROR: $*" >&2
  exit 1
}

if [ $# -gt 1 ]; then
  echo "uso: $0 [sha]" >&2
  exit 2
fi

for herramienta in az jq curl git; do
  command -v "$herramienta" >/dev/null || error "falta '$herramienta' en el PATH."
done

# --- 1. El commit -----------------------------------------------------------------------

if [ $# -eq 0 ]; then
  linea=$(git -C "$raiz" ls-remote origin refs/heads/main) ||
    error "no se pudo leer main en el remoto 'origin'."
  sha=${linea%%[[:space:]]*}
  echo "Commit: $sha (punta de main en origin)"
else
  arg=$1
  if [[ "$arg" =~ ^[0-9a-f]{40}$ ]]; then
    sha=$arg
  elif [[ "$arg" =~ ^[0-9a-f]{7,39}$ ]]; then
    # Solo hexadecimal: un nombre de rama o "HEAD" no se resuelve aqui, a proposito.
    sha=$(git -C "$raiz" rev-parse --verify --quiet "${arg}^{commit}") ||
      error "'$arg' no es un commit del repo local (git fetch y reintenta, o pasa el SHA completo)."
  else
    error "'$arg' no es un SHA (7 a 40 caracteres hexadecimales en minuscula)."
  fi
  echo "Commit: $sha"
fi
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || error "SHA invalido: '$sha'."
imagen="$repo_imagen:$sha"

# --- 2. La imagen en ghcr.io, sin credenciales ------------------------------------------

# Registro y repositorio: ghcr.io/claptzzz/cellier -> ghcr.io + claptzzz/cellier.
registro=${repo_imagen%%/*}
ruta=${repo_imagen#*/}
respuesta_token=$(curl -sS --max-time 30 "https://$registro/token?scope=repository:$ruta:pull") ||
  error "no se pudo contactar con $registro."
token=$(jq -r '.token // empty' <<<"$respuesta_token")
if [ -z "$token" ]; then
  # ghcr.io niega el token anonimo si el paquete es privado o no existe. Privado tambien es
  # un fallo: la Container App descarga sin credenciales y no podria arrancarlo.
  error "$registro no da acceso anonimo a $ruta (paquete privado o inexistente): $respuesta_token"
fi
aceptar='application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json'
codigo=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' -I \
  -H "Authorization: Bearer $token" -H "Accept: $aceptar" \
  "https://$registro/v2/$ruta/manifests/$sha") || error "no se pudo consultar el manifiesto en $registro."
case "$codigo" in
  200) echo "Imagen: $imagen existe y se descarga sin credenciales." ;;
  404) error "$imagen no existe. El job 'imagen' de Deploy Azure no la subio: CI no termino en verde para ese commit, o el commit no llego a main." ;;
  *) error "$registro respondio $codigo al pedir el manifiesto de $imagen." ;;
esac

# --- 3. Sesion de Azure -----------------------------------------------------------------

cuenta=$(az account show --query "{nombre: name, id: id}" -o json 2>/dev/null) ||
  error "no hay sesion de Azure: ejecuta 'az login'."
echo "Suscripcion: $(jq -r .nombre <<<"$cuenta") ($(jq -r .id <<<"$cuenta"))"

anterior=$(az containerapp show -g "$grupo" -n "$app" \
  --query "properties.template.containers[0].image" -o tsv) ||
  error "no se encuentra la Container App '$app' en el grupo '$grupo'."
echo "Container App: $grupo/$app, ahora con $anterior"
if [ "$anterior" = "$imagen" ]; then
  echo "Ya lleva esa imagen: la actualizacion no crea una revision nueva, pero se verifica igual."
fi

# --- 4. Actualizar y verificar ----------------------------------------------------------

diagnostico() {
  echo "--- Logs del sistema (descarga de imagen, probes, reinicios) ---" >&2
  az containerapp logs show -g "$grupo" -n "$app" --type system --tail 100 >&2 || true
  echo "--- Logs de la consola ---" >&2
  az containerapp logs show -g "$grupo" -n "$app" --type console --tail 100 >&2 || true
}

echo "Actualizando $app a $imagen..."
if ! az containerapp update -g "$grupo" -n "$app" --image "$imagen" --only-show-errors --output none; then
  diagnostico
  error "az containerapp update fallo."
fi

if ! "$scripts/esperar-revision.sh" "$grupo" "$app" "$imagen"; then
  diagnostico
  error "la revision nueva no quedo lista con $imagen."
fi

fqdn=$(az containerapp show -g "$grupo" -n "$app" --query "properties.configuration.ingress.fqdn" -o tsv)
[ -n "$fqdn" ] || error "la Container App no tiene FQDN de ingress."

if ! "$scripts/verificar-health.sh" "https://$fqdn"; then
  diagnostico
  error "https://$fqdn/actuator/health no respondio 200 con status UP."
fi

echo "Desplegado y verificado: $imagen en https://$fqdn"
