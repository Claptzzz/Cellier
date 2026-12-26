package io.github.claptzzz.cellier.nightmode

import android.app.UiModeManager
import android.content.res.Resources
import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * El tema de la app, guardado por Android. AppCompat (`Appearance.setColorScheme`) lo olvida al
 * morir el proceso, y entonces la app abre con el tema del teléfono hasta que carga React Native:
 * un destello si el elegido es el contrario.
 *
 * Son dos ventanas y hace falta decírselo a las dos. `setApplicationNightMode` cubre la de la app.
 * La pantalla de arranque la pinta el sistema antes, y en un Xiaomi con Android 14 no le hizo caso:
 * a esa se le da el tema con `setSplashScreenTheme`.
 */
class NightModeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NightMode")

    // `null` suelta el tema propio y vuelve al del teléfono.
    AsyncFunction("setNight") { noche: Boolean? ->
      // Ninguna de las dos existe antes de Android 12: ahí queda el destello.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction
      appContext.reactContext
        ?.getSystemService(UiModeManager::class.java)
        ?.setApplicationNightMode(
          when (noche) {
            true -> UiModeManager.MODE_NIGHT_YES
            false -> UiModeManager.MODE_NIGHT_NO
            null -> UiModeManager.MODE_NIGHT_AUTO
          }
        )
      appContext.currentActivity?.splashScreen?.setSplashScreenTheme(
        when (noche) {
          true -> R.style.CellierSplashOscuro
          false -> R.style.CellierSplashClaro
          null -> Resources.ID_NULL
        }
      )
    }.runOnQueue(Queues.MAIN)
  }
}
