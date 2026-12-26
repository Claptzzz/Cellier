#!/usr/bin/env bash
# Falsifica detectar-cambios.sh en un repositorio de mentira: tiene que saber decir que no
# (si no, el filtro no ahorra nada) y, sobre todo, no decir que no cuando toca correr.
set -euo pipefail

detector=$(cd "$(dirname "$0")" && pwd)/detectar-cambios.sh
temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT
fallos=0
unset GITHUB_OUTPUT GITHUB_STEP_SUMMARY

cd "$temporal"
git init -q
git config user.name prueba
git config user.email prueba@example.invalid
git config commit.gpgsign false
git config core.hooksPath /dev/null
mkdir -p backend frontend docs mobile
echo 'contenido suficiente para que git detecte el movimiento' > backend/A.java
echo '{}' > docs/openapi.json
touch frontend/a.ts mobile/a.ts
git add -A && git commit -qm base
base=$(git rev-parse HEAD)

# comprobar <descripcion> <base> <jobs que corren>
comprobar() {
  local job esperado salida
  for job in backend contrato frontend e2e mobile imagen; do
    esperado=false
    if [[ " $3 " == *" $job "* ]]; then esperado=true; fi
    # Sin "| head": cerraria la tuberia antes de tiempo y daria fallos intermitentes.
    salida=$("$detector" "$job" "$2") || salida="error"
    salida=${salida%%$'\n'*}
    if [ "$salida" = "correr=$esperado" ]; then
      echo "ok     $1 · $job -> $esperado"
    else
      echo "FALLA  $1 · $job: '$salida', se esperaba correr=$esperado"
      fallos=$((fallos + 1))
    fi
  done
}

# caso <descripcion> <jobs que corren> <ruta>...: un commit que toca esas rutas.
caso() {
  local descripcion=$1 jobs=$2 ruta
  shift 2
  git reset -q --hard "$base"
  for ruta in "$@"; do
    mkdir -p "$(dirname "$ruta")"
    echo cambio >> "$ruta"
  done
  git add -A && git commit -qm "$descripcion"
  comprobar "$descripcion" "$base" "$jobs"
}

todos="backend contrato frontend e2e mobile imagen"
caso 'solo mobile' 'mobile' mobile/a.ts
caso 'solo documentacion' '' docs/arquitectura.md README.md
caso 'solo backend' 'backend e2e imagen' backend/A.java
caso 'solo frontend' 'frontend e2e imagen' frontend/a.ts
caso 'los propios e2e' 'frontend e2e imagen' frontend/e2e/tests/01.spec.ts
caso 'la base de los e2e' 'e2e' docker-compose.e2e.yml
caso 'la base de desarrollo' '' docker-compose.yml
caso 'el sistema de diseno' 'mobile' docs/design-system.md
caso 'los colores de la web' 'frontend e2e mobile imagen' frontend/src/styles.scss
caso 'la especificacion' 'backend contrato mobile imagen' docs/openapi.json
caso 'una excepcion al contrato' 'contrato' .github/excepciones-contrato/x.txt
caso 'el workflow de CI' "$todos" .github/workflows/ci.yml
caso 'mobile y backend' 'backend e2e mobile imagen' mobile/a.ts backend/A.java
caso 'el Dockerfile' 'imagen' Dockerfile
caso 'lo que excluye el build de la imagen' 'imagen' .dockerignore
caso 'el workflow que construye la imagen' 'imagen' .github/workflows/deploy-azure.yml
caso 'infra y su script' '' infra/main.bicep infra/desplegar.sh
caso 'una ruta con tilde' 'backend e2e imagen' 'backend/ración.txt'
caso 'un prefijo parecido' '' backend-viejo/A.java

git reset -q --hard "$base"
git mv backend/A.java mobile/A.java && git commit -qm mover
comprobar 'mover un archivo de backend a mobile' "$base" 'backend e2e mobile imagen'

caso 'preparacion: solo mobile' 'mobile' mobile/a.ts
comprobar 'sin base' '' "$todos"
comprobar 'base inexistente' 0000000000000000000000000000000000000000 "$todos"
posterior=$(git rev-parse HEAD)
git reset -q --hard "$base"
comprobar 'base posterior a HEAD' "$posterior" "$todos"

# Con un tercer argumento compara hasta ese commit y no hasta HEAD.
caso 'preparacion: backend encima' 'backend e2e imagen' backend/A.java
con_backend=$(git rev-parse HEAD)
git reset -q --hard "$base"
salida=$("$detector" imagen "$base" "$con_backend")
if [ "${salida%%$'\n'*}" = correr=true ]; then
  echo "ok     compara hasta el commit pedido, no hasta HEAD"
else
  echo "FALLA  ignoro el commit pedido: '$salida'"
  fallos=$((fallos + 1))
fi

codigo=0
"$detector" inventado "$base" > /dev/null 2>&1 || codigo=$?
if [ "$codigo" -eq 2 ]; then
  echo "ok     un job desconocido es un error"
else
  echo "FALLA  un job desconocido termino con codigo $codigo, se esperaba 2."
  fallos=$((fallos + 1))
fi

if [ "$fallos" -ne 0 ]; then
  echo "::error::El detector de cambios no decide lo que dice decidir ($fallos casos)."
  exit 1
fi
