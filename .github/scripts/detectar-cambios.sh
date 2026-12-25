#!/usr/bin/env bash
# Dice si un job de CI tiene algo que comprobar, segun los archivos que cambiaron desde <base>.
# Lo usa la accion .github/actions/cambios y se ejecuta igual en local:
#
#   .github/scripts/detectar-cambios.sh backend origin/main
#
# Escribe correr=true|false en GITHUB_OUTPUT (y siempre en el log). Ante la duda, true: sin
# base, con una base que no es antepasada de HEAD o si cambia el propio CI, el job corre
# entero. Un job de mas cuesta un minuto; uno de menos es un verde falso.
#
# Codigos de salida: 0 decidido · 2 mal uso (job desconocido).
set -euo pipefail

job=${1:?uso: detectar-cambios.sh <job> [base]}
base=${2:-}

# Que rutas mira cada job. docs/openapi.json es el contrato entre backend y movil.
# Un patron de case: el * tambien cruza las barras.
le_importa() {
  case $1 in
    .github/workflows/ci.yml | .github/actions/cambios/* | .github/scripts/detectar-cambios.sh) return 0 ;;
  esac
  case $job:$1 in
    backend:backend/* | backend:docs/openapi.json) return 0 ;;
    contrato:docs/openapi.json | contrato:.github/oasdiff-niveles.txt) return 0 ;;
    contrato:.github/excepciones-contrato/*) return 0 ;;
    contrato:.github/scripts/comparar-contrato.sh | contrato:.github/scripts/probar-comparador.sh) return 0 ;;
    frontend:frontend/*) return 0 ;;
    # design-system.md: un test compara con el los colores de la app.
    mobile:mobile/* | mobile:docs/openapi.json | mobile:docs/design-system.md) return 0 ;;
  esac
  return 1
}

case $job in
  backend | contrato | frontend | mobile) ;;
  *)
    echo "::error::detectar-cambios.sh no conoce el job '$job'." >&2
    exit 2
    ;;
esac

decidir() {
  echo "correr=$1"
  echo "$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "correr=$1" >> "$GITHUB_OUTPUT"; fi
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "**$job**: $2" >> "$GITHUB_STEP_SUMMARY"; fi
  exit 0
}

if [ -z "$base" ]; then
  decidir true "Corre entero: no hay una base con la que comparar."
fi
if ! git merge-base --is-ancestor "$base" HEAD 2> /dev/null; then
  decidir true "Corre entero: '$base' no es un antepasado de HEAD."
fi

# --no-renames: un archivo movido fuera de backend/ cuenta tambien como borrado en backend/.
# -z: sin el, git entrecomilla las rutas con tildes y dejarian de coincidir.
lista=$(mktemp)
trap 'rm -f "$lista"' EXIT
git diff --name-only --no-renames -z "$base" HEAD > "$lista"

total=0
while IFS= read -r -d '' ruta; do
  total=$((total + 1))
  if le_importa "$ruta"; then
    decidir true "Corre: cambio $ruta respecto a ${base:0:12}."
  fi
done < "$lista"

decidir false "Nada que comprobar: ninguno de los $total archivos cambiados respecto a ${base:0:12} es de este job."
