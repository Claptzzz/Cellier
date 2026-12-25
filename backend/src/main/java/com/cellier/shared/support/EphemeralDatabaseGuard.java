package com.cellier.shared.support;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.sql.Connection;
import java.sql.SQLException;

/**
 * Impide que la aplicación arranque en modo de pruebas contra una base que no es la efímera.
 *
 * <p>Va delante de Flyway porque migrar es la primera escritura: comprobarlo en los tests llegaría
 * tarde. Lo activan el perfil {@code test} y los tests de integración.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty("cellier.require-ephemeral-database")
class EphemeralDatabaseGuard {

    @Bean
    FlywayMigrationStrategy migrateOnlyEphemeralDatabase(JdbcConnectionDetails details) {
        return (flyway) -> {
            try (Connection connection = flyway.getConfiguration().getDataSource().getConnection()) {
                EphemeralDatabase.require(connection);
            } catch (SQLException ex) {
                throw new IllegalStateException("No se pudo comprobar si "
                        + EphemeralDatabase.describe(details.getJdbcUrl())
                        + " es la base efímera de las pruebas. No se ha escrito nada.", ex);
            }
            flyway.migrate();
        };
    }
}
