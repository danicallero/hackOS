package expo.modules.liveupdates

import expo.modules.liveupdates.LiveUpdateCountdowns.Ending
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** #1997 */
class LiveUpdateCountdownsTest {
  private val now = 1_000_000_000L
  private val later = now + 60_000L

  private fun ending(card: LiveUpdateCard?, countdownTo: Long? = later) =
    LiveUpdateCountdowns.ending(
      LiveUpdateContent(id = "a", title = "t", url = "u", countdownTo = countdownTo, card = card),
      now,
    )

  @Test
  fun stopsTheHeadlineAtZero() {
    assertEquals(
      Ending(later, R.id.lu_headline_timer),
      ending(LiveUpdateCard(header = "h", headline = "Quedan {time}", detail = "Sigue siendo un borrador")),
    )
  }

  @Test
  fun stopsTheDetailAtZero() {
    assertEquals(
      Ending(later, R.id.lu_detail_timer),
      ending(LiveUpdateCard(header = "h", headline = "Opening ceremony", detail = "Starts in {time}")),
    )
  }

  @Test
  fun asksForNoAlarmWithoutARunningCountdown() {
    val card = LiveUpdateCard(header = "h", headline = "{time} left")
    assertNull(ending(card, countdownTo = now))
    assertNull(ending(card, countdownTo = null))
    assertNull(ending(null))
    // The time since the call counts up and never ends.
    assertNull(ending(LiveUpdateCard(header = "h", headerTrailing = "{time} ago", headline = "Go to Room B")))
  }

  @Test
  fun keepsTheWordsOutOfTheTimeAndItsColor() {
    assertEquals(Pair("Quedan\u00A0", ""), LiveUpdateCardViews.words("Quedan {time}"))
    assertEquals(Pair("", "\u00A0left"), LiveUpdateCardViews.words("{time} left"))
    assertEquals(Pair("Starts in\u00A0", ""), LiveUpdateCardViews.words("Starts in {time}"))
  }

  @Test
  fun keepsAPercentSignOfTheCopyOutOfTheChronometerFormat() {
    assertEquals("%s left, 100%% ready", LiveUpdateCardViews.chronometerFormat("{time} left, 100% ready"))
  }
}
