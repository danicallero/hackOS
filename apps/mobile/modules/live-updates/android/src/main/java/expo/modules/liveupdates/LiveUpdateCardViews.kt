package expo.modules.liveupdates

import android.app.PendingIntent
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews

/**
 * #966: the non-promoted path. Promotion forbids custom views, so only this one
 * can mirror the iOS Lock Screen layout.
 */
object LiveUpdateCardViews {
  private const val TIME_SLOT = "{time}"

  /**
   * #1885: a called room is never cut. RemoteViews cannot measure text, so past this length the
   * headline takes a smaller size, and in the collapsed card the line below makes room for it.
   */
  private const val LONG_HEADLINE_CHARS = 24

  fun small(context: Context, content: LiveUpdateContent, card: LiveUpdateCard): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.hackos_live_update_card_small)
    text(views, R.id.lu_header, card.header.takeUnless { card.collapsedDetail })
    headline(context, views, content, card, longSizeSp = 15f)
    detail(context, views, content, card.takeIf { it.collapsedDetail && !isLong(it) })
    return views
  }

  fun big(context: Context, content: LiveUpdateContent, card: LiveUpdateCard, actionIntent: PendingIntent?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.hackos_live_update_card_big)
    text(views, R.id.lu_header, card.header)
    line(views, R.id.lu_header_trailing, R.id.lu_header_timer, card.headerTrailing, content.countUpFrom, countDown = false)
    headline(context, views, content, card, longSizeSp = 20f)
    detail(context, views, content, card)

    val width = LiveUpdateArt.cardWidth(context)
    val progress = content.progress
    val hasAction = actionIntent != null && content.actionLabel != null
    if (progress != null && !hasAction) {
      bar(context, views, R.id.lu_track_day, R.id.lu_track_night, width, progress)
    } else {
      views.setViewVisibility(R.id.lu_track, View.GONE)
    }
    if (!hasAction) {
      views.setViewVisibility(R.id.lu_bottom, View.GONE)
    } else {
      if (progress != null) {
        // Leave room for the button so the bar keeps its nominal height.
        bar(context, views, R.id.lu_bar_day, R.id.lu_bar_night, (width * 0.62f).toInt(), progress)
      } else {
        views.setViewVisibility(R.id.lu_bar, View.INVISIBLE)
      }
      views.setTextViewText(R.id.lu_action, content.actionLabel)
      views.setTextViewCompoundDrawablesRelative(R.id.lu_action, R.drawable.hackos_lu_scan_small, 0, 0, 0)
      views.setOnClickPendingIntent(R.id.lu_action, actionIntent)
    }
    return views
  }

  fun isTimer(line: String?): Boolean = line?.contains(TIME_SLOT) == true

  /** The words of a line around its timer, once it stands at `time`. */
  fun at(line: String, time: String): String = line.replace(TIME_SLOT, time)

  /** The same words as a `Chronometer` format, where a `%` of the copy is not a placeholder. */
  fun chronometerFormat(line: String): String = at(line.replace("%", "%%"), "%s")

  private fun isLong(card: LiveUpdateCard): Boolean = card.headline.length > LONG_HEADLINE_CHARS

  private fun headline(
    context: Context,
    views: RemoteViews,
    content: LiveUpdateContent,
    card: LiveUpdateCard,
    longSizeSp: Float,
  ) {
    line(views, R.id.lu_headline, R.id.lu_headline_timer, card.headline, content.countdownTo, countDown = true)
    if (isLong(card)) {
      views.setTextViewTextSize(R.id.lu_headline, TypedValue.COMPLEX_UNIT_SP, longSizeSp)
    }
    tone(context, views, card.headlineTone, R.id.lu_headline, R.id.lu_headline_timer)
    text(views, R.id.lu_unit, card.unit)
  }

  private fun detail(context: Context, views: RemoteViews, content: LiveUpdateContent, card: LiveUpdateCard?) {
    line(views, R.id.lu_detail, R.id.lu_detail_timer, card?.detail, content.countdownTo, countDown = true)
    tone(context, views, card?.detailTone, R.id.lu_detail, R.id.lu_detail_timer)
  }

  /** A line whose timer has no instant to run to stands at zero. */
  private fun line(views: RemoteViews, textId: Int, timerId: Int, line: String?, instant: Long?, countDown: Boolean) {
    val runs = isTimer(line) && instant != null && (!countDown || instant > System.currentTimeMillis())
    if (line == null || !runs) {
      views.setViewVisibility(timerId, View.GONE)
      text(views, textId, line?.let { at(it, LiveUpdateCountdowns.ENDED_TIME) })
      return
    }
    views.setViewVisibility(textId, View.GONE)
    views.setViewVisibility(timerId, View.VISIBLE)
    // Chronometer bases are elapsed-realtime.
    val base = SystemClock.elapsedRealtime() + (instant!! - System.currentTimeMillis())
    views.setChronometer(timerId, base, chronometerFormat(line), true)
    views.setChronometerCountDown(timerId, countDown)
  }

  /** A bitmap keeps its colors, so each mode gets one and the host's resources pick. */
  private fun bar(context: Context, views: RemoteViews, dayId: Int, nightId: Int, width: Int, progress: LiveUpdateProgress) {
    for ((id, night) in listOf(dayId to false, nightId to true)) {
      views.setImageViewBitmap(id, LiveUpdateArt.bar(LiveUpdateArt.themed(context, night), width, progress))
    }
  }

  private fun text(views: RemoteViews, id: Int, value: String?) {
    if (value.isNullOrEmpty()) {
      views.setViewVisibility(id, View.GONE)
    } else {
      views.setViewVisibility(id, View.VISIBLE)
      views.setTextViewText(id, value)
    }
  }

  private fun tone(context: Context, views: RemoteViews, tone: String?, vararg ids: Int) {
    if (tone == null) return
    val colorRes = LiveUpdateArt.toneRes(tone)
    for (id in ids) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        views.setColor(id, "setTextColor", colorRes)
      } else {
        views.setTextColor(id, LiveUpdateArt.color(context, colorRes))
      }
    }
  }
}
