package com.cellier;

import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.Operation;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.TreeMap;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * El contrato de la API: de aquí sale {@code docs/openapi.json}, y de ese archivo, el cliente
 * móvil. Ver docs/politica-compatibilidad-api.md.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestcontainerConfig.class)
@DisplayName("Contrato OpenAPI")
class OpenApiContractTest {

    private static final Path ESPECIFICACION = Path.of("..", "docs", "openapi.json");

    /** Verbo y sustantivo en camelCase; {@code logout} es la única palabra suelta que vale. */
    private static final Pattern LEGIBLE = Pattern.compile("logout|[a-z]+([A-Z][a-z]+)+");

    private static final JsonMapper LEGIBLE_JSON = JsonMapper.builder()
            .enable(SerializationFeature.INDENT_OUTPUT)
            .build();

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private RequestMappingHandlerMapping requestMappingHandlerMapping;

    /**
     * Se miran las anotaciones y no el JSON: en el JSON siempre hay un operationId, porque
     * springdoc lo inventa a partir del nombre del método Java cuando falta. Ese es justo el
     * que no sirve, porque renombrar el método renombraría la función del cliente.
     */
    @Test
    @DisplayName("cada operación fija su operationId en la anotación, legible y único")
    void operationIdExplicitos() {
        List<String> ids = new ArrayList<>();
        List<String> infracciones = new ArrayList<>();

        for (HandlerMethod metodo : requestMappingHandlerMapping.getHandlerMethods().values()) {
            Class<?> controlador = metodo.getBeanType();
            if (!controlador.getPackageName().startsWith("com.cellier")
                    || AnnotatedElementUtils.hasAnnotation(controlador, Hidden.class)) {
                continue;
            }
            Operation operacion = metodo.getMethodAnnotation(Operation.class);
            String id = operacion == null ? "" : operacion.operationId();
            if (!LEGIBLE.matcher(id).matches()) {
                infracciones.add(metodo.getShortLogMessage() + " → «" + id + "»");
            }
            ids.add(id);
        }

        assertThat(ids).as("si no se encuentra ninguna operación, esta prueba no prueba nada").isNotEmpty();
        assertThat(infracciones)
                .as("operaciones sin un operationId explícito en @Operation, en camelCase inglés")
                .isEmpty();
        assertThat(ids).doesNotHaveDuplicates();
    }

    /**
     * Exporta la especificación en cada build. El CI comprueba después que el archivo versionado
     * es este: si alguien cambia la API y no lo sube, el paso falla.
     */
    @Test
    @DisplayName("exporta la especificación a docs/openapi.json")
    void exportaLaEspecificacion() throws Exception {
        String cuerpo = mockMvc.perform(get("http://localhost:8080/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        ObjectNode especificacion = (ObjectNode) objectMapper.readTree(cuerpo);
        assertThat(especificacion.path("paths").size()).isPositive();
        ordenar(especificacion);

        Files.writeString(ESPECIFICACION,
                LEGIBLE_JSON.writeValueAsString(especificacion).replace("\r\n", "\n") + "\n");
    }

    /**
     * springdoc recorre los controladores en un orden que no garantiza. Se ordena lo que depende
     * de ese recorrido, para que el diff de una PR enseñe el cambio y no una rebaraja.
     */
    private static void ordenar(ObjectNode especificacion) {
        ObjectNode paths = (ObjectNode) especificacion.get("paths");
        ordenarClaves(paths);
        paths.values().forEach(ruta -> ordenarClaves((ObjectNode) ruta));

        ObjectNode componentes = (ObjectNode) especificacion.get("components");
        ordenarClaves(componentes);
        componentes.values().forEach(grupo -> ordenarClaves((ObjectNode) grupo));

        ArrayNode tags = (ArrayNode) especificacion.get("tags");
        List<JsonNode> ordenados = new ArrayList<>(tags.values());
        ordenados.sort(Comparator.comparing(tag -> tag.get("name").asText()));
        tags.removeAll();
        tags.addAll(ordenados);
    }

    private static void ordenarClaves(ObjectNode nodo) {
        TreeMap<String, JsonNode> ordenado = new TreeMap<>();
        nodo.properties().forEach(campo -> ordenado.put(campo.getKey(), campo.getValue()));
        nodo.removeAll();
        nodo.setAll(ordenado);
    }
}
