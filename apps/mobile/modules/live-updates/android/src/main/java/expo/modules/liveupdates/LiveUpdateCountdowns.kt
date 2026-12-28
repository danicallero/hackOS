package expo.modules.liveupdates

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.widget.RemoteViews

/**
 * #1997: a `Chronometer` counts past zero into negative time and cannot be told to stop there,
 * so an alarm at zero patches the posted card. The alarm is inexact, which needs no permission
 * (`SCHEDULE_EXACT_ALARM` is not asked for); Android widens its window to ten minutes.
 */
object LiveUpdateCountdowns {
  private const val WINDOW_MS = 10 * 60 * 1000L
  private const val ACTION = "expo.modules.liveupdates.COUNTDOWN_ENDED"
  private const val EXTRA_TAG = "tag"
  private const val EXTRA_ID = "id"
  private const val EXTRA_TIMER = "timer"
  private const val EXTRA_TEXT = "text"
  const val ENDED_TIME = "00:00"

  /** The chronometer of the card that reaches zero `at`, and what its line says from then on. */
  data class Ending(val at: Long, val timer: Int, val text: String)

  /** Mirrors which chronometer `LiveUpdateCardViews` counts down. */
  fun ending(content: LiveUpdateContent, now: Long): Ending? {
    val at = content.countdownTo?.takeIf { it > now } ?: return null
    val card = content.card ?: return null
    val detail = card.detail
    return when {
      LiveUpdateCardViews.isTimer(card.headline) ->
        Ending(at, R.id.lu_headline_timer, LiveUpdateCardViews.at(card.headline, ENDED_TIME))
      detail != null && LiveUpdateCardViews.isTimer(detail) ->
        Ending(at, R.id.lu_detail_timer, LiveUpdateCardViews.at(detail, ENDED_TIME))
      else -> null
    }
  }

  /** Replaces the alarm of the previous post of this notification. */
  fun schedule(context: Context, tag: String, id: Int, ending: Ending?) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = Intent(context, LiveUpdateCountdownReceiver::class.java)
      .setAction(ACTION)
      // Extras do not tell two pending intents apart; the data does.
      .setData(android.net.Uri.fromParts("hackos-countdown", tag, null))
    if (ending != null) {
      intent
        .putExtra(EXTRA_TAG, tag)
        .putExtra(EXTRA_ID, id)
        .putExtra(EXTRA_TIMER, ending.timer)
        .putExtra(EXTRA_TEXT, ending.text)
    }
    val pending = PendingIntent.getBroadcast(
      context,
      0,
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    // A card nobody can see needs no wake-up: `RTC` delivers when the device next wakes.
    if (ending != null) {
      alarms.setWindow(AlarmManager.RTC, ending.at, WINDOW_MS, pending)
    } else {
      alarms.cancel(pending)
    }
  }

  fun end(context: Context, intent: Intent) {
    if (intent.action != ACTION) return
    val tag = intent.getStringExtra(EXTRA_TAG) ?: return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    // Dismissed since: posting it again would bring it back.
    val posted = manager.activeNotifications.firstOrNull { it.tag == tag }?.notification ?: return
    val timer = intent.getIntExtra(EXTRA_TIMER, 0)
    val text = intent.getStringExtra(EXTRA_TEXT) ?: return
    @Suppress("DEPRECATION")
    listOfNotNull(posted.contentView, posted.bigContentView).forEach { stop(it, timer, text) }
    posted.flags = posted.flags or Notification.FLAG_ONLY_ALERT_ONCE
    manager.notify(tag, intent.getIntExtra(EXTRA_ID, 0), posted)
  }

  private fun stop(views: RemoteViews, timer: Int, text: String) {
    views.setChronometer(timer, SystemClock.elapsedRealtime(), null, false)
    // A stopped chronometer still words its base against the time it is drawn, so the text is set.
    views.setTextViewText(timer, text)
  }
}

class LiveUpdateCountdownReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    LiveUpdateCountdowns.end(context, intent)
  }
}
