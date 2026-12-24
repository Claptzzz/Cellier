package com.cellier.identity;

import com.cellier.PostgresTestcontainerConfig;
import com.cellier.identity.domain.User;
import com.cellier.shared.support.DatabaseCleaner;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * El escenario de docs/reglas-sesion.md contra un PostgreSQL real. Tiene que ser real: el
 * repositorio en memoria de {@link TokenServiceTest} no tiene transacciones, y por eso durante
 * meses nadie vio que la revocación por reuso se deshacía con el 401.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestcontainerConfig.class)
@DisplayName("Ventana de gracia del refresh token")
class RefreshTokenGraceIntegrationTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TokenService tokenService;
    @Autowired
    private AuthService authService;
    @Autowired
    private UserRepository users;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private TransactionTemplate transaction;
    @Autowired
    private EntityManagerFactory entityManagerFactory;

    private User ana;

    @BeforeEach
    void setUp() {
        DatabaseCleaner.cleanAll(entityManagerFactory);
        ana = users.saveAndFlush(User.fromGoogle("sub-ana", "ana@example.test", "Ana", null));
    }

    @Test
    @DisplayName("Android mata la app antes de guardar el par: al volver recibe el mismo y sigue dentro")
    void dentroDeLaVentanaDevuelveElMismoPar() throws Exception {
        String viejo = tokenService.issueFor(ana).refreshToken();
        String otroDispositivo = tokenService.issueFor(ana).refreshToken();

        // El servidor rota y responde, pero la app muere sin guardar esta respuesta.
        JsonNode perdido = canjearBien(viejo);
        rotadoHace(viejo, Duration.ofSeconds(55));

        JsonNode recuperado = canjearBien(viejo);

        assertThat(recuperado.get("refreshToken").asText()).isEqualTo(perdido.get("refreshToken").asText());
        assertThat(recuperado.get("accessToken").asText()).isEqualTo(perdido.get("accessToken").asText());
        // El access token tiene 55 segundos: decir que le quedan 900 sería mentir al cliente.
        assertThat(recuperado.get("expiresIn").asLong()).isBetween(830L, 845L);

        // Ni se emitió otro token ni se revocó nada.
        assertThat(jdbc.queryForObject("select count(*) from refresh_tokens", Integer.class)).isEqualTo(3);
        assertThat(revocado(recuperado.get("refreshToken").asText())).isFalse();
        assertThat(revocado(otroDispositivo)).isFalse();

        // Y la sesión continúa con normalidad.
        canjear(recuperado.get("refreshToken").asText()).andExpect(status().isOk());
    }

    @Test
    @DisplayName("el mismo escenario fuera de la ventana es reuso: 401 y todas las sesiones revocadas")
    void fueraDeLaVentanaRevocaTodo() throws Exception {
        String viejo = tokenService.issueFor(ana).refreshToken();
        String otroDispositivo = tokenService.issueFor(ana).refreshToken();
        String nuevo = canjearBien(viejo).get("refreshToken").asText();
        rotadoHace(viejo, Duration.ofSeconds(61));

        canjear(viejo)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("El refresh token no es válido."));

        // Se mira la base y no solo el 401: la revocación tiene que sobrevivir a la excepción.
        assertThat(revocado(nuevo)).isTrue();
        assertThat(revocado(otroDispositivo)).isTrue();
        canjear(nuevo).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("dos presentaciones concurrentes del mismo token reciben el mismo par")
    void dosPresentacionesConcurrentes() throws Exception {
        String viejo = tokenService.issueFor(ana).refreshToken();

        try (ExecutorService hilos = Executors.newFixedThreadPool(2)) {
            // El test retiene la fila y no la suelta hasta ver a los dos canjes parados en ella:
            // así coinciden siempre, no cuando el planificador quiere.
            List<Future<String>> canjes = transaction.execute(tx -> {
                jdbc.queryForList("select id from refresh_tokens where token_hash = ? for update",
                        TokenService.hash(viejo));
                List<Future<String>> lanzados = List.of(
                        hilos.submit(() -> authService.refresh(viejo).refreshToken()),
                        hilos.submit(() -> authService.refresh(viejo).refreshToken()));
                esperarBloqueados(2);
                return lanzados;
            });

            String primero = canjes.get(0).get(10, TimeUnit.SECONDS);
            String segundo = canjes.get(1).get(10, TimeUnit.SECONDS);

            assertThat(primero).isEqualTo(segundo);
            assertThat(revocado(primero)).isFalse();
        }
        // El viejo y un único sucesor.
        assertThat(jdbc.queryForObject("select count(*) from refresh_tokens", Integer.class)).isEqualTo(2);
    }

    @Test
    @DisplayName("si el par nuevo ya se usó, presentar el viejo es reuso aunque esté en la ventana")
    void sucesorYaUsadoEsReuso() throws Exception {
        String viejo = tokenService.issueFor(ana).refreshToken();
        String segundo = canjearBien(viejo).get("refreshToken").asText();
        String tercero = canjearBien(segundo).get("refreshToken").asText();

        canjear(viejo).andExpect(status().isUnauthorized());

        assertThat(revocado(tercero)).isTrue();
    }

    @Test
    @DisplayName("cerrar sesión con el token viejo cierra la nueva: la ventana no la resucita")
    void logoutConElViejoCierraLaSesion() throws Exception {
        String viejo = tokenService.issueFor(ana).refreshToken();
        String nuevo = canjearBien(viejo).get("refreshToken").asText();

        mockMvc.perform(post("/api/v1/auth/logout")
                        .contentType(MediaType.APPLICATION_JSON).content(cuerpo(viejo)))
                .andExpect(status().isNoContent());

        assertThat(revocado(nuevo)).isTrue();
        canjear(viejo).andExpect(status().isUnauthorized());
        canjear(nuevo).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("la base rechaza que un token quede reemplazado por el de otro usuario")
    void unTokenNoSeReemplazaPorElDeOtroUsuario() {
        User beto = users.saveAndFlush(User.fromGoogle("sub-beto", "beto@example.test", "Beto", null));
        String deAna = TokenService.hash(tokenService.issueFor(ana).refreshToken());
        String deBeto = TokenService.hash(tokenService.issueFor(beto).refreshToken());

        assertThatThrownBy(() -> jdbc.update("""
                update refresh_tokens
                   set revoked_at = now(), rotated_at = now(), replay_pair = '\\x00',
                       replaced_by_id = (select id from refresh_tokens where token_hash = ?)
                 where token_hash = ?""", deBeto, deAna))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_refresh_tokens_replaced_by");
    }

    private ResultActions canjear(String refreshToken) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON).content(cuerpo(refreshToken)));
    }

    private JsonNode canjearBien(String refreshToken) throws Exception {
        return objectMapper.readTree(canjear(refreshToken)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private String cuerpo(String refreshToken) {
        return objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken));
    }

    /** Envejece la rotación en la base, en vez de dormir el test un minuto. */
    private void rotadoHace(String refreshToken, Duration edad) {
        Instant momento = Instant.now().minus(edad);
        int filas = jdbc.update("update refresh_tokens set rotated_at = ?, revoked_at = ? where token_hash = ?",
                java.sql.Timestamp.from(momento), java.sql.Timestamp.from(momento),
                TokenService.hash(refreshToken));
        assertThat(filas).isEqualTo(1);
    }

    private boolean revocado(String refreshToken) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select revoked_at is not null from refresh_tokens where token_hash = ?",
                Boolean.class, TokenService.hash(refreshToken)));
    }

    private void esperarBloqueados(int cuantos) {
        long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < limite) {
            Integer parados = jdbc.queryForObject("""
                    select count(*) from pg_stat_activity
                     where datname = current_database() and wait_event_type = 'Lock'""", Integer.class);
            if (parados != null && parados >= cuantos) {
                return;
            }
            Thread.onSpinWait();
        }
        throw new AssertionError("Los " + cuantos + " canjes no llegaron a coincidir en la fila.");
    }
}
