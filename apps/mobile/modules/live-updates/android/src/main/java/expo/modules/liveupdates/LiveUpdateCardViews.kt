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
    timeSince(views, card.headerTrailing, content.countUpFrom)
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

  /** The words before and after the timer. Their spaces do not break, or a view would drop them. */
  fun words(line: String): Pair<String, String> {
    val before = line.substringBefore(TIME_SLOT).trim()
    val after = line.substringAfter(TIME_SLOT).trim()
    return Pair(if (before.isEmpty()) "" else "$before\u00A0", if (after.isEmpty()) "" else "\u00A0$after")
  }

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
    timeLeft(
      context, views, card.headline, content.countdownTo, card.headlineTone,
      R.id.lu_headline, R.id.lu_headline_timer, R.id.lu_headline_after,
    )
    if (isLong(card)) {
      views.setTextViewTextSize(R.id.lu_headline, TypedValue.COMPLEX_UNIT_SP, longSizeSp)
    }
    text(views, R.id.lu_unit, card.unit)
  }

  private fun detail(context: Context, views: RemoteViews, content: LiveUpdateContent, card: LiveUpdateCard?) {
    timeLeft(
      context, views, card?.detail, content.countdownTo, card?.detailTone,
      R.id.lu_detail, R.id.lu_detail_timer, R.id.lu_detail_after,
    )
  }

  /**
   * A line that may hold a countdown, which stands at zero without an instant to run to. The time
   * has a color of its own, and a `Chronometer` only one, so the words stand in views beside it.
   */
  private fun timeLeft(
    context: Context,
    views: RemoteViews,
    line: String?,
    until: Long?,
    tone: String?,
    wordsId: Int,
    timerId: Int,
    afterId: Int,
  ) {
    tone(context, views, tone, wordsId, afterId)
    if (line == null || !isTimer(line) || until == null || until <= System.currentTimeMillis()) {
      views.setViewVisibility(timerId, View.GONE)
      views.setViewVisibility(afterId, View.GONE)
      text(views, wordsId, line?.let { at(it, LiveUpdateCountdowns.ENDED_TIME) })
      return
    }
    val (before, after) = words(line)
    text(views, wordsId, before)
    text(views, afterId, after)
    timer(views, timerId, until, format = null, countDown = true)
    tone(context, views, tone ?: "accent", timerId)
  }

  private fun timeSince(views: RemoteViews, line: String?, since: Long?) {
    if (line == null || !isTimer(line) || since == null) {
      views.setViewVisibility(R.id.lu_header_timer, View.GONE)
      text(views, R.id.lu_header_trailing, line?.let { at(it, LiveUpdateCountdowns.ENDED_TIME) })
      return
    }
    views.setViewVisibility(R.id.lu_header_trailing, View.GONE)
    timer(views, R.id.lu_header_timer, since, chronometerFormat(line), countDown = false)
  }

  private fun timer(views: RemoteViews, id: Int, instant: Long, format: String?, countDown: Boolean) {
    views.setViewVisibility(id, View.VISIBLE)
    // Chronometer bases are elapsed-realtime.
    val base = SystemClock.elapsedRealtime() + (instant - System.currentTimeMillis())
    views.setChronometer(id, base, format, true)
    views.setChronometerCountDown(id, countDown)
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
