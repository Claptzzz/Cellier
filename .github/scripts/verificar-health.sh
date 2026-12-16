#!/usr/bin/env bash
# Comprueba que <url-base>/actuator/health responde 200 con "status":"UP".
#
#   verificar-health.sh <url-base>
#
# Reintenta porque, con escala a cero, la primera peticion espera al arranque en frio.
# Sale con 1 si ningun intento da 200 + UP: un 200 sin UP, un 503 (DOWN), un timeout o
# una conexion rechazada son fallos, nunca un "probablemente bien".
#
# Variables opcionales: INTENTOS (6), ESPERA_S (15) entre intentos, TIMEOUT_S (150) por
# peticion, holgado a proposito para que quepa un arranque en frio entero.
set -uo pipefail

if [ $# -ne 1 ]; then
  echo "uso: $0 <url-base>" >&2
  exit 2
fi
url="${1%/}/actuator/health"
intentos=${INTENTOS:-6}
espera=${ESPERA_S:-15}
timeout=${TIMEOUT_S:-150}
cuerpo=$(mktemp)
trap 'rm -f "$cuerpo"' EXIT

for i in $(seq 1 "$intentos"); do
  salida=$(curl -sS -o "$cuerpo" -w '%{http_code} %{time_total}' --max-time "$timeout" "$url" 2>&1)
  codigo=${salida%% *}
  echo "intento $i/$intentos: $url -> $salida | $(head -c 300 "$cuerpo")"
  if [ "$codigo" = "200" ] && grep -q '"status":"UP"' "$cuerpo"; then
    echo "OK: $url responde 200 con status UP."
    exit 0
  fi
  [ "$i" -lt "$intentos" ] && sleep "$espera"
done
echo "::error::$url no respondio 200 con status UP en $intentos intentos."
exit 1
