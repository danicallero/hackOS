# Android Live Updates (#966)

The shared model and orchestration are in [live-activities](./live-activities.md).

## Mapping and states

`lib/live-activities/model.ts` `toLiveUpdateSpec`
maps the same props to one `modules/live-updates` spec that carries both
Android renderings (see [The poster module](#the-poster-module) for the hybrid): the
promoted Live Update's title/text/chip/track and the custom card's layout.
Each state has one hero, mirroring the iOS widgets; a label missing from an
older server's props is omitted, never replaced with English. A kind this
build does not know maps to `null` and is not posted. The props' `rank` (or
the data push's, when the props carry none) becomes the notification's sort
key, so the most important surface sorts first; `desiredActivities` keeps the
device within `maxConcurrent` on both platforms. Android documents the sort
key as ordering notifications of the same app and may ignore it when their
priorities differ (an alerting post uses the alert channel), so on Android
the order is a hint, not a guarantee.

| State | Chip (≤ 7 chars) | Promoted: title / text / header | Card: header / headline / detail |
| --- | --- | --- | --- |
| Queue waiting | the wait (`12 min`, `2 h 34`, `>3 h`); the place without one | **3 teams ahead of you** / About 12 min / challenge and more queues; bar | challenge, more queues / 3 teams ahead of you / About 12 min; bar |
| Queue called | room (truncated) | Go to **A2.1** / location and what to do at the door / challenge, count-up from `calledAt`; heads-up only on the transition | challenge, how long ago / Go to A2.1 (green; past 16 characters 20 sp on up to three lines, 15 sp collapsed, #1885) / location and door |
| Queue in the room | room | You're presenting / room / challenge | the same |
| Activity before it starts, for attendees and for whoever can scan it (H25, H59) | the system's time to the start | name / place and start time / "Starts in" | place and start time / name / Starts in 17:00 |
| Attendee activity, live | the system's time left | name / place and start time / "Ends in"; time elapsed | place and start time / name / Ends in 40:00; bar |
| Activity from its start, for whoever can scan it | `142/180`; the count alone past seven characters | **142** of 180 people / name / place, the system's time left; bar; **Scan** | name / 142 of 180 people / 52:00 left; bar and **Scan** |
| The same, before the first count | the system's time left | name / place; **Scan** | place / name / time left; **Scan** |
| Deadline open or closing (H19) | the system's time left | Project submission / "Still a draft" when known / "Closes in"; hacking period; red and a heads-up on the transition into `closing` | Project submission / 2:40:00 left (red when closing) / Still a draft (amber); bar |
| Deadline submitted | the system's time left | Submitted / Project submission / "Closes in" | Project submission / Submitted (green) / Closes in 2:40:00 |
| Accreditation (H22) | accredited count | **1412** of 1600 people / Accreditation; bar; **Scan** | Accreditation / 1412 of 1600 people / time left; bar and **Scan** |

Android says the same as iOS with what its notifications have: the ring is a headline and a bar. Only
the time takes the accent, and the words around it keep their color. A card's ticking time is a
`Chronometer`, which only draws colon notation (`52:13`), and the time of a promoted notification
(`when`) is written by the system in its own words, so neither can read "52 min".

The bar is one segment that fills up to the current value, with a round tracker (white disc, glyph in
the phase color) on it (`trackSegments`), all as of the post: the queue's place in line
(`queueShare`, as on iOS), the time elapsed of an attendee activity or of the hacking period, and
the share of people scanned or accredited.

## The poster module

`modules/live-updates` (Kotlin, Android-only; `null` on iOS) posts the
Android counterpart of a Live Activity (H38 queue, H25/H26 staff activity,
H59 attendee activity, H19 deadline, H22 accreditation desk):
one ongoing notification per `spec.id`, tagged `hackos.live-update:<id>`.

**Hybrid, and why.** Android 16 only promotes a notification to a Live
Update (status-bar chip, lock screen, top of the shade) when it uses a
standard, BigText, Call, Progress or Metric style, is ongoing, has a title,
is not colorized and has **no custom RemoteViews**. An iOS-like layout needs
custom views, so the poster picks one of two renderings per post
(`LiveUpdatePoster.choosePath`, unit tested in `src/test`):

| Device | Rendering |
| --- | --- |
| Android 16+ (API 36), `canPostPromotedNotifications()` and `hasPromotableCharacteristics()` | **Promoted Live Update** (default): hero datum as title with the number in bold, round badge as large icon (white glyph on the phase color), segmented `ProgressStyle` track, chip text, single Scan action |
| Android 16+ with promotion revoked (user/OEM) or a build the system would not promote; Android 8–15 (API 26–35) | **Custom card**: `DecoratedCustomViewStyle` with collapsed and expanded layouts (`res/layout/hackos_live_update_card_*.xml`): a small line, the headline (26 sp, 20 sp collapsed), a line of detail, the same bar drawn as day and night bitmaps (resources pick one), a capsule Scan button inside the card, chronometers for countdowns/count-ups with their words around them |
| < 8 (API 24–25) | `isSupported()` is false; `show` posts nothing |

A `Chronometer` counts past zero into negative time, so the card path sets an alarm at each
countdown's instant (`LiveUpdateCountdowns`): the time stops at `00:00` on the
posted notification. The alarm is inexact and asks for no permission (`SCHEDULE_EXACT_ALARM`), so
the card can count negative until Android delivers it, up to ten minutes after zero.

**Lock screen (verified on the Android 16 emulator).** A promoted Live Update
always shows as a full card on the lock screen (title, text, track, action),
even after the person has seen it in the shade. A non-promoted notification
is shown with its collapsed layout (`hackos_live_update_card_small`: header,
headline, one more line; the chevron expands it). With Android 16's
compact lock-screen notifications (`lock_screen_notification_minimalism`, on
by default when unset), a non-promoted notification the person has already
seen (opened the shade, or its heads-up such as "called") moves into the
icon shelf under the clock. An app cannot override that user setting, which
is one more reason the promoted path is the default and the card only the
fallback.

**Actions.** Card path: Scan is only the filled accent pill inside the
expanded layout, trailing the bar on one row; no system action is added, so
no text-button row duplicates it (the collapsed card has no button). Promoted
path: SystemUI draws the single action as a text button under the content.
Promoted notifications cannot be colorized, and Android 16 strips
color/background spans from action titles and does not draw action icons
(tested), so a filled pill beside the track is impossible there; the label
is bold, the only styling that survives. The same kind and phase therefore
always looks the same within a path; the two looks differ only between the
promoted and the card path.

The card is never chosen on a device that can promote; each post logs
`path`, `canPostPromoted`, `promotable` and the read-back
`FLAG_PROMOTED_ONGOING` under the `LiveUpdates` tag (the read-back can lag on
an id's first post).

- Built with `NotificationCompat` (androidx.core 1.17: `ProgressStyle`,
  `setShortCriticalText`, `setRequestPromotedOngoing`). `MetricStyle` is
  Android 17-era and absent from compileSdk 36, so it is not used.
- Colors: blue (waiting, upcoming, live, deadline open), green (called,
  submitted), gray (in room), red (deadline closing), amber ("Still a draft"
  on the card), a lighter gray for the unfilled rest of a track. Text colors are resources with
  `values-night` variants, resolved by SystemUI (`RemoteViews.setColor` on
  API 31+), so the card follows the shade's light/dark mode; bitmaps (badge,
  tracker, card track) use the mode at post time.
- Small icon: the kind's monochrome glyph (`people`, `door`, `meal`, `mic`,
  `star`, `calendar`, `flag`, `sparkles` for schedule categories, `submit`
  / `check` for the deadline, `badge` for the desk; `scan` for the
  action). Android 16 shows the app icon in the
  notification header regardless; the glyph appears in the chip and the
  status bar.
- Chip and `when`: the chip shows `shortCriticalText` whenever it is set,
  even with a running chronometer, so the called state counts up in the
  header while the chip keeps the room. `countdownTo` (future) is shown as
  the system's own short time delta (`5min`; `LiveUpdatePoster.whenStyle`),
  not a chronometer, so the chip never shows `H:MM:SS`; the system shows it
  from 2 minutes ahead. A count keeps the chip while the header shows the time
  left. `countUpFrom` counts up as a chronometer, anything else hides `when`.
  The custom card (the pre-Android 16 fallback) keeps its chronometers. Tapping the chip opens the notification as a
  popup and the popup opens the deep link (`hackos://queue`, the scan link).
  The chip is hidden while hackOS is in the foreground, and it shows the
  icon alone while its own heads-up or popup is on screen and for a moment
  after the app leaves the foreground (system behavior, verified on the
  Android 16 emulator).
- Channels: `hackos_live_updates` (default importance, no sound/vibration)
  for routine updates; `hackos_live_updates_alert` (high importance) only
  when `spec.alert` is true: the team being called, or the deadline entering
  `closing`. Names are
  localized es/gl/en in the module's string resources. On the custom path,
  Android may move an already-seen alert into the lock screen's icon shelf.
- Taps, the Scan action and the card's Scan button fire `ACTION_VIEW` deep
  links pinned to this package (`FLAG_IMMUTABLE`). Notification ids are the
  subjects (`activity:12`, `schedule:21`, `deadline`, `accreditation`) and
  `queue:judging`.
- Without notification permission (`expo-notifications` asks for it), `show`
  is a no-op.
- Dismissals: every post carries a delete intent to the module's
  non-exported `LiveUpdateDismissReceiver` with the spec's `phase`. The system
  sends it only when the person swipes the notification away (Android 14+
  allows that for ongoing ones), never for app cancels, force-stop or
  reboot. The receiver stores `id → phase` in SharedPreferences
  (`hackos.live-updates`), so a dismissal while no JS runs is kept;
  `consumeDismissals()` returns and clears them, and `host.android.ts`
  exposes them to the orchestration as `consumeDismissals()`.
- Testing the card on Android 16: `adb shell appops set com.hackudc.os.debug POST_PROMOTED_NOTIFICATIONS deny`
  (restore with `default`), or the per-app Live updates toggle in Settings.
- Debug builds only: `LiveUpdatesDebugReceiver` (module `src/debug`) posts
  samples without JS, e.g.
  `adb shell am broadcast -f 32 -p com.hackudc.os.debug -a expo.modules.liveupdates.DEBUG_SHOW --es id queue:judging --es title Queue --es chip '#4' --es icon people`
  (extras: `text`, `subText`, `countdownSeconds`/`countUpSeconds` int,
  `progress`/`progressMax` int for a one-stage track, `tracker`, `tone`,
  `actionLabel`, `actionUrl`, `url`, `phase`, `alert` bool; `DEBUG_DISMISS`
  with `id`). The full states, including the card, come from the JS samples
  (`hackos://dev/live-activity?sample=…`, above), which run the real mapping;
  on Android, open them with `adb shell am start -a android.intent.action.VIEW -d '<link>' com.hackudc.os.debug`
  while the app runs. Samples respect the in-app opt-out.
