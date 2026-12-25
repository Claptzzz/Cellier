package com.cellier.shared.support;

import com.cellier.CellierApplicationConfiguration;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.testcontainers.containers.PostgreSQLContainer;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * La base de otro proyecto con el mismo nombre, usuario y contraseña que la efímera: lo único que
 * le falta es la marca. Es el caso que una comprobación por nombre dejaría pasar.
 */
@DisplayName("Las pruebas solo escriben en la base efímera")
class EphemeralDatabaseGuardIntegrationTest {

    private static final String CLAVE = "clave-que-no-se-muestra";

    private final PostgreSQLContainer<?> ajena = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("cellier_e2e").withUsername("cellier").withPassword(CLAVE);

    @BeforeEach
    void levantar() {
        ajena.start();
    }

    @AfterEach
    void apagar() {
        ajena.stop();
    }

    @Test
    @DisplayName("con el perfil test, la aplicación no arranca ni llega a migrar")
    void noArranca() {
        Throwable fallo = catchThrowable(() -> arrancar("test", CLAVE).close());

        assertThat(traza(fallo)).contains(base() + " no es la efímera").doesNotContain(CLAVE);
        assertThat(consultar("select table_name from information_schema.tables where table_schema = 'public'"))
                .isEmpty();
    }

    /** La base de Azure no lleva la marca: si la guarda saliera de {@code test}, no arrancaría. */
    @ParameterizedTest
    @ValueSource(strings = {"prod", "dev"})
    @DisplayName("fuera del perfil test, arranca y migra sin la marca")
    void losDemasPerfilesArrancan(String perfil) {
        try (ConfigurableApplicationContext app = arrancar(perfil, CLAVE)) {
            assertThat(app.getEnvironment().getActiveProfiles()).containsExactly(perfil);
            assertThat(app.isRunning()).isTrue();
        }
        assertThat(consultar("select version from flyway_schema_history where success")).isNotEmpty();
    }

    @Test
    @DisplayName("si la base rechaza la contraseña, dice cuál era sin mostrarla")
    void contrasenaRechazada() {
        Throwable fallo = catchThrowable(() -> arrancar("test", "otra-clave-secreta").close());

        assertThat(traza(fallo)).contains("No se pudo comprobar si " + base())
                .doesNotContain("otra-clave-secreta");
    }

    @Test
    @DisplayName("DatabaseCleaner no borra nada, aunque el esquema sea el de Cellier")
    void noLimpia() {
        // Con dev y no con test: la guarda del arranque taparía a ésta.
        try (ConfigurableApplicationContext app = arrancar("dev", CLAVE)) {
            consultar("""
                    insert into users (id, google_sub, email, display_name)
                    values (gen_random_uuid(), 'sub-ajeno', 'ajena@example.com', 'De otro proyecto')
                    returning email""");

            assertThatThrownBy(() -> DatabaseCleaner.cleanAll(app.getBean(EntityManagerFactory.class)))
                    .hasStackTraceContaining(base() + " no es la efímera");
        }
        assertThat(consultar("select email from users")).containsExactly("ajena@example.com");
    }

    /**
     * Solo con el {@code application.yml} de la aplicación, el que va en el JAR: el
     * {@code application.properties} de los tests activa la guarda en todos los perfiles.
     */
    private ConfigurableApplicationContext arrancar(String perfil, String clave) {
        return new SpringApplicationBuilder(CellierApplicationConfiguration.class)
                .profiles(perfil)
                .run("--spring.config.location=file:src/main/resources/application.yml",
                        "--server.port=0",
                        "--DB_HOST=" + ajena.getHost(),
                        "--DB_PORT=" + ajena.getMappedPort(5432),
                        "--DB_NAME=cellier_e2e",
                        "--DB_USER=cellier",
                        "--DB_PASSWORD=" + clave,
                        "--DB_SSLMODE=disable",
                        "--GOOGLE_CLIENT_ID=pruebas.apps.googleusercontent.com",
                        "--JWT_SECRET=secreto-solo-de-esta-prueba-0123456789-0123456789");
    }

    private String base() {
        return ajena.getHost() + ":" + ajena.getMappedPort(5432) + "/cellier_e2e";
    }

    private List<String> consultar(String sql) {
        try (Connection conexion = DriverManager.getConnection(ajena.getJdbcUrl(), "cellier", CLAVE);
             ResultSet filas = conexion.createStatement().executeQuery(sql)) {
            List<String> resultado = new ArrayList<>();
            while (filas.next()) {
                resultado.add(filas.getString(1));
            }
            return resultado;
        } catch (SQLException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static String traza(Throwable fallo) {
        assertThat(fallo).describedAs("la aplicación arrancó").isNotNull();
        StringWriter texto = new StringWriter();
        fallo.printStackTrace(new PrintWriter(texto));
        return texto.toString();
    }
}
