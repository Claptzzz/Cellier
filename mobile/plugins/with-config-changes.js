const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * Añade valores a android:configChanges de MainActivity. Sin ellos, Android destruye y vuelve
 * a crear la Activity cuando esa configuración cambia, y se pierde lo que se estuviera
 * escribiendo. El manifiesto que genera Expo no incluye "fontScale".
 */
function agregarConfigChanges(manifiesto, valores) {
  const actividad = AndroidConfig.Manifest.getMainActivityOrThrow(manifiesto);
  const actuales = (actividad.$['android:configChanges'] ?? '').split('|').filter(Boolean);
  actividad.$['android:configChanges'] = [...new Set([...actuales, ...valores])].join('|');
  return manifiesto;
}

module.exports = (config, { valores }) =>
  withAndroidManifest(config, (mod) => {
    mod.modResults = agregarConfigChanges(mod.modResults, valores);
    return mod;
  });
module.exports.agregarConfigChanges = agregarConfigChanges;
