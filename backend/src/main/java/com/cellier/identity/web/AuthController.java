package com.cellier.identity.web;

import com.cellier.identity.AuthService;
import com.cellier.identity.dto.AuthResponse;
import com.cellier.identity.dto.GoogleLoginRequest;
import com.cellier.identity.dto.LogoutRequest;
import com.cellier.identity.dto.RefreshRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Autenticación", description = """
        Inicio de sesión con Google y gestión de las credenciales propias de Cellier.

        El cliente obtiene un ID token de Google Identity Services y lo canjea aquí. El ID
        token de Google **no** sirve como credencial de la API: Cellier emite su propio par
        access/refresh y solo acepta esos.
        """)
public class AuthController {

    private static final String EXAMPLE_AUTH_RESPONSE = """
            {
              "accessToken": "eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJjZWxsaWVyIiwic3ViIjoiM2YxYzlhMmUtNWI3ZC00YTEwLTljODgtMmYwZTZiNGQxYTczIn0.firma",
              "refreshToken": "Yk9sM3RQb1JmVGpXd0hxTmJHc0ttWnhEdkFlUnVMY1E",
              "expiresIn": 900,
              "user": {
                "id": "3f1c9a2e-5b7d-4a10-9c88-2f0e6b4d1a73",
                "email": "ana.rivas@gmail.com",
                "displayName": "Ana Rivas",
                "avatarUrl": "https://lh3.googleusercontent.com/a/ACg8ocK",
                "locale": "es-CL",
                "themePreference": "SYSTEM",
                "createdAt": "2026-08-24T20:15:30Z",
                "households": [
                  {
                    "id": "8c2b7e14-9a3d-4f60-b1c5-0d7e2a6f4b98",
                    "name": "Casa Rivas",
                    "role": "ADMIN",
                    "memberCount": 3
                  }
                ]
              }
            }""";

    private static final String EXAMPLE_INVALID_TOKEN = """
            {
              "type": "https://cellier.app/problems/unauthorized",
              "title": "No autenticado",
              "status": 401,
              "detail": "El ID token de Google no es válido.",
              "instance": "/api/v1/auth/google"
            }""";

    private static final String EXAMPLE_INVALID_REFRESH = """
            {
              "type": "https://cellier.app/problems/unauthorized",
              "title": "No autenticado",
              "status": 401,
              "detail": "El refresh token no es válido.",
              "instance": "/api/v1/auth/refresh"
            }""";

    private static final String EXAMPLE_VALIDATION = """
            {
              "type": "https://cellier.app/problems/bad-request",
              "title": "Datos inválidos",
              "status": 400,
              "detail": "Uno o más campos del cuerpo de la petición no son válidos.",
              "instance": "/api/v1/auth/google",
              "errors": { "idToken": "El idToken es obligatorio" }
            }""";

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @Operation(
            operationId = "loginWithGoogle",
            summary = "Iniciar sesión con Google",
            description = """
                    Valida el ID token contra el JWKS de Google (firma, emisor, audiencia,
                    vigencia y correo verificado) y devuelve credenciales de Cellier.

                    El usuario se identifica por el claim `sub` de Google: si ya existe se le
                    actualizan nombre, avatar y correo; si no, se crea la cuenta.

                    La respuesta incluye los hogares del usuario, de modo que el cliente puede
                    decidir a dónde llevarlo —a un hogar o a la pantalla de bienvenida— sin una
                    segunda llamada.

                    Endpoint público: no requiere `Authorization`.
                    """,
            security = {})
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Sesión iniciada.",
                    content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                            schema = @Schema(implementation = AuthResponse.class),
                            examples = @ExampleObject(name = "sesionIniciada", value = EXAMPLE_AUTH_RESPONSE))),
            @ApiResponse(responseCode = "400", description = "Falta el idToken o el cuerpo no es válido.",
                    content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class),
                            examples = @ExampleObject(name = "faltaIdToken", value = EXAMPLE_VALIDATION))),
            @ApiResponse(responseCode = "401", description = "El ID token de Google no es válido.",
                    content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class),
                            examples = @ExampleObject(name = "tokenInvalido", value = EXAMPLE_INVALID_TOKEN)))
    })
    @PostMapping(path = "/google",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public AuthResponse loginWithGoogle(@Valid @RequestBody GoogleLoginRequest request) {
        return authService.loginWithGoogle(request.idToken());
    }

    @Operation(
            operationId = "refreshTokens",
            summary = "Renovar el par de tokens",
            description = """
                    Canjea un refresh token vigente por un par nuevo.

                    Los hogares que devuelve se releen de la base de datos, no se copian de la
                    respuesta del inicio de sesión: es así como una sesión abierta descubre que
                    a su usuario lo expulsaron de un hogar o lo ascendieron a administrador.

                    **Los refresh token rotan**: el que se presenta queda revocado en la misma
                    operación.

                    **Ventana de gracia.** Si el mismo token se vuelve a presentar poco después
                    de canjearlo (60 segundos por defecto), la respuesta trae el **mismo par** que
                    la primera vez, con el `expiresIn` que le quede. Es para el cliente que canjeó
                    el token y se cerró antes de guardar la respuesta: puede reintentar con el
                    viejo sin perder la sesión.

                    Fuera de esa ventana, o si el par nuevo ya se usó, reutilizar un token gastado
                    devuelve 401 y, por precaución, revoca todas las sesiones vivas del usuario,
                    porque indica que el token circula fuera del cliente legítimo.

                    Endpoint público: se autentica con el propio refresh token, no con `Authorization`.
                    """,
            security = {})
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Par de tokens renovado.",
                    content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                            schema = @Schema(implementation = AuthResponse.class),
                            examples = @ExampleObject(name = "renovado", value = EXAMPLE_AUTH_RESPONSE))),
            @ApiResponse(responseCode = "400", description = "Falta el refreshToken.",
                    content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "401", description = "El refresh token no existe, se revocó, caducó o se reutilizó fuera de la ventana de gracia.",
                    content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class),
                            examples = @ExampleObject(name = "refreshInvalido", value = EXAMPLE_INVALID_REFRESH)))
    })
    @PostMapping(path = "/refresh",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public AuthResponse refresh(@Valid @RequestBody RefreshRequest request) {
        return authService.refresh(request.refreshToken());
    }

    @Operation(
            operationId = "logout",
            summary = "Cerrar sesión",
            description = """
                    Revoca el refresh token indicado. El access token que siga vivo caduca por
                    su cuenta en cuestión de minutos.

                    Es idempotente: cerrar sesión con un token ya inválido responde igualmente
                    204, para no revelar si ese token existió alguna vez.

                    Endpoint público: se identifica por el propio refresh token.
                    """,
            security = {})
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Sesión cerrada.", content = @Content),
            @ApiResponse(responseCode = "400", description = "Falta el refreshToken.",
                    content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    })
    @PostMapping(path = "/logout", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> logout(@Valid @RequestBody LogoutRequest request) {
        authService.logout(request.refreshToken());
        return ResponseEntity.noContent().build();
    }
}
