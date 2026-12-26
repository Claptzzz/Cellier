#!/usr/bin/env bash
# Dice si un job de CI tiene algo que comprobar, segun los archivos que cambiaron desde <base>.
# Lo usa la accion .github/actions/cambios y se ejecuta igual en local:
#
#   .github/scripts/detectar-cambios.sh backend origin/main
#
# "imagen" no es un job de CI: dice si entre dos commits cambio algo que entra en la imagen
# de produccion. Lo preguntan deploy-azure.yml, para no construirla sin motivo, e
# infra/desplegar.sh, para saber si la ultima publicada vale para el commit pedido.
#
# Escribe correr=true|false en GITHUB_OUTPUT (y siempre en el log). Ante la duda, true: sin
# base, con una base que no es antepasada de HEAD o si cambia el propio CI, el job corre
# entero. Un job de mas cuesta un minuto; uno de menos es un verde falso.
#
# Codigos de salida: 0 decidido · 2 mal uso (job desconocido).
set -euo pipefail

job=${1:?uso: detectar-cambios.sh <job> [base] [hasta]}
base=${2:-}
hasta=${3:-HEAD}

# Que rutas mira cada job. docs/openapi.json es el contrato entre backend y movil.
# Un patron de case: el * tambien cruza las barras.
le_importa() {
  local job=$1 ruta=$2
  case $ruta in
    .github/workflows/ci.yml | .github/actions/cambios/* | .github/scripts/detectar-cambios.sh) return 0 ;;
  esac
  case $job:$ruta in
    backend:backend/* | backend:docs/openapi.json) return 0 ;;
    contrato:docs/openapi.json | contrato:.github/oasdiff-niveles.txt) return 0 ;;
    contrato:.github/excepciones-contrato/*) return 0 ;;
    contrato:.github/scripts/comparar-contrato.sh | contrato:.github/scripts/probar-comparador.sh) return 0 ;;
    frontend:frontend/*) return 0 ;;
    # Los e2e levantan el backend, la web y su propia base: todo lo que arrancan cuenta.
    e2e:frontend/* | e2e:backend/* | e2e:docker-compose.e2e.yml) return 0 ;;
    # Un test compara los colores de la app y los de la web con design-system.md.
    mobile:docs/design-system.md | mobile:frontend/src/styles.scss) return 0 ;;
    mobile:mobile/* | mobile:docs/openapi.json) return 0 ;;
    imagen:Dockerfile | imagen:.dockerignore | imagen:.github/workflows/deploy-azure.yml) return 0 ;;
  esac
  # La imagen lleva el backend y la web: sus rutas son las de esos dos jobs, no una copia.
  if [ "$job" = imagen ]; then
    le_importa backend "$ruta" || le_importa frontend "$ruta"
    return
  fi
  return 1
}

case $job in
  backend | contrato | frontend | e2e | mobile | imagen) ;;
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
if ! git merge-base --is-ancestor "$base" "$hasta" 2> /dev/null; then
  decidir true "Corre entero: '$base' no es un antepasado de $hasta."
fi

# --no-renames: un archivo movido fuera de backend/ cuenta tambien como borrado en backend/.
# -z: sin el, git entrecomilla las rutas con tildes y dejarian de coincidir.
lista=$(mktemp)
trap 'rm -f "$lista"' EXIT
git diff --name-only --no-renames -z "$base" "$hasta" > "$lista"

total=0
while IFS= read -r -d '' ruta; do
  total=$((total + 1))
  if le_importa "$job" "$ruta"; then
    decidir true "Corre: cambio $ruta respecto a ${base:0:12}."
  fi
done < "$lista"

decidir false "Nada que comprobar: ninguno de los $total archivos cambiados respecto a ${base:0:12} es de este job."
