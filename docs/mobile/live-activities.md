# Live Activities and Live Updates (#966)

System surfaces for time-bound moments: the participant's nearest judging
queue (H38); for `activity:scan` holders, an upcoming or live meal /
scannable activity (H25/H26); a schedule item organizers opted in for its
audience (H59); the submission deadline (H19/H20); and the accreditation desk
during the arrival rush (H22/H24). The API computes every state, sends background
updates (APNs ActivityKit pushes on iOS, data-only Expo pushes on Android) and
documents the contract in [`live-activities.md`](../live-activities.md); the
app renders the pre-localized props of `@hackos/shared/live-activities`.

At an upcoming staff or attendee activity's start the widget switches to its
live layout by itself ("Live" in the compact island, "Ends in" in the
expanded and Lock Screen views): the state's `staleDate` is the start, and
the layouts read `environment.isStale` as live. See
[live-activities.md](../live-activities.md) (`stale-date`).

Server contract: [`live-activities.md`](../live-activities.md). Android poster: [live-updates](./live-updates-android.md).

## iOS surfaces

`widgets/queue-activity.tsx`
(`QueueActivity`), `widgets/staff-activity.tsx` (`StaffActivity`),
`widgets/attendee-activity.tsx` (`AttendeeActivity`),
`widgets/deadline-activity.tsx` (`DeadlineActivity`) and
`widgets/accreditation-activity.tsx` (`AccreditationActivity`) are
`'widget'` layouts serialized into the `ExpoWidgetsTarget` extension, so they
use only `@expo/ui/swift-ui` and declare every helper and color inside the
function. Never write a regex literal in a layout: serialization drops its backslashes; `test/widget-serialization.test.ts` enforces it (#1171). The compact island hugs its content (HIG: as narrow as possible, snug
against the camera): slots are sized to their text and centered, and the queue
shows a short room code ("Aula 3.0" -> "A3.0", "Room B" -> "RB"). The called
Lock Screen banner shows the room without its location, and the count-up sits
left-aligned under "Called". A called room is never cut (#1885): the region beside the camera
is about 110 pt wide and cuts a name as short as "Salón de actos", so names never go there;
the room takes the full width of the bottom region, and past 24 characters it uses 20 pt and
two lines, in the island and on the Lock Screen. Pieces every kind repeats live in `widgets/live-activity-kit.tsx`
(#1134): island slot caps and `islandSide`, `secondary`/`colorMods`, the
accent palette (`islandAccent`, `neutral`, `bannerAccent`), the counter and
ratio views, the caption, the **Scan** circle, the layout modifiers
(`bannerMods`, `bottomMods`, `watchMods`), `watchHeader` and the `fallback`
shown for an unknown props version. `ExpoWidgets` serializes each `'widget'`
function on its own into `ExpoWidgets.bundle`, so a module import (or a
helper declared outside the function) does not exist in the extension. The kit
is therefore itself a `'widget'` function: `withLiveActivityKit` concatenates
its source with each layout's and passes its result as the layout's third
argument, so nothing is imported inside the extension. Shared pieces return
modifier lists or single elements, never wrapper components or fragments
(the extension's JSX runtime is not guaranteed to support them), and each
activity keeps its own JSX tree and content. The names must equal
`LIVE_ACTIVITY_WIDGET_NAMES`. Each state
answers one question with one hero value; everything else is secondary.
Colors: waiting/upcoming = systemBlue, called = systemGreen (go), in room =
neutral gray; Always-On drops the accent fills. Lock Screen colors are
dynamic (`{ dynamic: { light, dark } }`, light green `#248A3D` for contrast)
because the layout's `environment.colorScheme` does not reliably match the
Lock Screen's appearance; the Dynamic Island is always dark. Following
Apple's HIG:

| Presentation | Queue | Staff activity |
| --- | --- | --- |
| Compact leading / trailing | `#4` / `~12m` (hourglass while the ETA is unknown); called: door / room (or the count-up when the room is unknown); in room: `person.2` / room | category symbol / countdown to the start; live: `42/180` (scanned / accredited, the denominator smaller and secondary; the bare count without one or past 7 characters) |
| Minimal | ring of the climb to the front with the position inside; called/in room: the phase symbol | live: ring of the scanned share of accredited people (the count without a denominator); upcoming: category symbol (20 pt) |
| Expanded | position / ETA (or "Estimating…"); called: door + called count-up / "Go to" + location; bottom: the room at full width (28 pt, trailing), challenge · +N more queues, stage track | upcoming: symbol / starts-in countdown, name, `hh:mm–hh:mm · location`; live: circular **Scan** / Scanned `42/180`, name + live state, ends-in, then scanned-share bar (elapsed time without a denominator) |
| Lock Screen | challenge … +N more queues; position leading (17 pt), ETA trailing (28 pt, accent); called: count-up leading, "Go to" over the room (green) trailing; stage track with labels | symbol + name and optional live state; context/ends-in leading, 28 pt countdown/Scanned `42/180` trailing; live puts circular **Scan** beside ends-in, with a full-width bar below |
| Watch Smart Stack / CarPlay (`bannerSmall`) | challenge · hero `#4`, line `~12 min`; called: "Go to" room + location; in room: room. Past 14 characters the hero takes two lines and the location gives way | name · countdown, or `42/180` + "Scanned"; no buttons |

Lock Screen banners keep the system's black card (design decision: it makes the activity stand out). The attendee and
deadline compact slots use the patched `compactCountdown="short"`: from one
hour `2h 40m` (both units, 12 pt, never just `2h`); under an hour,
a bold number over a small unit label (`41`/`min`, `<1`/`min` under a minute, then the bare seconds `30, 29, 28…` in the last half minute;
reminders never exceed an hour). Compact slots only cap their width
(`frame(maxWidth:)`, no ideal width or `fixedSize`), so each hugs its content
with no empty space beside the figure, the "Live" label or the count (#1171).

| Presentation | Attendee activity (H59) | Submission deadline (H19) | Accreditation desk (H22) |
| --- | --- | --- | --- |
| Compact leading / trailing | countdown to the start (one unit, 12 pt) / category symbol; live: "Live" (56 pt slot) / symbol (blue) | countdown in the phase hue (blue open, red closing, green submitted) / hourglass (open, blue), `exclamationmark.circle` (closing, red) or `checkmark.circle` (submitted, green) | `person.fill.checkmark` / accredited count |
| Minimal | category symbol (20 pt); live: symbol with a live dot | phase symbol (20 pt); submitted: the check | ring of accredited / eligible |
| Expanded | symbol / "Starts in" or "Ends in" countdown; bottom: name + live state, `hh:mm–hh:mm · place`, live elapsed-time bar | symbol / "Closes in" countdown (28 pt, hours long; small once submitted; red while closing, green once submitted); bottom: title + status, window bar (never the project name) | circular **Scan** / Accredited `412 /600`; bottom: title + closing time, secondary arrivals and inside, then share bar |
| Lock Screen | symbol + name and optional live state; time · place leading, 28 pt countdown trailing; live adds the elapsed-time bar | symbol + title; "Closes in" countdown (28 pt) leading; status in the header; window bar. Closing: the symbol, countdown, bar and "Not submitted" are red. Submitted: green "Submitted" leading, small "Closes in" time left trailing in the same row, then title, window bar | symbol + title … closing time; Last 10 min · Inside secondary (17 pt) leading, Accredited hero (28 pt) trailing; circular **Scan** beside secondary stats; full-width share bar |
| Watch / CarPlay | name · countdown (live: "Live" + "Ends in" time left) | title · countdown, with a "Not submitted" line (the one red element) only while closing; submitted: "Submitted" + time left | title · `412 /600` + "Accredited" |

## Watch (`.small` family)

`expo-widgets` registers
`supplementalActivityFamilies([.small, .medium])` on iOS 18+ and renders each
layout's `bannerSmall` when `@Environment(\.activityFamily)` is `.small`
(`environment.activityFamily` also reaches the layout); every other family uses
`banner`. All five kinds share one watch composition: a 13 pt glyph plus the
title in secondary, one 26 pt bold hero (the native `compactCountdown` timer,
which ticks without pushes and fits its width, or the count/room/"Submitted"),
and at most one 13 pt status line, all `lineLimit(1)` with
`minimumScaleFactor`, inside `dynamicTypeSize({ max: "xLarge" })`. The phase
accent tints the glyph only; Always-On drops it. Red appears once: the
closing deadline's "Not submitted" line (symbol and text). The timer uses the
system font, not rounded, because the countdown is the patched native view.

The attendee activity has no buttons (the whole surface opens the schedule
item). The deadline shows a status only when it is known: `submitted` is a
green check, a `draft` reads `labels.notSubmitted` (amber, red while closing)
and `null` (not in hackOS yet) shows nothing. The desk's end time is a clock
symbol and the time, because the contract has no label for it.

## Queue stage track

Three nodes (In line → Called → In room) and two
segments; completed parts take the phase color and the current node is
larger with a halo. Waiting is the long part of the journey, so the first
segment takes two thirds of the width: with no GeometryReader (and
`containerRelativeFrame` needing iOS 17), the row is built from three equally
flexible units, the first segment being two ProgressViews overlapped by 4 pt
and filled half by half. While waiting it fills with
`(queueTotal − position + 1) / (queueTotal + 1)` (#1 of 10 → 10/11, #10 of
10 → 1/11); once called the second segment fills with
`2 / (calledAhead + 3)` (⅔ when no team called earlier to the room is still
outside) and the room completes it. Without the counts (older server) only
the stage shows. The node labels repeat the same
units so each sits under its node. Staff meals/activities use `scanned / accredited` when a positive denominator
is available, otherwise elapsed time between `startsAt` and `endsAt`. Attendee
activities show elapsed time while live. Accreditation uses `accredited / eligible`.

## Margins, shapes and visual grammar

**Shared visual grammar.** All five kinds follow
[`design-mobile.md`](../design-mobile.md#live-activities-on-ios-966): identity row, secondary
context leading and a primary metric trailing, then optional progress/action.
Expanded islands retain identity/position leading and the primary value trailing,
with title/context before the footer. Titles are 17 pt semibold on the Lock Screen
and 15 pt expanded; primary values are 28 pt, secondary values 17 pt, captions
12 pt and context 13 pt. Upcoming sessions no longer compress the title beside
the countdown. Accreditation gives arrivals/occupancy less visual weight.

**Margins and shapes.** The Lock Screen uses one 14 pt margin on every edge
and stays within the 160 pt height (the live header is a single line for
that reason). The only filled control, **Scan**, is a 44 pt circle with a
20 pt NFC symbol and localized VoiceOver label. It sits beside the secondary
values on the Lock Screen and in the expanded leading slot, leaving a separate
full-width progress row. There are no tiles or cards
behind symbols. Fields and labels added after v1 (`calledAt`,
`queueTotal`, `calledAhead`, `accredited`, `labels.estimating` …) are optional:
an absent one hides its element; the widget never falls back to hardcoded
copy.

Numbers use `monospacedDigit` with numeric content transitions; countdowns,
the count-up since the call and the elapsed-time bar are SwiftUI timers, so
they tick without updates.

## Fitting the Dynamic Island (#966, #1171)

Every widget wraps its compact
leading, compact trailing and minimal views in hard width caps of 24, 56 and
36 pt (the queue's compact leading is 40 pt, so a three-digit position fits;
a live attendee activity's is 56 pt, so "Live"/"En curso" fits, keeping the
staff activity's 80 pt total) with a fixed Dynamic Type size (`dynamicTypeSize("large")`), so no
value, locale or text size can widen the island; text scales down
(`minimumScaleFactor(0.6)`) instead of truncating. The cap is
`frame(idealWidth: cap, maxWidth: cap)` under `fixedSize`: without the ideal width the content keeps its full width and spills past the island's edge (#1171). Expanded leading and trailing sit beside the TrueDepth camera
in regions the system sizes; anything there that refuses its proposal
(`fixedSize`) grows into the sensor housing. So the kit's `islandSide` wraps
both regions (8 pt off the curved corners, `minimumScaleFactor(0.6)`, fixed
type size) and nothing inside them, or inside a compact/minimal slot, is
`fixedSize`; numbers keep their full width only on the Lock Screen. Beside the
camera and in compact slots a ratio past seven characters (`1142/1380`) shows
only the count (`ratioParts`); the bar keeps the share. Fonts are fixed point
sizes (`Font.system(size:)`), so accessibility text sizes do not grow them.
The Lock Screen (also the banner on iPhones without a Dynamic Island) stays
within 160 pt: the called queue puts the location on the room's baseline and
the submitted deadline puts its time left in the hero row, instead of extra
rows. `test/live-activity-widgets.test.tsx` ("Dynamic Island safe areas")
asserts these structural rules; it cannot show pixels, so device screenshots
with two simultaneous activities remain the visual check.

### Countdown format

Every countdown surface uses `2h 34m` / `34m`
normally, colon notation in the last five minutes (`4:59`), then `48s` below a
minute (including `bannerSmall`). A value beside a unit never has a leading zero
(`1h 5m`, `9m`, `9s`): the fields are as wide as their digits, and zero padding
appears only in colon notation. Always-On uses the native `isLuminanceReduced`
environment to show minutes only (`4m`) or `<1m` below a minute; waking restores
the colon form, with no placeholder. `Text`'s
`compactCountdown` (`short` keeps only the leading unit, `12h`, `38m`, `45s`, and is what
the compact island slot uses so it fits the vertical island of a foldable; the other form names share the
precision policy;
`patches/@expo__ui@57.0.22.patch`) draws each number from a live
`Text(timerInterval:)`, clipped to its digits next to static `h`/`m`/`s`.
Monospaced digits keep the fields aligned. `ViewThatFits` fits the fixed-width
row at 100%, 88%, 76%, then 60%, without dropping relevant seconds.
**Decision:** only timer text ticks inside an activity (date-source and custom format styles render nothing, freeze or are redacted on iOS 26.5), so keep the timer-based rendering. The form is chosen when the activity
renders, and a stale date does not re-render it, so the props carry
`countdownUnderHour`, `countdownShortMinutes`, `countdownUnderTenMinutes`,
`countdownLastFiveMinutes`, `countdownLastMinute` and `countdownLastTenSeconds`:
they flip at each width boundary (every full hour and ten minutes after it, ten
minutes, five minutes, a minute, ten seconds), sending one update each through
the worker's normal hash path. The foreground app reconciles at every boundary
(`nextPhaseBoundary`). Until that update lands the old width remains: the
timer can briefly read `h 59m` at the hour, or `09s` at ten seconds. Taps open the props' `url` (passed as the
activity's static URL); the API must send the same `attributes.url` on
push-to-start. APNs props reach the layouts directly, so a props version
other than `1` renders only the title. Room and activity names truncate;
only numbers keep their full width. `test/live-activity-widgets.test.tsx`
evaluates the serialized layouts with nothing but `@expo/ui/swift-ui` in
scope and covers the track fill, the staff `scanned/accredited` ratio, the old-server
(v1 labels) fallbacks and, for the newer kinds, every phase, missing labels,
the deadline's unknown status and the desk's missing estimate.

## Ordering (iOS)

ActivityKit orders an app's activities (Dynamic Island,
Lock Screen) by each one's `relevanceScore`, and with equal scores by start
time. Every local start and update replaces the activity's whole content, so
`host.ios.ts` passes `relevanceForRank(rank)` (`100 − 10 × rank`, the same
value the API sends as APNs `relevance-score`) on each of them, through the
`patches/expo-widgets@57.0.23.patch` extra argument (expo-widgets has no relevance parameter of its own). A
rank change alone changes the props signature, so it re-applies the score.

## Orchestration (`lib/live-activities/`)

- `store.ts` — the install id (`deviceId`, created once in SecureStore), the
opt-out flag and the reconcile memory, shared with Android's headless task.
- `sync.ts` — `PUT /api/me/live-activities/device` after sign-in, on language
change and when iOS rotates the push-to-start token (iOS 17.2+); on Android
it sends the Expo push token instead (permission is still prompted by
`lib/push.ts`). `reconcileLiveActivities` reads `GET /api/me/live-activities`
(with `?deviceId=`, so the server applies this device's `maxConcurrent`
cut and rank hysteresis) and applies it; every running iOS activity, including ones APNs started,
is registered through `PUT …/sessions` right away and again with its per-activity token
once iOS has one. The early registration keeps the worker from push-starting a duplicate
of an activity the app just started. Local iOS starts and updates carry the server's
`stale-date` (queue: 30 min ahead; others: the item's end), so an activity the app can no
longer refresh shows as outdated. On launch and on every foreground (not on events or
timers), the reconcile first calls `POST …/dismissals/reopen` and then applies the read
without keeping, inferring or reporting dismissals: whatever the person swiped away comes
back while it is still relevant. If the API call fails, dismissals are kept. A failed device
registration (offline sign-in, opt-out) is retried before the next
reconcile. A read that was in flight across sign-out/sign-in, or that a
newer read overtook, is discarded instead of applied. A 404 (an API without
the module) silences the orchestration until the next sign-in or language
change.
- `model.ts` `desiredActivities` — reads every kind (the newer fields are
optional for older servers), orders by `rank` (0 first, unranked last) and
never keeps more than `maxConcurrent` even if the server sent more.
`planReconcile` — one surface per (kind, subject): start missing
ones (the queue only while `judgingWindowOpen`), update changed props
(ignoring `updatedAt`), end duplicates and dropped subjects (iOS keeps the
final state 30 seconds). A dismissed surface is not restarted until its
phase changes (called, live), and `DELETE …/sessions` with the dismissed
phase stops remote restarts. On iOS, a surface that vanished while the
server still lists it counts as dismissed. On Android only the
notification's delete intent counts (see [Android Live Updates](./live-updates-android.md)): one
that vanished for another reason (force-stop, reboot) is simply posted
again. Unreported dismissals stay in `store.ts` (`unreportedDismissals`)
until the API accepts the `DELETE`, so one recorded headlessly or offline
is reported on a later foreground sync. Android also remembers the rendering the
surfaces were posted with (`renderMode`: promoted or card); when it changes,
for example after the person turns Live updates back on, every surface is
posted again so it becomes a promoted Live Update without waiting for a
state change. iOS cannot
read a push-started activity's props, so an unidentified `StaffActivity` or
`AttendeeActivity` is adopted by an unmatched subject of its kind and
immediately updated (`host.ios.ts` remembers id → subject; the queue,
deadline and desk have a single subject each).
- `use-live-activities.ts` (mounted in `app/_layout.tsx`) reconciles on sign-in and
foreground (both bring dismissed activities back), the personal queue events, the next start/end boundary (staff
and attendee activities, the deadline, the desk window) and every minute
while a staff counter or the accreditation desk is live. A received or
tapped queue or schedule push notification (`push-refresh.ts`,
`isLiveActivityPushCategory`: `queue`, `schedule:<id>`) also triggers a
reconcile, debounced together with the SSE events (a call sends both), so
the activity catches up even when its APNs update is late or cannot be
delivered yet (a push-started activity before the app reported its token).
Sign-out ends every surface and sends
`enabled: false` with the session that registered the device; `signOut()`
revokes that session only after this cleanup settles (or after 4 s), since
`notifySignOut()` returns a promise for asynchronous listeners. Sign-out
and opt-out also remove iOS activities that already ended but still show
their final state on the Lock Screen (`dismissEnded`), which
`getInstances()` no longer lists, so a previous account's "Go to Room B"
does not stay up for its 30-second dismissal window.
- `background-task.ts` — Android data pushes (`AndroidLiveUpdateMessage`) go
through an `expo-task-manager` notification task defined in the entry file
`index.ts` (before `expo-router/entry`), and through the foreground received
listener; both render through the same `applyAndroidLiveUpdate`. On iOS the
same task runs `reconcileLiveActivities` for a queue or schedule push
received while the app is in the background: the API sends those
`_contentAvailable` and the app declares the `remote-notification`
background mode (`expo-notifications` plugin,
`enableBackgroundRemoteNotifications`). iOS does not wake a force-quit app,
throttles background wakes, and does not let a backgrounded app start a new
activity (only update or end one); those cases wait for APNs or the next
foreground reconcile.
- The activity scanner bumps the live counter right after a first-time scan.

## Deep links

`hackos://queue` resolves to the participant queue tab.
`hackos://scan?activity=<id>` (activity tap and Scan) is rewritten by
`app/+native-intent.tsx` to `/activities/<id>`, the activity scanner bound to
that activity, ready for an explicit NFC start or camera fallback (R008).
`hackos://schedule/<id>` (attendee activity) opens `app/schedule/[id].tsx`
and `hackos://scan` (accreditation tap and Scan) the scanner tab, both
unchanged. `hackos://project` (deadline, no project id) is mapped to `/queue`, the participant's My queue tab, which lists the team's
projects; the deadline goes to `queue:status` holders, who always have it.

## Opt-out and per-kind order

Notifications settings has a Live Activities (iOS) / Live
updates (Android) switch: off ends every surface immediately and registers the
device with `enabled: false`.

The switch row's label side (detail
"n of m on", chevron) opens Notifications → Live Activities
(`app/others/notification-settings/live-activities.tsx`,
`components/live-activity-kinds-screen.tsx`): one row per kind the account
receives (`GET /api/me/live-activities/preferences`, in the person's order;
kinds the account is not entitled to are not listed), labeled with the
`liveActivityKind*` mobile copy keys, each with its switch and a drag handle.
Dragging a handle (gesture-handler `Pan` + Reanimated, fixed-height slots,
scroll disabled while dragging) sets the person's priority: the top kinds
take the device's few slots first when several apply. VoiceOver users get
Move up / Move down custom actions on the handle, whose value is the
position ("2 of 3"). "Reset to default order" appears only for a customized
order (`customOrder`) and sends `order: null`. Toggles and reorders are
optimistic (`lib/live-activities/use-live-activity-kinds.ts`), send only the
change (`PUT` with `kinds` or `order`), then run `reconcileLiveActivities()`
so this device follows at once; a failed save restores the previous state.
Both are per account, so the worker applies them on every device.
**Decision:** the device switch stays the only master; the detail screen is
reachable only while it is on, because nothing shows on this device then and
the rows would be inert.

## Development samples

Debug builds only: opening
`hackos://dev/live-activity?sample=<queue-waiting|queue-estimating|queue-called|queue-in-room|staff-upcoming|staff-live|staff-live-other|attendee-upcoming|attendee-live|deadline-open|deadline-open-unknown|deadline-closing|deadline-last-seconds|deadline-submitted|accreditation|all|end>`
(for example `xcrun simctl openurl booted …`; any scheme works, and
`com.hackudc.os.debug://dev/…` avoids opening another installed hackOS build,
which would overwrite the App Group's shared Live Activity layouts) renders sample states without a
backend: waiting #4 of a start of 9 with a 12 min ETA, the same with an
unknown ETA, called 2 minutes ago, in room, an upcoming meal, a live meal
(142 of 180 accredited scanned), a live non-meal activity, an
upcoming and a running workshop, the deadline open with a draft or an
unknown status, closing and submitted, and the desk at 412 of 600. The
`-long` samples are the layout worst cases (long names and places, two-digit
hours, four-digit counts): `queue-waiting-long`, `queue-called-long`,
`staff-upcoming-long`, `staff-live-long`, `attendee-upcoming-long`,
`attendee-live-long`, `deadline-open-long`, `deadline-closing-long`,
`deadline-submitted-long` and `accreditation-long`. The handler is required behind `__DEV__` in `+native-intent.tsx`, so
release bundles drop it.
