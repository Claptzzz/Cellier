const { withAppBuildGradle } = require('expo/config-plugins');

const INICIO = '// >>> with-release-env';
const FIN = '// <<< with-release-env';

const COMPROBACION = `${INICIO}
// Las EXPO_PUBLIC_* quedan escritas dentro del paquete, pero React Native no las declara como
// entrada de la tarea: si solo cambiaban ellas, Gradle reutilizaba el paquete anterior.
tasks.matching { it.name == 'createBundleReleaseJsAndAssets' }.configureEach {
    inputs.property('expoPublic', providers.environmentVariablesPrefixedBy('EXPO_PUBLIC_'))
    inputs.files(fileTree(rootDir.parentFile) { include '.env', '.env.*' })
}

// Y pase lo que pase antes, un APK de release que no lleve los valores de .env.production no queda
// en el disco. No es entrada ni salida de nada, así que corre en cada build.
def comprobarEntorno = tasks.register('comprobarEntornoRelease') {
    def entorno = new File(rootDir.parentFile, '.env.production')
    def carpeta = layout.buildDirectory.dir('outputs/apk/release')
    dependsOn(tasks.matching { it.name == 'packageRelease' })
    doLast {
        def esperadas = entorno.readLines().findAll { it.startsWith('EXPO_PUBLIC_') }.collectEntries {
            def corte = it.indexOf('=')
            [it.substring(0, corte), it.substring(corte + 1).trim()]
        }
        if (!esperadas['EXPO_PUBLIC_API_URL']) {
            throw new GradleException('comprobarEntornoRelease: .env.production no tiene EXPO_PUBLIC_API_URL.')
        }
        def apks = carpeta.get().asFile.listFiles().findAll { it.name.endsWith('.apk') }
        if (!apks) {
            throw new GradleException('comprobarEntornoRelease: no hay ningún APK que comprobar.')
        }
        apks.each { apk ->
            def paquete = new java.util.zip.ZipFile(apk).withCloseable { zip ->
                def entrada = zip.getEntry('assets/index.android.bundle')
                entrada ? new String(zip.getInputStream(entrada).bytes, 'ISO-8859-1') : ''
            }
            def faltan = esperadas.findAll { !paquete.contains(it.value) }.keySet()
            if (faltan) {
                apk.delete()
                throw new GradleException("\${apk.name} no lleva los valores de .env.production (\${faltan.join(', ')}), así que se borró. Revisa las variables de la terminal y .env.local.")
            }
            logger.lifecycle("\${apk.name} apunta a \${esperadas['EXPO_PUBLIC_API_URL']}")
        }
    }
}
tasks.matching { it.name == 'packageRelease' }.configureEach { finalizedBy(comprobarEntorno) }
tasks.matching { it.name in ['assembleRelease', 'installRelease'] }.configureEach { dependsOn(comprobarEntorno) }
${FIN}
`;

/**
 * Un APK de release lleva siempre los valores de .env.production. Ya salió uno con los de la
 * compilación anterior. El porqué, en "La URL de la API" de mobile/README.md.
 */
function comprobarEntornoRelease(gradle) {
  const inicio = gradle.indexOf(INICIO);
  const base = inicio === -1 ? gradle : gradle.slice(0, inicio) + gradle.slice(gradle.indexOf(FIN) + FIN.length + 1);
  return `${base.trimEnd()}\n\n${COMPROBACION}`;
}

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = comprobarEntornoRelease(mod.modResults.contents);
    return mod;
  });
module.exports.comprobarEntornoRelease = comprobarEntornoRelease;
