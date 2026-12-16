#!/usr/bin/env bash
# Espera a que la ultima revision de una Container App este lista CON LA IMAGEN ESPERADA.
#
#   esperar-revision.sh <grupo> <container-app> <imagen-esperada>
#
# Sale con 0 solo si la plantilla lleva exactamente <imagen-esperada> y la ultima revision
# esta lista. Lista = latestReadyRevisionName == latestRevisionName o, si Azure no devuelve
# ese campo, la propia revision: aprovisionada (Provisioned), activa, con el 100 % del
# trafico y ejecutandose o escalada a cero (Running o ScaledToZero). Sale con 1 si la imagen
# no es la esperada, si la revision fallo o si se agota el tiempo. Nunca da por buena una
# revision que no ha comprobado.
#
# Por que no basta latestReadyRevisionName: la Container App de rg-cellier NO lo devuelve
# (ni con la API 2024-03-01, ni con 2025-01-01, ni con 2026-07-01), tampoco con la revision
# Running y Healthy sirviendo 200. Comprobado el 2026-12-16. Esperarlo era esperar siempre.
#
# Que arranca de verdad lo prueba despues verificar-health.sh: con escala a cero, la revision
# puede quedar lista sin ninguna replica, y una replica que cae al arrancar se ve alli.
#
# Variables opcionales: ESPERA_MAX_S (420), INTERVALO_S (10).
# Si existe GITHUB_OUTPUT, escribe en el `fqdn=` y `revision=`.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "uso: $0 <grupo> <container-app> <imagen-esperada>" >&2
  exit 2
fi
grupo=$1
app=$2
esperada=$3
espera_max=${ESPERA_MAX_S:-420}
intervalo=${INTERVALO_S:-10}

fin=$((SECONDS + espera_max))
while :; do
  estado=$(az containerapp show -g "$grupo" -n "$app" -o json --query \
    "{latest: properties.latestRevisionName, ready: properties.latestReadyRevisionName, image: properties.template.containers[0].image, fqdn: properties.configuration.ingress.fqdn}")
  latest=$(jq -r '.latest // ""' <<<"$estado")
  ready=$(jq -r '.ready // ""' <<<"$estado")
  imagen=$(jq -r '.image // ""' <<<"$estado")
  fqdn=$(jq -r '.fqdn // ""' <<<"$estado")

  if [ "$imagen" != "$esperada" ]; then
    echo "::error::La Container App lleva la imagen '$imagen', no la esperada '$esperada'."
    exit 1
  fi
  if [ -z "$latest" ]; then
    echo "::error::La Container App no tiene ninguna revision."
    exit 1
  fi

  rev=$(az containerapp revision show -g "$grupo" -n "$app" --revision "$latest" -o json --query \
    "{prov: properties.provisioningState, running: properties.runningState, health: properties.healthState, active: properties.active, traffic: properties.trafficWeight}")
  prov=$(jq -r '.prov // ""' <<<"$rev")
  running=$(jq -r '.running // ""' <<<"$rev")
  health=$(jq -r '.health // ""' <<<"$rev")
  activa=$(jq -r '.active // false' <<<"$rev")
  trafico=$(jq -r '.traffic // 0' <<<"$rev")
  echo "revision=$latest lista=${ready:-(sin campo)} aprovisionamiento=$prov ejecucion=$running salud=$health activa=$activa trafico=$trafico"

  if [ "$prov" = "Failed" ] || [ "$running" = "Failed" ]; then
    echo "::error::La revision $latest fallo (aprovisionamiento=$prov, ejecucion=$running). Mira los logs del sistema."
    exit 1
  fi
  lista=0
  if [ "$ready" = "$latest" ]; then
    lista=1
  elif [ "$prov" = "Provisioned" ] && [ "$activa" = "true" ] && [ "$trafico" = "100" ] &&
    { [ "$running" = "Running" ] || [ "$running" = "ScaledToZero" ]; }; then
    lista=1
  fi
  if [ "$lista" -eq 1 ]; then
    echo "La revision $latest esta lista con $esperada."
    if [ -n "${GITHUB_OUTPUT:-}" ]; then
      echo "fqdn=$fqdn" >>"$GITHUB_OUTPUT"
      echo "revision=$latest" >>"$GITHUB_OUTPUT"
    fi
    exit 0
  fi
  if [ "$SECONDS" -ge "$fin" ]; then
    echo "::error::La revision $latest no estuvo lista en ${espera_max}s (lista: '${ready:-ninguna}')."
    exit 1
  fi
  sleep "$intervalo"
done
