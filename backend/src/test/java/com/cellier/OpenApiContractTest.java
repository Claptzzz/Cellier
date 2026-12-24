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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicInteger;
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
     * Un esquema sin forma no rompe nada a la vista: el CI compara dos huecos iguales y da verde
     * aunque el campo cambie, y al móvil le llega un {@code unknown}. Pasa al poner en la
     * respuesta un tipo genérico ({@code implementation = PageResponse.class}), que pierde el
     * parámetro; se arregla con {@code useReturnTypeSchema = true}.
     */
    @Test
    @DisplayName("toda respuesta describe la forma de lo que devuelve")
    void respuestasConForma() throws Exception {
        JsonNode especificacion = especificacion();
        List<String> huecos = new ArrayList<>();
        AtomicInteger revisados = new AtomicInteger();

        especificacion.get("paths").properties().forEach(ruta ->
                ruta.getValue().properties().forEach(operacion ->
                        operacion.getValue().path("responses").properties().forEach(respuesta -> {
                            String donde = operacion.getValue().path("operationId").asText()
                                    + " " + respuesta.getKey();
                            JsonNode contenido = respuesta.getValue().path("content");
                            if (contenido.isEmpty() && !respuesta.getKey().equals("204")) {
                                huecos.add(donde + ": no declara contenido");
                            }
                            contenido.properties().forEach(tipo -> {
                                revisados.incrementAndGet();
                                buscarHuecos(tipo.getValue().path("schema"), donde, especificacion,
                                        new HashSet<>(), huecos);
                            });
                        })));

        assertThat(revisados.get()).as("si no se revisa ninguna respuesta, esta prueba no prueba nada")
                .isPositive();
        assertThat(huecos).as("respuestas cuyo esquema no dice qué forma tiene lo que devuelven").isEmpty();
    }

    private static void buscarHuecos(JsonNode esquema, String donde, JsonNode especificacion,
                                     Set<String> visitados, List<String> huecos) {
        String ref = esquema.path("$ref").asText("");
        if (!ref.isEmpty()) {
            String nombre = ref.substring(ref.lastIndexOf('/') + 1);
            // El mapa de extensiones de ProblemDetail es de Spring y es libre por definición.
            if (!nombre.equals("ProblemDetail") && visitados.add(nombre)) {
                buscarHuecos(especificacion.at("/components/schemas/" + nombre),
                        donde + " → " + nombre, especificacion, visitados, huecos);
            }
            return;
        }
        for (String combinacion : List.of("allOf", "oneOf", "anyOf")) {
            if (!esquema.path(combinacion).isEmpty()) {
                esquema.get(combinacion).forEach(parte ->
                        buscarHuecos(parte, donde, especificacion, visitados, huecos));
                return;
            }
        }
        // En OpenAPI 3.1 el tipo puede ser una lista: ["number", "null"].
        String tipo = esquema.path("type").toString();
        JsonNode propiedades = esquema.path("properties");
        if (tipo.contains("array")) {
            buscarHuecos(esquema.path("items"), donde + "[]", especificacion, visitados, huecos);
        } else if (!propiedades.isEmpty()) {
            propiedades.properties().forEach(campo -> buscarHuecos(campo.getValue(),
                    donde + "." + campo.getKey(), especificacion, visitados, huecos));
        } else if (esquema.path("additionalProperties").isObject()) {
            buscarHuecos(esquema.get("additionalProperties"), donde + "{}", especificacion,
                    visitados, huecos);
        } else if (tipo.isEmpty() || tipo.contains("object")) {
            huecos.add(donde + ": " + (esquema.isMissingNode() ? "sin esquema" : esquema));
        }
    }

    /**
     * Exporta la especificación en cada build. El CI comprueba después que el archivo versionado
     * es este: si alguien cambia la API y no lo sube, el paso falla.
     */
    @Test
    @DisplayName("exporta la especificación a docs/openapi.json")
    void exportaLaEspecificacion() throws Exception {
        ObjectNode especificacion = especificacion();
        assertThat(especificacion.path("paths").size()).isPositive();
        ordenar(especificacion);

        Files.writeString(ESPECIFICACION,
                LEGIBLE_JSON.writeValueAsString(especificacion).replace("\r\n", "\n") + "\n");
    }

    private ObjectNode especificacion() throws Exception {
        String cuerpo = mockMvc.perform(get("http://localhost:8080/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return (ObjectNode) objectMapper.readTree(cuerpo);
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
