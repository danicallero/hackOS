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

| State | Chip (≤ 7 chars) | Promoted: title / text · header | Card: lead · trail, track |
| --- | --- | --- | --- |
| Queue waiting | `#4·12m`; `#4` when the ETA is unknown or both overflow | **~12 min** · #4 (0: **Very soon**, unknown: **Estimating…**) / +N more queues · challenge | Wait ~12 min (blue) · Position #4; stage track |
| Queue called | room (truncated) | Go to **Room B** / location · "Called" + count-up from `calledAt`; heads-up only on the transition | Go to Room B (green; past 16 characters 20 sp on up to three lines, 15 sp collapsed, #1885) · Called + count-up; location; stage track |
| Queue in room | room | In room · **Room B** / location · challenge | In room · Room B (gray); stage track at the end |
| Staff upcoming | countdown to `startsAt` | name / `hh:mm–hh:mm · location` · "Starts in" + countdown | Starts in + countdown (blue); time · location |
| Staff live (H24/H25) | `142/180`; `scanned` when that overflows or without `accredited` | **142**/180 scanned / name · location | Scanned `142/180` (blue); location; scanned-share track (elapsed time without `accredited`) + **Scan**; "Ends in" countdown |
| Attendee upcoming (H59) | countdown to `startsAt` in one unit (`2h`, `38m`) on the camera's leading side, category glyph opposite | "Starts in" + countdown (leading) · category glyph / name / `hh:mm–hh:mm · location` | Starts in + countdown (blue, leading) · glyph; name; time · location |
| Attendee live | **Now** leading, glyph opposite | "Ends in" + countdown (leading) · **Now** · glyph / name / time · location; elapsed-time track | Ends in + countdown (leading) · Now · glyph; name; time · location; elapsed-time track |
| Deadline open (H19) | countdown to `endsAt` in one unit on the camera's leading side, status symbol opposite | "Closes in" + countdown (leading) · status · symbol / title; hacking-window track (none without `startsAt`) | Closes in + countdown (blue, leading) · status (amber "Not submitted", green "Submitted", none when unknown) · symbol; title; window track |
| Deadline closing | countdown | the same in red (`exclamationmark` glyph); heads-up only on the transition into `closing` | the same in red |
| Deadline submitted | countdown (time left) | Submitted · "Closes in" + countdown; check, green; no track | Submitted (green) · Closes in + a small countdown |
| Accreditation (H22) | accredited count | **412**/600 accredited / +23 last 10 min · 380 inside · title; accredited-share track; **Scan** | Accredited `412/600` (blue) · Last 10 min · Inside; share track + **Scan** |

Like the iOS bars: each stage fills in its color up to the
current value and the rest of it stays gray, stages separated by the segment
gaps, with a round tracker (white disc, glyph in the phase color) at the
current value (`trackSegments`). The queue has two stages,
In line and Called, the first two thirds of the width as on iOS, filled in
the phase color (blue waiting, green called, gray in the room); the tracker sits at `queueStageFill` of the current stage, the iOS
formulas: `(queueTotal − position + 1) / (queueTotal + 1)` of the first
stage while waiting, `2 / (calledAhead + 3)` of the second once called (at
the stage start without the counts), and at the end in the room, with the door as the end icon. Live staff activities track
the scanned share `scanned / accredited` (the elapsed time when an older
server sends no `accredited`); live attendee items the time elapsed between start and end,
the deadline the hacking window's elapsed time (in its phase color), and the
desk the accredited share `accredited / eligible`, all as of the post.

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
| Android 16+ with promotion revoked (user/OEM) or a build the system would not promote; Android 8–15 (API 26–35) | **Custom card**: `DecoratedCustomViewStyle` with collapsed and expanded layouts (`res/layout/hackos_live_update_card_*.xml`): header, 34 sp metrics (one in the phase color), meal stats row, the same track drawn as day and night bitmaps (resources pick one) with stage labels, a capsule Scan button inside the card, chronometers for countdowns/count-ups |
| < 8 (API 24–25) | `isSupported()` is false; `show` posts nothing |

A `Chronometer` counts past zero into negative time, so the card path sets an alarm at each
countdown's instant (`LiveUpdateCountdowns`): metrics stop at `00:00` and the footer goes, on the
posted notification. The alarm is inexact and asks for no permission (`SCHEDULE_EXACT_ALARM`), so
the card can count negative until Android delivers it, up to ten minutes after zero.

**Lock screen (verified on the Android 16 emulator).** A promoted Live Update
always shows as a full card on the lock screen (title, text, track, action),
even after the person has seen it in the shade. A non-promoted notification
is shown with its collapsed layout (`hackos_live_update_card_small`: header,
hero value, trailing value; the chevron expands it). With Android 16's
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
  submitted), gray (in room), red (deadline closing), amber (a draft's "Not
  submitted" on the card), a lighter gray for the unfilled rest of a track. Text colors are resources with
  `values-night` variants, resolved by SystemUI (`RemoteViews.setColor` on
  API 31+), so the card follows the shade's light/dark mode; bitmaps (badge,
  tracker, card track) use the mode at post time.
- Small icon: the kind's monochrome glyph (`people`, `door`, `meal`, `mic`,
  `star`, `calendar`, `flag`, `sparkles` for schedule categories, `hourglass`
  / `alert` / `check` for the deadline, `badge` for the desk; `scan` for the
  action). Android 16 shows the app icon in the
  notification header regardless; the glyph appears in the chip and the
  status bar.
- Chip and `when`: the chip shows `shortCriticalText` whenever it is set,
  even with a running chronometer, so the called state counts up in the
  header while the chip keeps the room. `countdownTo` (future) is shown as
  the system's own short time delta (`5min`; `LiveUpdatePoster.whenStyle`),
  not a chronometer, so the chip never shows `H:MM:SS`; the system shows it
  from 2 minutes ahead. `countUpFrom` counts up as a chronometer, anything
  else hides `when` (live staff updates), so a count is never displaced.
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
