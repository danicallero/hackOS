package expo.modules.liveupdates

import expo.modules.liveupdates.LiveUpdateCountdowns.Ending
import expo.modules.liveupdates.LiveUpdateCountdowns.Slot
import org.junit.Assert.assertEquals
import org.junit.Test

/** #1997 */
class LiveUpdateCountdownsTest {
  private val now = 1_000_000_000L
  private val later = now + 60_000L
  private val countDown = LiveUpdateMetric(timer = "countDown", hero = true)

  private fun content(card: LiveUpdateCard?, countdownTo: Long? = later) =
    LiveUpdateContent(id = "a", title = "t", url = "u", countdownTo = countdownTo, card = card)

  @Test
  fun stopsTheLeadTimerInBothLayoutsAtTheInstant() {
    val card = LiveUpdateCard(header = "h", lead = countDown)
    val timer = listOf(R.id.lu_lead_timer)
    assertEquals(
      listOf(Ending(Slot.METRICS, later, timer, timer)),
      LiveUpdateCountdowns.endings(content(card), now),
    )
  }

  @Test
  fun leavesACountUpRunning() {
    val card = LiveUpdateCard(
      header = "h",
      lead = LiveUpdateMetric(timer = "countUp", hero = true),
      trail = LiveUpdateMetric(timer = "countDown"),
    )
    val timer = listOf(R.id.lu_trail_timer)
    assertEquals(
      listOf(Ending(Slot.METRICS, later, timer, timer)),
      LiveUpdateCountdowns.endings(content(card), now),
    )
  }

  @Test
  fun stopsTheFooterAtItsOwnInstant() {
    val card = LiveUpdateCard(header = "h", lead = LiveUpdateMetric(), footerCountdownTo = later + 1L)
    assertEquals(
      listOf(Ending(Slot.FOOTER, later + 1L, emptyList(), listOf(R.id.lu_footer_timer))),
      LiveUpdateCountdowns.endings(content(card), now),
    )
  }

  @Test
  fun asksForNoAlarmWithoutARunningCountdown() {
    val card = LiveUpdateCard(header = "h", lead = countDown, footerCountdownTo = now)
    assertEquals(emptyList<Ending>(), LiveUpdateCountdowns.endings(content(card, countdownTo = now), now))
    assertEquals(emptyList<Ending>(), LiveUpdateCountdowns.endings(content(card, countdownTo = null), now))
    assertEquals(emptyList<Ending>(), LiveUpdateCountdowns.endings(content(null), now))
  }
}
