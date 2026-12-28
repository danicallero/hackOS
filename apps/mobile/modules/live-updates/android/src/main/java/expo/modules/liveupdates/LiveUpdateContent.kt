package expo.modules.liveupdates

/** Platform-neutral copy of the JS `LiveUpdateSpec` (#966); see `index.ts` for the field docs. */
data class LiveUpdateContent(
  val id: String,
  val title: String,
  val text: String? = null,
  val subText: String? = null,
  val emphasis: String? = null,
  val shortCriticalText: String? = null,
  val countdownTo: Long? = null,
  val countUpFrom: Long? = null,
  val progress: LiveUpdateProgress? = null,
  val card: LiveUpdateCard? = null,
  val phase: String? = null,
  val url: String,
  val actionLabel: String? = null,
  val actionUrl: String? = null,
  val tone: String = "accent",
  val icon: String = "people",
  val alert: Boolean = false,
  val rank: Int? = null,
)

data class LiveUpdateProgress(val value: Int, val tone: String = "accent")

data class LiveUpdateCard(
  val header: String,
  val headerTrailing: String? = null,
  val headline: String,
  val headlineTone: String? = null,
  val unit: String? = null,
  val detail: String? = null,
  val detailTone: String? = null,
  val collapsedDetail: Boolean = false,
)
