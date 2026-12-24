#!/usr/bin/env bash
# Compara dos versiones de docs/openapi.json y falla si la segunda rompe a un cliente de la
# primera (regla 19). Lo usa el job "contrato" de CI y se ejecuta igual en local:
#
#   .github/scripts/comparar-contrato.sh origin/main
#   .github/scripts/comparar-contrato.sh vieja.json nueva.json
#
# La base es una referencia de git o un archivo; la revision, por defecto, docs/openapi.json.
# Necesita oasdiff en el PATH o en la variable OASDIFF.
#
# Codigos de salida: 0 compatible · 1 cambio incompatible · 2 no se pudo comparar.
#
# Los niveles de .github/oasdiff-niveles.txt no son un ajuste fino: con los de fabrica,
# oasdiff da por bueno borrar un campo de respuesta que no este en "required", y en esta API
# no lo esta ninguno. El porque de cada uno esta en docs/politica-compatibilidad-api.md.
set -euo pipefail

raiz=$(cd "$(dirname "$0")/../.." && pwd)
oasdiff=${OASDIFF:-oasdiff}
base=${1:?uso: comparar-contrato.sh <ref-de-git|archivo> [revision.json]}
revision=${2:-$raiz/docs/openapi.json}

if ! command -v "$oasdiff" > /dev/null; then
  echo "::error::No se encuentra oasdiff ('$oasdiff')." >&2
  exit 2
fi

temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT

if [ -f "$base" ]; then
  cp "$base" "$temporal/base.json"
elif ! git -C "$raiz" show "$base:docs/openapi.json" > "$temporal/base.json"; then
  echo "::error::No se pudo leer docs/openapi.json en '$base'." >&2
  exit 2
fi

codigo=0
"$oasdiff" breaking "$temporal/base.json" "$revision" \
  --severity-levels "$raiz/.github/oasdiff-niveles.txt" \
  --fail-on WARN --color never > "$temporal/salida.txt" || codigo=$?

cat "$temporal/salida.txt"
case $codigo in
  0) echo "Contrato compatible con $base." ;;
  1)
    echo "::error title=Cambio incompatible en la API::Rompe a los clientes ya instalados. El detalle esta en este log y que hacer, en docs/politica-compatibilidad-api.md."
    exit 1
    ;;
  *)
    echo "::error::oasdiff termino con codigo $codigo: no se pudo comparar." >&2
    exit 2
    ;;
esac
