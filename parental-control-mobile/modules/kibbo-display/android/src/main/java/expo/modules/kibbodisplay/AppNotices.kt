package expo.modules.kibbodisplay

import android.app.Activity
import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.lang.ref.WeakReference

// Session only. Never read notification extras, text, actions or sender.
class AppNotices : NotificationListenerService() {
  companion object {
    @Volatile var connected = false
    private var panel = WeakReference<Activity>(null)
    private var allowed = emptySet<String>()
    private val recent = mutableListOf<Map<String,Any>>()
    private val active = mutableSetOf<String>()
    @Synchronized fun select(activity: Activity?, packages: List<String>) {
      panel = WeakReference(activity)
      allowed = packages.toSet()
      recent.clear()
      active.clear()
    }
    @Synchronized fun snapshot(): List<Map<String,Any>> = recent.toList()
    @Synchronized private fun posted(item: StatusBarNotification) {
      if (!connected || item.packageName !in allowed || panel.get()?.hasWindowFocus() != true) return
      if (item.isOngoing || (item.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
      if (!active.add(item.key)) return
      if (recent.size >= 8) recent.removeAt(0)
      recent.add(mapOf("pkg" to item.packageName, "at" to System.currentTimeMillis().toDouble()))
    }
    @Synchronized private fun removed(key: String) { active.remove(key) }
  }
  override fun onListenerConnected() { connected = true }
  override fun onListenerDisconnected() { connected = false; select(null,emptyList()) }
  override fun onNotificationPosted(item: StatusBarNotification) = posted(item)
  override fun onNotificationRemoved(item: StatusBarNotification) = removed(item.key)
}
