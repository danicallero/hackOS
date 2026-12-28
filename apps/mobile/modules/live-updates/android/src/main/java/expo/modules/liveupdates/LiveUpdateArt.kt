package expo.modules.liveupdates

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import androidx.core.content.ContextCompat
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * #966: promoted notifications and RemoteViews take no vector paths or dynamic
 * shapes, so the badge and the bar are drawn into bitmaps.
 */
object LiveUpdateArt {
  fun themed(context: Context, night: Boolean): Context {
    val configuration = Configuration(context.resources.configuration)
    val mode = if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or mode
    return context.createConfigurationContext(configuration)
  }

  fun toneRes(tone: String?): Int = when (tone) {
    "go" -> R.color.hackos_lu_go
    "neutral" -> R.color.hackos_lu_neutral
    "warning" -> R.color.hackos_lu_warning
    "alert" -> R.color.hackos_lu_alert
    else -> R.color.hackos_lu_accent
  }

  fun color(context: Context, res: Int): Int = ContextCompat.getColor(context, res)

  fun tone(context: Context, tone: String?): Int = color(context, toneRes(tone))

  fun glyphRes(name: String?): Int = when (name) {
    "door" -> R.drawable.hackos_live_update_door
    "queue" -> R.drawable.hackos_live_update_queue
    "meal" -> R.drawable.hackos_live_update_meal
    "mic" -> R.drawable.hackos_live_update_mic
    "games" -> R.drawable.hackos_live_update_games
    "workshop" -> R.drawable.hackos_live_update_workshop
    "star" -> R.drawable.hackos_live_update_star
    "scan" -> R.drawable.hackos_live_update_scan
    "calendar" -> R.drawable.hackos_live_update_calendar
    "flag" -> R.drawable.hackos_live_update_flag
    "sparkles" -> R.drawable.hackos_live_update_sparkles
    "submit" -> R.drawable.hackos_live_update_submit
    "check" -> R.drawable.hackos_live_update_check
    "badge" -> R.drawable.hackos_live_update_badge
    else -> R.drawable.hackos_live_update_people
  }

  private fun dp(context: Context, value: Float): Float = value * context.resources.displayMetrics.density

  private fun drawGlyph(context: Context, canvas: Canvas, glyph: String?, color: Int, cx: Float, cy: Float, size: Float) {
    val drawable = ContextCompat.getDrawable(context, glyphRes(glyph))?.mutate() ?: return
    drawable.setTint(color)
    val half = size / 2
    drawable.setBounds((cx - half).roundToInt(), (cy - half).roundToInt(), (cx + half).roundToInt(), (cy + half).roundToInt())
    drawable.draw(canvas)
  }

  fun badge(context: Context, glyph: String?, tone: String?, sizeDp: Float): Bitmap {
    val size = dp(context, sizeDp).roundToInt()
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tone(context, tone) }
    val c = size / 2f
    canvas.drawCircle(c, c, c, paint)
    drawGlyph(context, canvas, glyph, Color.WHITE, c, c, c * 1.15f)
    return bitmap
  }

  /** Approximate: bitmaps are scaled to the actual width, so this keeps text near nominal size. */
  fun cardWidth(context: Context): Int {
    val metrics = context.resources.displayMetrics
    val width = minOf(metrics.widthPixels, dp(context, 480f).roundToInt())
    return max(dp(context, 200f).roundToInt(), width - dp(context, 64f).roundToInt())
  }

  fun bar(context: Context, width: Int, progress: LiveUpdateProgress): Bitmap {
    val height = dp(context, 6f).roundToInt()
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val radius = height / 2f
    fun fill(end: Float, color: Int) {
      paint.color = color
      canvas.drawRoundRect(RectF(0f, 0f, end, height.toFloat()), radius, radius, paint)
    }
    fill(width.toFloat(), color(context, R.color.hackos_lu_rest))
    val share = progress.value.coerceIn(0, 100) / 100f
    if (share > 0f) fill(max(height.toFloat(), width * share), tone(context, progress.tone))
    return bitmap
  }
}
