#!/usr/bin/env bash
# Falsifica comparar-contrato.sh: rompe una especificacion de cada forma que prohibe la regla
# 19 y exige que el comparador lo detecte, y al reves con los cambios aditivos. Corre en CI
# antes de la comparacion de verdad, porque un comparador que solo sabe decir que si (por
# ejemplo, tras subir la version de oasdiff) no se distingue de uno roto.
#
# La especificacion es de mentira y vive aqui a proposito. Con docs/openapi.json, una PR que
# rompe la API romperia primero esta prueba, y su mensaje taparia el que importa.
set -euo pipefail

aqui=$(cd "$(dirname "$0")" && pwd)
temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT
fallos=0

# Como la que genera springdoc: OpenAPI 3.1, con un campo de respuesta que viene siempre.
cat > "$temporal/base.json" <<'JSON'
{
  "openapi": "3.1.0",
  "info": { "title": "Prueba", "version": "v1" },
  "paths": {
    "/items": {
      "get": {
        "operationId": "listItems",
        "parameters": [
          { "name": "size", "in": "query", "schema": { "type": "integer", "default": 20 } }
        ],
        "responses": {
          "200": {
            "description": "ok",
            "content": { "application/json": { "schema": { "$ref": "#/components/schemas/Item" } } }
          }
        }
      },
      "post": {
        "operationId": "createItem",
        "requestBody": {
          "required": true,
          "content": { "application/json": { "schema": { "$ref": "#/components/schemas/CreateItem" } } }
        },
        "responses": { "204": { "description": "ok" } }
      }
    }
  },
  "components": {
    "schemas": {
      "Item": {
        "type": "object",
        "required": ["id"],
        "properties": {
          "id": { "type": "string" },
          "quantity": { "type": "number" },
          "status": { "type": "string", "enum": ["READY", "MISSING"] }
        }
      },
      "CreateItem": {
        "type": "object",
        "required": ["name"],
        "properties": { "name": { "type": "string" }, "note": { "type": "string" } }
      }
    }
  }
}
JSON

# caso <codigo esperado> <regla que tiene que aparecer, o -> <descripcion> <filtro de jq>
caso() {
  local esperado=$1 regla=$2 descripcion=$3 filtro=$4 codigo=0
  jq "$filtro" "$temporal/base.json" > "$temporal/nueva.json"
  # Un filtro que no cambia nada no prueba nada.
  if cmp -s <(jq . "$temporal/base.json") "$temporal/nueva.json"; then
    echo "ERROR  $descripcion: el caso no modifica la especificacion."
    fallos=$((fallos + 1))
    return
  fi
  "$aqui/comparar-contrato.sh" "$temporal/base.json" "$temporal/nueva.json" \
    > "$temporal/salida.txt" 2>&1 || codigo=$?
  if [ "$codigo" -ne "$esperado" ] || { [ "$regla" != - ] && ! grep -qF "[$regla]" "$temporal/salida.txt"; }; then
    echo "FALLA  $descripcion: codigo $codigo, se esperaba $esperado ($regla)."
    sed 's/^/         /' "$temporal/salida.txt"
    fallos=$((fallos + 1))
  else
    echo "ok     $descripcion"
  fi
}

item='.components.schemas.Item'
crear='.components.schemas.CreateItem'

echo "Incompatibles: el comparador tiene que fallar"
caso 1 response-optional-property-removed 'eliminar un campo de respuesta' \
  "del($item.properties.quantity)"
caso 1 response-optional-property-removed 'renombrar un campo de respuesta' \
  "$item.properties |= (.amount = .quantity | del(.quantity))"
caso 1 response-property-became-optional 'dejar de garantizar un campo de respuesta' \
  "del($item.required)"
caso 1 response-property-type-changed 'cambiar el tipo de un campo de respuesta' \
  "$item.properties.quantity.type = \"string\""
caso 1 response-property-enum-value-added 'anadir un valor a un enum de respuesta' \
  "$item.properties.status.enum += [\"EXPIRED\"]"
caso 1 request-property-became-required 'volver obligatorio un campo de peticion' \
  "$crear.required += [\"note\"]"
caso 1 new-required-request-property 'anadir un campo de peticion obligatorio' \
  "$crear |= (.properties.unit = {type: \"string\"} | .required += [\"unit\"])"
caso 1 request-property-removed 'eliminar un campo de peticion' \
  "del($crear.properties.note)"
caso 1 request-parameter-default-value-changed 'cambiar el valor por defecto de un parametro' \
  '.paths["/items"].get.parameters[0].schema.default = 50'
caso 1 api-removed-without-deprecation 'eliminar una operacion' \
  'del(.paths["/items"].post)'
caso 1 api-operation-id-removed 'cambiar un operationId' \
  '.paths["/items"].get.operationId = "getItems"'

echo "Compatibles: el comparador tiene que pasar"
caso 0 - 'anadir un campo de respuesta' \
  "$item.properties.brand = {type: \"string\"}"
caso 0 - 'garantizar un campo de respuesta que era opcional' \
  "$item.required += [\"quantity\"]"
caso 0 - 'anadir un campo de peticion opcional' \
  "$crear.properties.unit = {type: \"string\"}"
caso 0 - 'anadir una operacion' \
  '.paths["/items"].delete = {operationId: "deleteItems", responses: {"204": {description: "ok"}}}'
caso 0 - 'cambiar una descripcion' \
  '.paths["/items"].get.description = "otra"'

echo "Excepciones: solo el cambio autorizado, y solo contra su base"
export EXCEPCIONES=$temporal/excepciones
mkdir "$EXCEPCIONES"
hash_base=$(sha256sum "$temporal/base.json" | cut -d' ' -f1)
anulable="$item.properties.quantity.type = [\"number\", \"null\"]"
caso 1 response-property-became-nullable 'sin excepcion, admitir null es incompatible' "$anulable"
{
  echo '# comentario'
  echo 'GET /items the response property `quantity` became nullable for the status `200`'
} > "$EXCEPCIONES/$hash_base.txt"
caso 0 response-property-became-nullable 'el cambio autorizado pasa, y sigue saliendo en el log' "$anulable"
caso 1 response-optional-property-removed 'otro cambio en la misma PR sigue fallando' \
  "$anulable | del($item.properties.status)"
mv "$EXCEPCIONES/$hash_base.txt" "$EXCEPCIONES/$(printf otra | sha256sum | cut -d' ' -f1).txt"
caso 1 response-property-became-nullable 'contra otra base la excepcion no se aplica' "$anulable"
unset EXCEPCIONES

echo "Sin poder comparar: no puede pasar por bueno"
codigo=0
"$aqui/comparar-contrato.sh" referencia-que-no-existe "$temporal/base.json" \
  > "$temporal/salida.txt" 2>&1 || codigo=$?
if [ "$codigo" -eq 2 ]; then
  echo "ok     una base inexistente es un error"
else
  echo "FALLA  una base inexistente termino con codigo $codigo, se esperaba 2."
  fallos=$((fallos + 1))
fi

if [ "$fallos" -ne 0 ]; then
  echo "::error::El comparador de contrato no detecta lo que dice detectar ($fallos casos)."
  exit 1
fi
