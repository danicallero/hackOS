package expo.modules.liveupdates

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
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
  private const val EXTRA_SMALL = "small"
  private const val EXTRA_BIG = "big"
  private const val EXTRA_HIDE = "hide"
  private const val ENDED_TEXT = "00:00"

  /** The metrics and the footer can count down to different instants. */
  enum class Slot { METRICS, FOOTER }

  /** The chronometers of the card that reach zero `at`, by layout. */
  data class Ending(val slot: Slot, val at: Long, val small: List<Int>, val big: List<Int>)

  /** Mirrors which chronometers `LiveUpdateCardViews` starts. */
  fun endings(content: LiveUpdateContent, now: Long): List<Ending> {
    val card = content.card ?: return emptyList()
    val metrics = content.countdownTo?.takeIf { it > now }?.let { at ->
      val hero = card.stats.firstOrNull { it.hero } ?: card.lead
      val trail = card.trail.takeIf { hero === card.lead }
      val small = listOfNotNull(
        R.id.lu_lead_timer.takeIf { hero.timer == "countDown" },
        R.id.lu_trail_timer.takeIf { trail?.timer == "countDown" },
      )
      val big = if (card.stats.isNotEmpty()) {
        emptyList()
      } else {
        listOfNotNull(
          R.id.lu_lead_timer.takeIf { card.lead.timer == "countDown" },
          R.id.lu_trail_timer.takeIf { card.trail?.timer == "countDown" },
        )
      }
      Ending(Slot.METRICS, at, small, big).takeIf { small.isNotEmpty() || big.isNotEmpty() }
    }
    val footer = card.footerCountdownTo?.takeIf { it > now }?.let {
      Ending(Slot.FOOTER, it, emptyList(), listOf(R.id.lu_footer_timer))
    }
    return listOfNotNull(metrics, footer)
  }

  /** Replaces the alarms of the previous post of this notification. */
  fun schedule(context: Context, tag: String, id: Int, endings: List<Ending>) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    for (slot in Slot.values()) {
      val intent = Intent(context, LiveUpdateCountdownReceiver::class.java)
        .setAction(ACTION)
        // Extras do not tell two pending intents apart; the data does.
        .setData(android.net.Uri.fromParts("hackos-countdown", tag, slot.name))
      val ending = endings.firstOrNull { it.slot == slot }
      if (ending != null) {
        intent
          .putExtra(EXTRA_TAG, tag)
          .putExtra(EXTRA_ID, id)
          .putExtra(EXTRA_SMALL, ending.small.toIntArray())
          .putExtra(EXTRA_BIG, ending.big.toIntArray())
          .putExtra(EXTRA_HIDE, slot == Slot.FOOTER)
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
  }

  fun end(context: Context, intent: Intent) {
    if (intent.action != ACTION) return
    val tag = intent.getStringExtra(EXTRA_TAG) ?: return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    // Dismissed since: posting it again would bring it back.
    val posted = manager.activeNotifications.firstOrNull { it.tag == tag }?.notification ?: return
    val hide = intent.getBooleanExtra(EXTRA_HIDE, false)
    @Suppress("DEPRECATION")
    listOf(posted.contentView to EXTRA_SMALL, posted.bigContentView to EXTRA_BIG).forEach { (views, key) ->
      if (views != null) intent.getIntArrayExtra(key)?.forEach { stop(views, it, hide) }
    }
    posted.flags = posted.flags or Notification.FLAG_ONLY_ALERT_ONCE
    manager.notify(tag, intent.getIntExtra(EXTRA_ID, 0), posted)
  }

  private fun stop(views: RemoteViews, timer: Int, hide: Boolean) {
    views.setChronometer(timer, SystemClock.elapsedRealtime(), null, false)
    // A stopped chronometer still words its base against the time it is drawn, so the text is set.
    views.setTextViewText(timer, ENDED_TEXT)
    // As a card built after the instant, which has no footer.
    if (hide) {
      views.setViewVisibility(timer, View.GONE)
      views.setViewVisibility(R.id.lu_footer_caption, View.GONE)
    }
  }
}

class LiveUpdateCountdownReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    LiveUpdateCountdowns.end(context, intent)
  }
}
