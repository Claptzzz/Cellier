package io.github.claptzzz.cellier.googlesignin

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Iniciar sesión con Google sobre Credential Manager. Por qué es propio: ADR 020, punto 10.
 *
 * Solo entrega el ID token: quién es la persona lo decide el backend al validarlo.
 */
class GoogleSignInModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleSignIn")

    /** El ID token, o null si la persona cierra el selector de cuentas. */
    AsyncFunction("signIn") Coroutine { serverClientId: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(GetSignInWithGoogleOption.Builder(serverClientId).build())
        .build()
      return@Coroutine try {
        val credential = CredentialManager.create(activity).getCredential(activity, request).credential
        GoogleIdTokenCredential.createFrom(credential.data).idToken
      } catch (e: GetCredentialCancellationException) {
        // Google también lanza esta excepción cuando rechaza la petición: "[16] Account reauth
        // failed", por ejemplo, si la huella de la app no está registrada. Eso no es cancelar.
        if (e.message?.contains("cancel", ignoreCase = true) != true) throw fallo(e)
        null
      } catch (e: GetCredentialException) {
        throw fallo(e)
      }
    }

    /** Olvida la cuenta elegida, para que la próxima vez se vuelva a preguntar. */
    AsyncFunction("clear") Coroutine { ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
    }
  }

  private fun fallo(e: GetCredentialException): CodedException {
    val codigo = when (e) {
      is NoCredentialException -> "ERR_SIN_CUENTA"
      is GetCredentialProviderConfigurationException -> "ERR_SIN_PLAY_SERVICES"
      else -> "ERR_GOOGLE"
    }
    return CodedException(codigo, "${e.type}: ${e.message}", e)
  }
}
