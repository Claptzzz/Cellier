#!/usr/bin/env bash
# Falsifica infra/desplegar.sh con az y ghcr.io de mentira, en un repositorio temporal: que
# imagen elige y, sobre todo, cuando se niega. No toca Azure ni la red.
#
# Tambien prueba con que se compara deploy-azure.yml para decidir si construye.
set -euo pipefail

raiz=$(cd "$(dirname "$0")/../.." && pwd)
temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT
fallos=0
unset GITHUB_OUTPUT GITHUB_STEP_SUMMARY IMAGEN_REPO MAX_COMMITS AZURE_RESOURCE_GROUP AZURE_CONTAINER_APP

# --- Lo simulado ------------------------------------------------------------------------
export IMAGENES="$temporal/imagenes" LLAMADAS="$temporal/az.log" REGISTRO="$temporal/registro"
mkdir "$temporal/bin"
cat > "$temporal/bin/curl" << 'FALSO'
#!/usr/bin/env bash
url=${*: -1}
estado=$(cat "$REGISTRO")
case $url in
  https://ghcr.io/token*)
    if [ "$estado" = privado ]; then echo '{"errors":[{"code":"DENIED"}]}'; else echo '{"token":"x"}'; fi ;;
  https://ghcr.io/v2/claptzzz/cellier/manifests/*)
    if [ "$estado" = caido ]; then printf 503
    elif [ "$estado" = privado ]; then printf 401
    elif grep -qx "${url##*/}" "$IMAGENES"; then printf 200
    else printf 404; fi ;;
  *) echo "curl falso: URL inesperada $url" >&2; exit 99 ;;
esac
FALSO
cat > "$temporal/bin/az" << 'FALSO'
#!/usr/bin/env bash
echo "$*" >> "$LLAMADAS"
case "$*" in
  "account show"*) echo '{"nombre":"prueba","id":"0"}' ;;
  *ingress.fqdn*) echo app.example.invalid ;;
  "containerapp show"*) echo ghcr.io/claptzzz/cellier:anterior ;;
esac
FALSO
chmod +x "$temporal/bin/"*
export PATH="$temporal/bin:$PATH"

# --- El repositorio, con su remoto ------------------------------------------------------
git init -q --bare -b main "$temporal/origin.git"
repo="$temporal/repo"
git init -q -b main "$repo"
cd "$repo"
git config user.name prueba
git config user.email prueba@example.invalid
git config commit.gpgsign false
git config core.hooksPath /dev/null
git remote add origin "$temporal/origin.git"
mkdir -p infra .github/scripts
cp "$raiz/infra/desplegar.sh" infra/
cp "$raiz/.github/scripts/"{ultima-imagen,detectar-cambios}.sh .github/scripts/
# Los dos verificadores posteriores al despliegue no son lo que se prueba aqui.
printf '#!/usr/bin/env bash\n' | tee .github/scripts/esperar-revision.sh > .github/scripts/verificar-health.sh
chmod +x .github/scripts/*.sh infra/desplegar.sh

# confirmar <ruta>: un commit que toca esa ruta. Deja su SHA en $ultimo.
confirmar() {
  mkdir -p "$(dirname "$1")"
  echo cambio >> "$1"
  git add -A && git commit -qm "$1"
  ultimo=$(git rev-parse HEAD)
}
publicar() { echo "$1" >> "$IMAGENES"; }

# caso <descripcion> <imagen que se despliega, o "ninguna"> <texto que tiene que decir> [args]
caso() {
  local descripcion=$1 esperada=$2 texto=$3 salida codigo=0 desplegada bien=si
  shift 3
  : > "$LLAMADAS"
  salida=$(./infra/desplegar.sh "$@" 2>&1) || codigo=$?
  desplegada=$(sed -n 's/^containerapp update .*--image ghcr.io\/claptzzz\/cellier:\([^ ]*\).*/\1/p' "$LLAMADAS")
  if [ "$esperada" = ninguna ]; then
    # Negarse es no llegar a Azure siquiera, no solo terminar en error.
    { [ "$codigo" -ne 0 ] && [ ! -s "$LLAMADAS" ]; } || bien=no
  else
    { [ "$codigo" -eq 0 ] && [ "$desplegada" = "$esperada" ]; } || bien=no
  fi
  [[ "$salida" == *"$texto"* ]] || bien=no
  if [ "$bien" = si ]; then
    echo "ok     $descripcion"
  else
    echo "FALLA  $descripcion: codigo $codigo, desplegada '${desplegada:-ninguna}', se esperaba '$esperada' y el texto '$texto'"
    printf '%s\n' "$salida" | sed 's/^/         /'
    fallos=$((fallos + 1))
  fi
}

# decide <descripcion> <true|false>: lo que hace el job "decidir" con el commit actual.
decide() {
  local base salida
  base=$(.github/scripts/ultima-imagen.sh 'HEAD^' 2> /dev/null) || base=
  salida=$(.github/scripts/detectar-cambios.sh imagen "$base")
  if [ "${salida%%$'\n'*}" = "correr=$2" ]; then
    echo "ok     $1"
  else
    echo "FALLA  $1: '$salida', se esperaba correr=$2"
    fallos=$((fallos + 1))
  fi
}

echo bien > "$REGISTRO"
: > "$IMAGENES"

confirmar backend/A.java
vieja=$ultimo
git push -q origin main
caso 'sin ninguna imagen publicada, se niega' ninguna 'no hay ninguna imagen publicada'
publicar "$vieja"
caso 'la punta de main tiene imagen' "$vieja" "Imagen: ghcr.io/claptzzz/cellier:$vieja"

confirmar frontend/a.ts
nueva=$ultimo
publicar "$nueva"
confirmar mobile/a.ts
movil=$ultimo
confirmar docs/arquitectura.md
git push -q origin main
caso 'commits sin efecto en la imagen: despliega la equivalente' "$nueva" 'que es equivalente'
caso 'lo mismo con el SHA de HEAD' "$nueva" 'que es equivalente' "$(git rev-parse HEAD)"
caso 'lo mismo con un SHA abreviado' "$nueva" 'que es equivalente' "${movil:0:10}"
caso 'volver atras a un commit con imagen' "$vieja" "Imagen: ghcr.io/claptzzz/cellier:$vieja" "$vieja"
decide 'CI no construye si no cambio nada de la imagen' false

confirmar backend/A.java
pendiente=$ultimo
git push -q origin main
caso 'cambios de backend sin imagen: se niega' ninguna 'cambio backend/A.java'
caso 'y ofrece el comando para la anterior' ninguna "./infra/desplegar.sh $nueva" "$pendiente"
confirmar mobile/a.ts
git push -q origin main
caso 'pendientes tapados por un commit de mobile: se niega' ninguna 'cambio backend/A.java'
decide 'CI construye lo que quedo pendiente, aunque el ultimo merge sea de mobile' true

echo caido > "$REGISTRO"
caso 'ghcr.io no responde bien: se niega' ninguna 'respondio 503'
decide 'y CI construye, por si acaso' true
echo privado > "$REGISTRO"
caso 'paquete privado: se niega' ninguna 'no da acceso anonimo'
echo bien > "$REGISTRO"

# main avanza en el remoto y la copia local no se ha enterado.
publicar "$(git rev-parse HEAD)"
git clone -q "$temporal/origin.git" "$temporal/otro" 2> /dev/null
git -C "$temporal/otro" -c user.name=p -c user.email=p@example.invalid -c commit.gpgsign=false \
  commit -q --allow-empty -m remoto
git -C "$temporal/otro" push -q origin main
remoto=$(git -C "$temporal/otro" rev-parse HEAD)
publicar "$remoto"
caso 'sin argumento manda la punta del remoto, no la copia local' "$remoto" "Commit: $remoto"

caso 'un nombre de rama no es un SHA' ninguna 'no es un SHA' main
caso 'un commit que no esta en el repo' ninguna 'no esta en el repo local' "$(printf '0%.0s' {1..40})"

if [ "$fallos" -ne 0 ]; then
  echo "::error::infra/desplegar.sh no elige la imagen que dice elegir ($fallos casos)."
  exit 1
fi
