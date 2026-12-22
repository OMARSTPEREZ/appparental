package expo.modules.kibbodisplay

import android.hardware.display.DisplayManager
import android.view.Display
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KibboDisplayModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KibboDisplay")
    Function("usageAllowed") { ScreenTime.allowed(requireNotNull(appContext.reactContext)) }
    Function("usageEnabled") { id: String -> ScreenTime.enabled(requireNotNull(appContext.reactContext),id) }
    Function("openUsage") {
      val activity = requireNotNull(appContext.currentActivity)
      val intent = android.content.Intent(android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS)
      activity.startActivity(intent)
    }
    AsyncFunction("configureUsage") { id: String, limit: Int ->
      require(id.isNotBlank() && limit in -1..1440)
      ScreenTime.configure(requireNotNull(appContext.reactContext),id,limit)
    }
    AsyncFunction("today") { id: String ->
      ScreenTime.read(requireNotNull(appContext.reactContext),id)
    }
    Function("noticePermission") {
      val c = requireNotNull(appContext.reactContext)
      if (android.os.Build.VERSION.SDK_INT >= 27) {
        c.getSystemService(android.app.NotificationManager::class.java)
          ?.isNotificationListenerAccessGranted(android.content.ComponentName(c, AppNotices::class.java)) == true
      } else AppNotices.connected
    }
    Function("listenerConnected") { AppNotices.connected }
    Function("openNotices") {
      requireNotNull(appContext.currentActivity).startActivity(
        android.content.Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }
    Function("selectNotices") { packages: List<String> ->
      AppNotices.select(appContext.currentActivity, packages)
    }
    Function("recentNotices") { AppNotices.snapshot() }
    OnActivityEntersBackground { AppNotices.select(null,emptyList()) }
    OnDestroy { AppNotices.select(null,emptyList()) }
    Function("screenOff") {
      val displays = appContext.reactContext?.getSystemService(DisplayManager::class.java)
      when (displays?.getDisplay(Display.DEFAULT_DISPLAY)?.state) {
        Display.STATE_OFF -> true
        Display.STATE_ON -> false
        else -> null
      }
    }
  }
}
