package expo.modules.kibbodisplay

import android.app.*
import android.app.usage.UsageEvents.Event
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.Process
import androidx.work.*
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

object ScreenTime {
  private const val WORK = "kibbo-screen-time"
  private fun prefs(c: Context) = c.getSharedPreferences(WORK, Context.MODE_PRIVATE)
  fun allowed(c: Context): Boolean {
    if (Build.VERSION.SDK_INT < 28) return false
    val ops = c.getSystemService(AppOpsManager::class.java) ?: return false
    return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName) == AppOpsManager.MODE_ALLOWED
  }

  fun enabled(c: Context,id: String) = id.isNotBlank() && prefs(c).getString("id","") == id

  @Synchronized fun configure(c: Context, id: String, limit: Int) {
    val p = prefs(c)
    if (limit < 0 && p.getString("id", "") != id) return
    val owner = if (limit < 0) "" else id
    if (p.getString("id","") == owner && p.getInt("limit",0) == limit) return
    p.edit().putString("id",owner).putInt("limit",limit).remove("alert").apply()
    val wm = WorkManager.getInstance(c)
    wm.cancelUniqueWork(WORK)
    if (limit > 0) schedule(c, 1)
  }

  private fun schedule(c: Context, minutes: Int) {
    val next = OneTimeWorkRequestBuilder<UsageReminder>()
      .setInitialDelay(minutes.toLong(), TimeUnit.MINUTES).build()
    WorkManager.getInstance(c).enqueueUniqueWork(WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, next)
  }

  @Synchronized fun read(c: Context, id: String?, background: Boolean = false): Map<String, Any>? {
    val p = prefs(c)
    val owner = p.getString("id","").orEmpty()
    if (owner.isEmpty() || (id != null && owner != id) || !allowed(c)) return null
    val now = ZonedDateTime.now()
    val start = now.toLocalDate().atStartOfDay(now.zone).toInstant().toEpochMilli()
    val end = now.plusDays(1).toLocalDate().atStartOfDay(now.zone).toInstant().toEpochMilli()
    val at = now.toInstant().toEpochMilli()
    val manager = c.getSystemService(UsageStatsManager::class.java) ?: return null
    // Include yesterday so an unlocked session can span midnight.
    val events = manager.queryEvents(start - 86400000L, at + 1) ?: return null
    val e = Event()
    val counter = ScreenIntervals(start, at)
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      counter.event(e.eventType, e.timeStamp)
    }
    val minutes = counter.minutes()
    if (minutes < 0) return null
    val limit = p.getInt("limit",0)
    val left = limit - minutes
    val advance = minOf(10, maxOf(1,limit / 5))
    if (limit > 0 && left <= advance) {
      val key = "$start:$limit:"
      val marker = key + if (left <= 0) "done" else "soon"
      val last = p.getString("alert","")
      val nm = c.getSystemService(NotificationManager::class.java)
      if (last != marker && last != key+"done" && nm != null && nm.areNotificationsEnabled()) {
        nm.createNotificationChannel(NotificationChannel(WORK,"Tiempo de pantalla",NotificationManager.IMPORTANCE_HIGH))
        val message = if (left <= 0) "Alcanzaste el límite de $limit min de hoy." else "Te quedan $left min de pantalla hoy."
        try {
          nm.notify(8127,Notification.Builder(c,WORK).setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Kibbo · Tiempo de pantalla").setContentText(message).setAutoCancel(true).build())
          p.edit().putString("alert",marker).apply()
        } catch (_: SecurityException) { /* Notification permission was revoked. */ }
      }
    }
    if (background && limit > 0) {
      val delay = when {
        left <= 0 -> ((end-at)/60000).toInt()+1
        left <= advance -> left
        else -> left-advance
      }
      schedule(c,delay.coerceIn(1,60))
    }
    return mapOf("minutes" to minutes, "end" to end.toDouble(), "limit" to limit)
  }
}

class UsageReminder(context: Context, params: WorkerParameters): Worker(context,params) {
  override fun doWork(): Result = try {
    ScreenTime.read(applicationContext,null,true)
    Result.success()
  } catch (_: Exception) { Result.retry() }
}
