package io.github.claptzzz.cellier.navigationbaricons

import android.app.Activity
import android.os.Build
import android.view.View
import android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * El color de los iconos de la barra de navegación. Existe porque expo-navigation-bar no sirve
 * entre Android 12 y 14: AndroidX escribe ahí la bandera antigua, y el StatusBar de React Native
 * usa la API moderna, tras lo cual Android ignora la antigua. Aquí se escribe con la misma API y
 * con el mismo corte de versión que React Native (WindowUtil.kt, setStatusBarStyle).
 */
class NavigationBarIconsModule : Module() {
  private var oscuros: Boolean? = null

  override fun definition() = ModuleDefinition {
    Name("NavigationBarIcons")

    AsyncFunction("setDark") { valor: Boolean ->
      oscuros = valor
      appContext.currentActivity?.let { aplicar(it, valor) }
      return@AsyncFunction
    }.runOnQueue(Queues.MAIN)

    // Si Android recrea la Activity (un cambio de idioma, por ejemplo), la ventana es nueva.
    OnActivityEntersForeground {
      val activity = appContext.currentActivity
      val valor = oscuros
      if (activity != null && valor != null) {
        activity.runOnUiThread { aplicar(activity, valor) }
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun aplicar(activity: Activity, oscuros: Boolean) {
    val window = activity.window
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      // Sin el velo translúcido del sistema: debajo ya está el fondo de la pantalla.
      window.isNavigationBarContrastEnforced = false
    }
    if (Build.VERSION.SDK_INT > Build.VERSION_CODES.R) {
      window.insetsController?.setSystemBarsAppearance(
        if (oscuros) APPEARANCE_LIGHT_NAVIGATION_BARS else 0,
        APPEARANCE_LIGHT_NAVIGATION_BARS
      )
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val vista = window.decorView
      val bandera = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
      vista.systemUiVisibility =
        if (oscuros) vista.systemUiVisibility or bandera
        else vista.systemUiVisibility and bandera.inv()
    }
  }
}
