package expo.modules.kanakkushare

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Text shared to Kanakku from another app's Share menu (for example a bank SMS from Messages).
// The text is handed to JS once and then forgotten; nothing is stored.
class KanakkuShareModule : Module() {
  private var pending: String? = null

  override fun definition() = ModuleDefinition {
    Name("KanakkuShare")
    Events("onShare")

    // Returns the shared text once: from a share that arrived while the app was open,
    // or from the share that started the app.
    Function("takeSharedText") {
      val fromNew = pending
      pending = null
      fromNew ?: appContext.currentActivity?.intent?.let { take(it) }
    }

    OnNewIntent { intent ->
      val text = take(intent) ?: return@OnNewIntent
      pending = text
      sendEvent("onShare", mapOf<String, Any?>())
    }
  }

  private fun take(intent: Intent): String? {
    if (intent.action != Intent.ACTION_SEND) return null
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    // Mark it read so a later call (or the activity being recreated) does not fill the form again.
    intent.action = Intent.ACTION_MAIN
    intent.removeExtra(Intent.EXTRA_TEXT)
    return text?.takeIf { it.isNotBlank() }
  }
}
