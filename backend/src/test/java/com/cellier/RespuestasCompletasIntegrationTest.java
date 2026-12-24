package com.cellier;

import com.cellier.identity.GoogleIdentity;
import com.cellier.identity.GoogleTokenVerifier;
import com.cellier.shared.support.DatabaseCleaner;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Los campos que rellena Hibernate al volcar a la base: ids y fechas.
 *
 * <p>Si el servicio monta la respuesta antes del volcado, salen nulos, y como la API omite los
 * nulos el campo desaparece sin ningún error. La especificación los marca como {@code required},
 * así que el cliente generado se fiaría de ellos. Se comparan con lo que devuelve la lectura
 * posterior: que haya un valor no basta, tiene que ser el que se guardó.
 *
 * <p>Sin {@code @Transactional}: con una transacción alrededor del test no hay volcado al
 * terminar el caso de uso y no se vería lo mismo que en producción.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestcontainerConfig.class)
@DisplayName("Las respuestas de escritura traen los ids y fechas que genera la base")
class RespuestasCompletasIntegrationTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private EntityManagerFactory entityManagerFactory;
    @MockitoBean
    private GoogleTokenVerifier googleTokenVerifier;

    private String ana;
    private String hogar;
    private String codigo;
    private String huevos;
    private String pan;

    @BeforeEach
    void setUp() throws Exception {
        DatabaseCleaner.cleanAll(entityManagerFactory);
        ana = login("ana");
        JsonNode casa = enviar(post("/api/v1/households"), ana, Map.of("name", "Casa Rivas"), 201);
        hogar = "/api/v1/households/" + casa.get("id").asText();
        codigo = casa.get("joinCode").asText();
        huevos = crearProducto("Huevos");
        pan = crearProducto("Pan");
    }

    @Test
    @DisplayName("crear una receta: createdAt y updatedAt")
    void crearReceta() throws Exception {
        JsonNode creada = enviar(post(hogar + "/recipes"), ana, Map.of("name", "Tortilla"), 201);

        mismasFechas(creada, leer(hogar + "/recipes/" + id(creada)), "createdAt", "updatedAt");
    }

    @Test
    @DisplayName("editar una receta: el id de un ingrediente nuevo, y el updatedAt de esta edición")
    void editarReceta() throws Exception {
        JsonNode creada = enviar(post(hogar + "/recipes"), ana,
                Map.of("name", "Tortilla", "ingredients", List.of(ingrediente(huevos))), 201);

        JsonNode editada = enviar(put(hogar + "/recipes/" + id(creada)), ana,
                Map.of("name", "Tortilla con pan", "ingredients", List.of(ingrediente(huevos), ingrediente(pan))), 200);

        JsonNode leida = leer(hogar + "/recipes/" + id(creada));
        mismosIds(editada.get("ingredients"), leida.get("ingredients"));
        mismasFechas(editada, leida, "updatedAt");
    }

    @Test
    @DisplayName("crear una plantilla: createdAt y updatedAt")
    void crearPlantilla() throws Exception {
        JsonNode creada = enviar(post(hogar + "/templates"), ana, Map.of("name", "Semanal"), 201);

        mismasFechas(creada, leer(hogar + "/templates/" + id(creada)), "createdAt", "updatedAt");
    }

    @Test
    @DisplayName("reemplazar los productos de una plantilla: el id de una línea nueva")
    void reemplazarProductosDePlantilla() throws Exception {
        JsonNode creada = enviar(post(hogar + "/templates"), ana,
                Map.of("name", "Semanal", "items", List.of(linea(huevos))), 201);

        JsonNode editada = enviar(put(hogar + "/templates/" + id(creada) + "/items"), ana,
                Map.of("items", List.of(linea(huevos), linea(pan))), 200);

        mismosIds(editada.get("items"), leer(hogar + "/templates/" + id(creada)).get("items"));
    }

    @Test
    @DisplayName("renombrar una plantilla: el updatedAt es el de este cambio, no el anterior")
    void renombrarPlantilla() throws Exception {
        JsonNode creada = enviar(post(hogar + "/templates"), ana, Map.of("name", "Semanal"), 201);

        JsonNode renombrada = enviar(patch(hogar + "/templates/" + id(creada)), ana,
                Map.of("name", "Mensual"), 200);

        mismasFechas(renombrada, leer(hogar + "/templates/" + id(creada)), "updatedAt");
    }

    @Test
    @DisplayName("pedir entrar a un hogar: requestedAt")
    void solicitarIngreso() throws Exception {
        String bruno = login("bruno");

        JsonNode creada = enviar(post("/api/v1/join-requests"), bruno, Map.of("joinCode", codigo), 201);

        mismasFechas(creada, pedir(get("/api/v1/join-requests/mine"), bruno, 200).get(0), "requestedAt");
    }

    // ---------------------------------------------------------------------------------

    private static void mismasFechas(JsonNode respuesta, JsonNode guardada, String... campos) {
        for (String campo : campos) {
            assertThat(respuesta.hasNonNull(campo)).as("%s viene en la respuesta: %s", campo, respuesta).isTrue();
            // PostgreSQL guarda microsegundos y Java da nanosegundos.
            assertThat(Instant.parse(respuesta.get(campo).asText())).as(campo)
                    .isCloseTo(Instant.parse(guardada.get(campo).asText()), within(Duration.ofNanos(1_000)));
        }
    }

    private static void mismosIds(JsonNode respuesta, JsonNode guardadas) {
        assertThat(respuesta.size()).isEqualTo(2);
        assertThat(respuesta.values()).as("toda línea trae su id: %s", respuesta)
                .allMatch(linea -> linea.hasNonNull("id"));
        assertThat(respuesta.values()).extracting(linea -> linea.get("id").asText())
                .containsExactlyInAnyOrderElementsOf(
                        guardadas.values().stream().map(linea -> linea.get("id").asText()).toList());
    }

    private static String id(JsonNode recurso) {
        return recurso.get("id").asText();
    }

    private static Map<String, Object> ingrediente(String productId) {
        return Map.of("productId", productId, "quantity", 1, "optional", false);
    }

    private static Map<String, Object> linea(String productId) {
        return Map.of("productId", productId, "desiredQuantity", 2);
    }

    private String crearProducto(String nombre) throws Exception {
        return id(enviar(post(hogar + "/products"), ana, Map.of("name", nombre, "unit", "UNIT"), 201));
    }

    private String login(String nombre) throws Exception {
        when(googleTokenVerifier.verify("token-" + nombre))
                .thenReturn(new GoogleIdentity("sub-" + nombre, nombre + "@gmail.com", nombre, null));
        return pedir(post("/api/v1/auth/google").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("idToken", "token-" + nombre))), null, 200)
                .get("accessToken").asText();
    }

    private JsonNode leer(String ruta) throws Exception {
        return pedir(get(ruta), ana, 200);
    }

    private JsonNode enviar(MockHttpServletRequestBuilder peticion, String token, Object cuerpo, int esperado)
            throws Exception {
        return pedir(peticion.contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(cuerpo)), token, esperado);
    }

    private JsonNode pedir(MockHttpServletRequestBuilder peticion, String token, int esperado) throws Exception {
        if (token != null) {
            peticion.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        }
        return objectMapper.readTree(mockMvc.perform(peticion).andExpect(status().is(esperado))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }
}
