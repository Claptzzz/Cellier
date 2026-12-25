# Reglas de sesión

Las reglas de la rotación del refresh token, en el mismo formato que
[reglas-hogares.md](reglas-hogares.md). El porqué de los tokens propios está en el
[ADR 013](adr/013-jwt-propio-sobre-google.md).

---

## El escenario

Un refresh token es de un solo uso: canjearlo lo revoca y entrega otro. Presentar uno ya
canjeado es la señal de que hay una copia circulando, y se responde cerrando todas las sesiones
del usuario.

En el móvil esa señal da falsos positivos:

1. La app envía el refresh token `R0`. El servidor lo canjea y responde con el par nuevo, `R1`.
2. Android mata la app **antes** de que guarde `R1` en el almacenamiento seguro.
3. La persona vuelve a abrirla. Lo único guardado es `R0`, y la app lo envía.
4. El servidor ve un token ya canjeado y cierra todas las sesiones, también las de sus otros
   dispositivos. Nadie hizo nada malo.

El servidor no puede distinguir ese paso 4 de un robo mirando el token: es el mismo token. Lo
que los separa es **el tiempo** y **si `R1` llegó a usarse**. De ahí salen las dos condiciones
de S1.

## S1 · Ventana de gracia

Un refresh token ya canjeado devuelve **el mismo par** que se emitió al canjearlo, sin emitir
otro ni revocar nada, si se cumplen las dos cosas:

- se canjeó hace menos de `cellier.auth.refresh-token.reuse-grace` (60 segundos; variable
  `REFRESH_TOKEN_REUSE_GRACE`, `0` la desactiva);
- su sucesor sigue vivo: ni canjeado ni revocado.

| Situación | Respuesta |
| --- | --- |
| `R0` a los 55 s, `R1` sin usar | 200 con el mismo par |
| `R0` a los 61 s | 401 y todas las sesiones cerradas (S2) |
| `R0` a los 5 s, pero `R1` ya se canjeó | 401 y todas las sesiones cerradas (S2). Si alguien usó `R1`, la respuesta llegó: esto ya no es el escenario de arriba |
| `R0` a los 5 s, pero hubo logout | 401 y todas las sesiones cerradas (S2). La ventana no resucita una sesión cerrada |

La ventana cuenta desde el canje y **no se renueva** al repetir la petición. `expiresIn` es lo
que le queda al access token original, no 900 otra vez.

**Lo que cuesta.** Quien robe `R0` y lo presente dentro de la ventana, antes de que se use
`R1`, obtiene la sesión sin disparar la alarma en ese momento. Salta después, cuando uno de los
dos canjee `R1` y el otro lo presente fuera de su ventana. Es el precio de no echar a quien no
hizo nada, y la razón de que la ventana sea de segundos.

Test: `RefreshTokenGraceIntegrationTest`.

## S2 · El reuso revoca, y la revocación queda guardada

Fuera de la ventana, presentar un token revocado cierra todas las sesiones vivas del usuario y
responde 401.

Las dos cosas ocurren en la misma transacción, y la segunda es una excepción. Con la regla por
defecto de Spring, la excepción **deshace** la revocación: hasta diciembre de 2026 el log decía
«1 sesiones revocadas», el cliente recibía su 401 y en la base no se había revocado nada. Por
eso `AuthService.refresh` y `TokenService.rotate` llevan
`noRollbackFor = UnauthorizedException.class`.

Test: `RefreshTokenGraceIntegrationTest.fueraDeLaVentanaRevocaTodo` mira la fila en la base, no
solo el 401. El test unitario no podía verlo: su repositorio en memoria no tiene transacciones.

## S3 · Dos presentaciones simultáneas reciben el mismo par

El canje bloquea la fila del token (`findByTokenHashForUpdate`). La segunda petición espera, ve
el canje de la primera y entra por S1. Sin el bloqueo, las dos leen el token vivo y emiten un
par cada una.

Test: `dosPresentacionesConcurrentes` retiene la fila hasta ver a las dos peticiones paradas en
ella, así que coinciden siempre y no cuando hay suerte.

## S4 · Cerrar sesión con el token viejo cierra la nueva

Si el logout llega con un token canjeado dentro de la ventana, se revoca también su sucesor.
Quien cierra sesión con `R0` es el cliente que nunca guardó `R1`: si `R1` siguiera vivo, la
sesión que la persona cerró se podría recuperar.

Test: `logoutConElViejoCierraLaSesion`.

## Cómo se guarda «el mismo par»

De un refresh token la base solo tiene el SHA-256, así que para devolver el par hay que
conservarlo. En claro, la tabla pasaría a contener credenciales utilizables. Se guarda cifrado
(`replay_pair`, AES-GCM) con una clave derivada de `R0` **en claro**, que solo tiene el cliente:

- quien presenta `R0` trae la clave consigo;
- quien se lleva una copia de la tabla no puede abrir nada: el hash de `R0` no es la clave ni
  sirve para obtenerla.

El par cifrado no se borra al acabar la ventana. Para aprovecharlo haría falta la tabla **y**
además `R0`.

La migración V7 añade `rotated_at`, `replaced_by_id` y `replay_pair`. La clave foránea va al par
`(id, user_id)`, así que un token no puede quedar reemplazado por el de otro usuario ni con SQL
directo.

## Qué tiene que hacer el cliente

En el móvil lo hace `mobile/src/session/session.ts`.

- Guardar el par nuevo **antes** de usarlo.
- Si no sabe si un refresh llegó a buen puerto (corte de red, la app murió), repetirlo con el
  token que tiene guardado, sin esperar.
- Un 401 en `/auth/refresh` es definitivo: borrar los tokens y pedir inicio de sesión.
