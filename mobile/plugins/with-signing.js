const { withAppBuildGradle } = require('expo/config-plugins');

// El bloque "debug" de signingConfigs, entero. Se reconoce por su sangría, así que también vale
// cuando ya está cambiado: "expo prebuild" sin --clean parte del archivo que encuentra.
const BLOQUE = /(\n {4}signingConfigs \{\n)( {8}debug \{\n[\s\S]*?\n {8}\}\n)/;

const FIRMA = `        debug {
            def almacen = project.findProperty('CELLIER_KEYSTORE')
            def clave = project.findProperty('CELLIER_KEYSTORE_PASSWORD')
            if (!almacen || !clave || !project.file(almacen).isFile()) {
                throw new GradleException('Falta la firma de Cellier: revisa CELLIER_KEYSTORE (la ruta completa del archivo) y CELLIER_KEYSTORE_PASSWORD en ~/.gradle/gradle.properties. Mira "Firmar la app" en mobile/README.md.')
            }
            storeFile project.file(almacen)
            storePassword clave
            keyAlias 'cellier'
            keyPassword clave
        }
`;

/**
 * Firma la app con una clave que vive fuera del repositorio, en vez de con el debug.keystore de
 * la plantilla de Expo. Esa clave es pública: con ella, cualquiera podría firmar otra app con
 * nuestro identificador y Google le daría tokens de Cellier.
 *
 * La plantilla usa signingConfigs.debug también para release, así que las dos quedan firmadas.
 */
function usarFirmaPropia(gradle) {
  if (!BLOQUE.test(gradle)) {
    throw new Error('with-signing: build.gradle no tiene el signingConfigs que se esperaba.');
  }
  return gradle.replace(BLOQUE, (_, inicio) => inicio + FIRMA);
}

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = usarFirmaPropia(mod.modResults.contents);
    return mod;
  });
module.exports.usarFirmaPropia = usarFirmaPropia;
