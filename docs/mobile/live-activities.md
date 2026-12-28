# Live Activities and Live Updates (#966)

System surfaces for time-bound moments: the participant's nearest judging
queue (H38); for `activity:scan` holders, an upcoming or live meal /
scannable activity (H25/H26); a schedule item organizers opted in for its
audience (H59); the submission deadline (H19/H20); and the accreditation desk
during the arrival rush (H22/H24). The API computes every state, sends background
updates (APNs ActivityKit pushes on iOS, data-only Expo pushes on Android) and
documents the contract in [`live-activities.md`](../features/live-activities.md); the
app renders the pre-localized props of `@hackos/shared/live-activities`.

At an upcoming staff or attendee activity's start the widget switches to its
live layout by itself: the state's `staleDate` is the start, and the layouts read
`environment.isStale` as live. See [live-activities.md](../features/live-activities.md)
(`stale-date`).

Server contract: [`live-activities.md`](../features/live-activities.md). Android poster: [live-updates](./live-updates-android.md).

## iOS surfaces

`widgets/queue-activity.tsx`
(`QueueActivity`), `widgets/staff-activity.tsx` (`StaffActivity`),
`widgets/attendee-activity.tsx` (`AttendeeActivity`),
`widgets/deadline-activity.tsx` (`DeadlineActivity`) and
`widgets/accreditation-activity.tsx` (`AccreditationActivity`) are
`'widget'` layouts serialized into the `ExpoWidgetsTarget` extension, so they
use only `@expo/ui/swift-ui` and declare every helper and color inside the
function. Never write a regex literal in a layout: serialization drops its backslashes;
`test/widget-serialization.test.ts` enforces it (#1171).

Pieces every kind repeats live in `widgets/live-activity-kit.tsx` (#1134): the
island slots, `sentenceCard`, `eventLayout` (an activity as its audience sees it),
`scoreLayout` (the count for whoever scans), `watchCard`, the countdown and its words
(`around`, `countdownLine`), the bars, the two palettes (`island`, `lock`) and the
`fallback` shown for an unknown props version. `ExpoWidgets` serializes each `'widget'`
function on its own into `ExpoWidgets.bundle`, so a module import (or a
helper declared outside the function) does not exist in the extension. The kit
is therefore itself a `'widget'` function: `withLiveActivityKit` concatenates
its source with each layout's and passes its result as the layout's third
argument, so nothing is imported inside the extension. The names must equal
`LIVE_ACTIVITY_WIDGET_NAMES`.

Each state says one thing in large and repeats none of it. Two shapes cover the five kinds:

- **A sentence** (queue, attendee activity, deadline): a small line, the big one, a line of
  detail and at most one bar.
- **A scoreboard** (an activity or the accreditation desk, for whoever scans): the count in its
  ring, what it counts, the time left, and the round **Scan**.

| Lock Screen and expanded island | Small line | Big line | Detail | Bar |
| --- | --- | --- | --- | --- |
| Queue, waiting (H38) | challenge, and `labels.moreQueues` at the end | "3 teams ahead of you" (`labels.ahead`), "You're next" | "About 12 min", "Estimating…", "Very soon", "More than 3 h" | place in line |
| Queue, called | challenge, and how long ago | "Go to A2.1"; once the judges let the team in, "Go into A2.1" | the location and what to do at the door | none |
| Queue, in the room | challenge | "You're presenting" | the room | none |
| Activity before it starts (H25, H59) | place and start time | the name | "Starts in 17 min" | none |
| Attendee activity, live | place and start time | the name | "Ends in 40 min" | time elapsed |
| Deadline (H19) | "Project submission" | "2 h 40 min left"; red in the closing window | "Still a draft" in amber, only when it is known | hacking period elapsed |
| Deadline, submitted | "Project submission" | "Submitted", green | "Closes in 2 h 40 min" | none |

| Scoreboard | Ring | Lines | Action |
| --- | --- | --- | --- |
| Activity from its start, for whoever can scan it (H25) | scanned out of `accredited`; no progress without it; around the category symbol until the first count arrives | name, "of 180 people" (or "Scanned"), "52 min left" | **Scan** |
| Accreditation desk (H22, H24) | accredited out of `eligible` | "Accreditation", "of 1600 people", "1 h 20 min left" | **Scan** |

- **Whoever can scan an activity sees the attendees' card until it starts**, from the same
  `eventLayout`, so the two never drift apart.
- **Called** paints the whole Lock Screen card green (`activityBackgroundTint`, white at 5.4:1).
  What to do at the door (`labels.door`) comes only while it is true: the server drops it when the
  team is told to enter (H31), and the widget drops it once the state is stale.
- **A called room is never cut** (#1885). Nothing goes beside the camera but a symbol, a ring or
  Scan; the room has the full width of the bottom region, and past 24 characters the headline takes
  two lines at 21 pt.
- Always-On drops every accent, including the green card.
- Lock Screen colors are dynamic (`{ dynamic: { light, dark } }`) because the layout's
  `environment.colorScheme` does not reliably match the Lock Screen's appearance; the Dynamic
  Island is always dark. The card keeps the system's own background, except when called.

| Compact island | Leading: what it is | Trailing: the figure |
| --- | --- | --- |
| Queue, waiting | place in line ("4th", `labels.place`); the people symbol without an estimate | `12` over `min`, "1 h 10 min" on one line, `>3` over `h`; the place without an estimate |
| Queue, called or in the room | open door, or people | the room, shortened past nine characters to a code that matches the door ("Aula Magna 3.0" is "AM3.0") |
| Activity before it starts, deadline, attendee activity | category or submission symbol | time to the start or left: `17` over `min`, "2 h 40 min" on one line |
| Scoreboard | category or desk symbol | `142/180`; the count alone past seven characters; the time left until there is a count |

The minimal island shows the same symbol, or the ring where the state has a share.

## Watch (`.small` family)

`expo-widgets` registers `supplementalActivityFamilies([.small, .medium])` on iOS 18+ and
renders each layout's `bannerSmall` when `@Environment(\.activityFamily)` is `.small`; every
other family uses `banner`. The watch says less and larger than the phone, with no button:

| State | Left | Right |
| --- | --- | --- |
| Queue, waiting | teams ahead (17 pt bold, two lines), challenge (14 pt) | the wait in blue: `12` (34 pt) over `min`, or `1 h` over `10 min` (23 pt) |
| Queue, waiting with no figure to show | teams ahead, "Estimating…" or "Very soon" in blue, challenge | nothing: the words get the whole width |
| Queue, called, on green | "Go to", the room (36 pt; 26 pt past six characters; two lines at 19 pt past ten, without the location), the location | open door |
| Queue, in the room | "You're presenting" (13 pt), the room, the location | nothing: the sentence gets the whole width |
| Deadline | "Submission", "Draft" in amber or "Submitted" in green, time left | ring of the hacking period elapsed |
| Activity before it starts | name, place, "In 17 min" (only the time from an hour up) | empty ring |
| Attendee activity, live | name, place, time left | ring of the time elapsed |
| Scoreboard | name, "142 of 180", time left | ring of the people counted |

All but the queue share `watchCard`: a 17 pt title, a 15 pt line, an 18 pt time and a 52 pt ring
around the symbol. The name is on one line: it shrinks to 60% before it is cut, and it is cut before the
time is.

The ring of a period ticks on its own (`ProgressView(timerInterval:)`). SwiftUI writes the elapsed
time inside a circular one, and `labelsHidden` does not remove it: `patches/@expo__ui@57.0.22.patch`
gives it an empty value label.

## Progress

- Queue: `(queueTotal − position + 1) / (queueTotal + 1)` (#1 of 10 is 10/11, #10 of 10 is 1/11), so
  the bar is never empty or full. No bar without the counts or once called.
- Attendee activity and deadline: a bar the system fills on its own between two instants.
- Scoreboard: `scanned / accredited` or `accredited / eligible`.

## Optional fields

The app and the API ship apart. Every field and label added after v1 (`calledAt`, `queueTotal`,
`accredited`, `labels.ahead`, `labels.timeLeft`, `labels.ofPeople` …) is optional: an absent one hides
its element or falls back to what older servers send ("Ends in 52 min", "Position #4"), and the widget
never falls back to hardcoded copy. The server still sends what older builds read (`calledAhead`,
`recentArrivals`, `inside`, the stage labels), although nothing here draws it.

## Fitting the Dynamic Island (#966, #1171)

Every widget wraps its compact leading, compact trailing and minimal views in width caps of 40, 68
and 36 pt with a fixed Dynamic Type size (`dynamicTypeSize("large")`), so no value, locale or text
size can widen the island; text scales down (`minimumScaleFactor(0.6)`) instead of truncating. The
caps only limit (`frame(maxWidth:)`, no ideal width or `fixedSize`), so a slot is as wide as its
content (HIG: as narrow as possible, snug against the camera). 68 pt holds the longest countdown,
"14 h 22 min". Expanded leading and trailing sit beside the TrueDepth camera
in regions the system sizes; anything there that refuses its proposal
(`fixedSize`) grows into the sensor housing. So the kit's `islandSide` wraps
both regions (8 pt off the curved corners, `minimumScaleFactor(0.6)`, fixed
type size) and nothing inside them, or inside a compact/minimal slot, is
`fixedSize`. Fonts are fixed point sizes (`Font.system(size:)`), so accessibility text sizes do not
grow them. The Lock Screen (also the banner on iPhones without a Dynamic Island) stays
within 160 pt, and so does the expanded island: a live activity with a two-line name gives up the space
around its bar and its symbol, or iOS would shrink the name. `test/live-activity-widgets.test.tsx` ("Dynamic Island safe areas")
asserts these structural rules; it cannot show pixels, so device screenshots
with two simultaneous activities remain the visual check.

### Countdown format

Times read "2 h 40 min", "52 min" and "14 h 22 min": a sixth of an em before the unit, twice that between
hours and minutes, one size and weight, "min" and never "m". They are blue (red in the closing window,
no accent in Always-On); the words around them keep their own color. The last five minutes use colon
notation (`4:05`), then `48 s` below a minute. A value beside a unit never has a leading zero
(`1 h 5 min`, `9 min`, `9 s`): the fields are as wide as their digits, and zero padding
appears only in colon notation. Always-On shows minutes only (`4 min`, `<1 min`), through the native
`isLuminanceReduced` environment; waking restores the colon form, with no placeholder.

`Text`'s `compactCountdown` (`patches/@expo__ui@57.0.22.patch`) draws each number from a live
`Text(timerInterval:)`, clipped to its digits next to a static unit. `short` is the compact
island's form: under an hour the number goes over its unit (`17` over `min`, `<1` over `min`, and `19`
over `s` in the last half minute); from an hour up both units stay on one line. The stack keeps 3 pt from
the edge, or the island's rounded corner cuts the unit.
A timer has no way to show one of its fields alone, so each is a window over the whole one. Before a lone
digit the timer hides a zero (`1:04:00`): those digits are drawn further apart, or rounding to the pixel
would show the side of that zero. Monospaced digits keep the fields aligned, and `ViewThatFits` fits the row at 100%, 88%, 76%, then
60%, without dropping a unit.

What does not tick (the queue's estimate, the chips, the account and event timers of the apps) comes from
`@hackos/shared/duration`; `pnpm check:copy` fails on a unit glued to its number or on "m" for minutes.

**Decision:** only timer text ticks inside an activity (date-source and custom format styles render nothing, freeze or are redacted on iOS 26.5), so keep the timer-based rendering. The form is chosen when the activity
renders, and a stale date does not re-render it, so the props carry
`countdownUnderHour`, `countdownShortMinutes`, `countdownUnderTenMinutes`,
`countdownLastFiveMinutes`, `countdownLastMinute` and `countdownLastTenSeconds`:
they flip at each width boundary (every full hour and ten minutes after it, ten
minutes, five minutes, a minute, ten seconds), sending one update each through
the worker's normal hash path. The foreground app reconciles at every boundary
(`nextPhaseBoundary`). Until that update lands the old width remains: the
timer can briefly read `h 59 min` at the hour, or `09 s` at ten seconds. Taps open the props' `url` (passed as the
activity's static URL); the API must send the same `attributes.url` on
push-to-start. APNs props reach the layouts directly, so a props version
other than `1` renders only the title. `test/live-activity-widgets.test.tsx`
evaluates the serialized layouts with nothing but `@expo/ui/swift-ui` in
scope and covers every kind and phase, older servers' labels and the watch.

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
(ignoring `updatedAt`), end duplicates and dropped subjects, which leave
the Lock Screen at once. A dismissed surface is not restarted until its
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
does not stay up.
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
