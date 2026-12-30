const { AndroidConfig, withAndroidManifest, withAndroidStyles } = require('expo/config-plugins');

/**
 * La pantalla de arranque de MainActivity es la nuestra (modules/night-mode), no la de la plantilla
 * de Expo, que enseña una cuadrícula. Con un tema elegido en Ajustes manda `setSplashScreenTheme`;
 * esta es la que se ve la primera vez y con «Sistema».
 */
function usarSplashPropio(manifiesto) {
  AndroidConfig.Manifest.getMainActivityOrThrow(manifiesto).$['android:theme'] =
    '@style/CellierSplash';
  return manifiesto;
}

/**
 * Al irse el arranque y antes de que React pinte, se ve el fondo de la ventana. El de fábrica es un
 * gris que en oscuro destella.
 *
 * En app.json este plugin va antes que expo-system-ui: los últimos se ejecutan primero, y ese borra
 * el fondo de la ventana.
 */
function usarFondoPropio(estilos) {
  return AndroidConfig.Styles.assignStylesValue(estilos, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: 'android:windowBackground',
    value: '@color/cellier_fondo',
  });
}

module.exports = (config) =>
  withAndroidStyles(
    withAndroidManifest(config, (mod) => {
      mod.modResults = usarSplashPropio(mod.modResults);
      return mod;
    }),
    (mod) => {
      mod.modResults = usarFondoPropio(mod.modResults);
      return mod;
    },
  );
