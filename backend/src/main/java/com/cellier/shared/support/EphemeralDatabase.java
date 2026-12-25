package com.cellier.shared.support;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

/**
 * Reconoce la base efímera de las pruebas, la única en la que se puede crear y borrar sin mirar.
 *
 * <p>No basta con el nombre, el puerto o la contraseña: el {@code .env} de la raíz los cambia, y
 * otro proyecto puede usar los mismos. La marca es un ajuste con el que <em>arranca</em> el
 * servidor ({@code -c cellier.efimera=on}, en {@code docker-compose.e2e.yml} y en el contenedor
 * de los tests de integración). Leerla no escribe nada, y no viaja en una copia de la base.
 */
public final class EphemeralDatabase {

    private EphemeralDatabase() {
    }

    /** @throws IllegalStateException si la base no lleva la marca; nombra la base, sin credenciales */
    public static void require(Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement();
             ResultSet marca = statement.executeQuery("select current_setting('cellier.efimera', true)")) {
            marca.next();
            if (!"on".equals(marca.getString(1))) {
                throw new IllegalStateException(
                        "La base " + describe(connection.getMetaData().getURL()) + " no es la efímera "
                                + "de las pruebas: no lleva la marca cellier.efimera. No se ha escrito ni "
                                + "borrado nada. Revisa DB_HOST, DB_PORT y DB_NAME: el .env de la raíz "
                                + "también los define.");
            }
        }
    }

    /** {@code host:puerto/base}. Los parámetros se quitan porque ahí puede ir la contraseña. */
    public static String describe(String jdbcUrl) {
        return jdbcUrl.replaceFirst("^jdbc:postgresql://", "").replaceFirst("\\?.*$", "");
    }
}
