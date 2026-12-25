#!/usr/bin/env bash
# Escribe el SHA del commit mas reciente con imagen publicada, empezando por <commit> y
# bajando por la historia de main. Si <commit> tiene imagen, es el mismo.
#
#   .github/scripts/ultima-imagen.sh <commit>
#
# Que un commit tenga imagen significa que CI termino en verde en el: solo las sube
# deploy-azure.yml, y solo entonces. Pregunta a ghcr.io SIN credenciales, como descarga Azure.
#
# En stdout va solo el SHA; lo demas, en stderr.
# Codigos de salida: 0 encontrada · 1 ninguna en los ultimos MAX_COMMITS (100) ·
# 2 mal uso · 3 no se pudo saber (el registro no responde o el paquete es privado).
set -euo pipefail

repo_imagen=${IMAGEN_REPO:-ghcr.io/claptzzz/cellier}
max=${MAX_COMMITS:-100}
registro=${repo_imagen%%/*}
ruta=${repo_imagen#*/}

commit=$(git rev-parse --verify --quiet "${1:?uso: ultima-imagen.sh <commit>}^{commit}") || {
  echo "'$1' no es un commit de este repositorio." >&2
  exit 2
}

no_se_sabe() {
  echo "$*" >&2
  exit 3
}

respuesta=$(curl -sS --max-time 30 "https://$registro/token?scope=repository:$ruta:pull") ||
  no_se_sabe "no se pudo contactar con $registro."
# ghcr.io niega el token anonimo si el paquete es privado o no existe.
token=$(jq -r '.token // empty' <<< "$respuesta" 2> /dev/null) || token=
[ -n "$token" ] ||
  no_se_sabe "$registro no da acceso anonimo a $ruta (paquete privado o inexistente): $respuesta"

aceptar='application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json'
# --first-parent: los commits de main, no los de las ramas que se mergearon.
commits=$(git rev-list --first-parent --max-count="$max" "$commit")
for sha in $commits; do
  codigo=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' -I \
    -H "Authorization: Bearer $token" -H "Accept: $aceptar" \
    "https://$registro/v2/$ruta/manifests/$sha") ||
    no_se_sabe "no se pudo consultar el manifiesto de $sha en $registro."
  case $codigo in
    200)
      echo "$sha"
      exit 0
      ;;
    404) ;;
    # Un 429 o un 500 no es "no existe": saltarselo elegiria una imagen mas vieja.
    *) no_se_sabe "$registro respondio $codigo al pedir el manifiesto de $sha." ;;
  esac
done
echo "ninguno de los ultimos $max commits desde $commit tiene imagen." >&2
exit 1
