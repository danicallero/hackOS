# Live Activities on the phone (#966)

How the app draws Live Activities on iOS and keeps them in step with the server on both platforms. Which kinds exist,
who gets them and how the server sends them is in [features/live-activities.md](../features/live-activities.md). The
Android drawing is in [live-updates-android.md](./live-updates-android.md), and the design rules in
[design/mobile.md](../design/mobile.md#live-activities-on-ios-966).

- [iOS surfaces](#ios-surfaces)
- [Watch](#watch-small-family)
- [Writing a layout](#writing-a-layout)
- [Fitting the island](#fitting-the-island-966-1171)
- [Countdowns](#countdowns)
- [Keeping them current](#keeping-them-current)
- [Settings](#settings)
- [Samples](#samples)

## iOS surfaces

Two shapes cover the five kinds. Whoever can scan an activity sees the attendees' card until it starts, from the same
`eventLayout`.

**A sentence**, on the Lock Screen and in the expanded island:

| State | Small line | Big line | Detail | Bar |
| --- | --- | --- | --- | --- |
| Queue, waiting (H38) | Challenge, and how many more queues | "3 teams ahead of you" | "About 12 min", "Estimating…", "Very soon" or "More than 3 h" | Place in the queue |
| Queue, called | Challenge, and how long ago | "Go to A2.1", then "Go into A2.1" | Location and what to do at the door | |
| Queue, in the room | Challenge | "You're presenting" | Room | |
| Activity before it starts (H25, H59) | Place and start time | Name | "Starts in 17 min" | |
| Activity started, for attendees | Place and start time | Name | "Ends in 40 min" | Time elapsed |
| Deadline (H19) | "Project submission" | "2 h 40 min left", red when closing | "Still a draft", only when known | Hacking elapsed |
| Deadline, submitted | "Project submission" | "Submitted" | "Closes in 2 h 40 min" | |

**A scoreboard**, for whoever scans:

| State | Ring | Lines |
| --- | --- | --- |
| Activity started (H25) | Scanned out of accredited. Empty, with the symbol, until the first count | Name, "of 180 people", "52 min left" |
| Accreditation (H22, H24) | Accredited out of eligible | "Accreditation", "of 1600 people", "1 h 20 min left" |

- The queue's bar is `(queueTotal − position + 1) / (queueTotal + 1)`, so it is never empty or full.
- A called team's card is green and keeps white text at 5.4:1. The line about the door disappears when the state is
  stale (H31).
- A room's name over 24 characters takes two smaller lines, and is never cut (#1885).
- Lock Screen colours are dynamic (`{ dynamic: { light, dark } }`), because `environment.colorScheme` does not always
  match the Lock Screen. The island is always dark.

**The compact island** has the symbol on the left and the figure on the right:

| State | Left | Right |
| --- | --- | --- |
| Queue, waiting | The place ("4th"); the symbol without an estimate | `12` over `min`, "1 h 10 min", `>3` over `h`; the place without an estimate |
| Queue, called or in the room | Door, or people | The room. Over nine characters it becomes a code that matches the door: "Aula Magna 3.0" is "AM3.0" |
| Activity, deadline | Symbol | Time to the start or time left |
| Scoreboard | Symbol | `142/180`; the count alone over seven characters; the time left without a count |

The minimal island shows the symbol, or the ring when there is a share.

## Watch (small family)

iOS 18 and later draw `bannerSmall` on the watch. It says less, larger and with no button.

| State | Left | Right |
| --- | --- | --- |
| Queue, waiting | Teams ahead, challenge | The wait as a figure. When it is told in words, they take the whole width |
| Queue, called | "Go to", the room, the location | Door |
| Queue, in the room | "You're presenting", the room, the location | Nothing |
| The rest | Title, one line, the time | A 52 pt ring around the symbol: time elapsed, or people counted |

A long room loses size first and the location next. SwiftUI writes the elapsed time inside a circular progress, and our
patch of `@expo/ui` gives it an empty label.

## Writing a layout

`expo-widgets` turns each `'widget'` function into text and runs it in the extension, alone.

- Use only `@expo/ui/swift-ui` names, and declare every helper and colour inside the function. An import does not exist
  there. `withLiveActivityKit` joins the shared kit (`widgets/live-activity-kit.tsx`) to each layout for that reason.
- Never write a regular expression literal: its backslashes are lost (#1171).
- The registered names must be those of `LIVE_ACTIVITY_WIDGET_NAMES`.
- Props come from APNs directly. A `v` other than 1 draws only the title. Every field added after version 1 is optional:
  without it the element is hidden or an older text is used, never a text written in the layout.

## Fitting the island (#966, #1171)

- Compact and minimal views have width limits of 40, 68 and 36 pt and a fixed text size. The limits only cap, so a view
  is as wide as its content, and text shrinks to 60% before it is cut.
- The expanded sides stand beside the camera, in a region the system sizes. Nothing there can be `fixedSize`, or it
  grows into the sensors. `islandSide` handles it.
- The Lock Screen card and the expanded island fit in 160 pt. A started activity with a name of two lines gives up the
  space around its bar, or iOS would shrink the name.

Tests check these rules but show no pixels: look at a device with two activities open.

## Countdowns

Only timer text ticks inside an activity. Date-relative and custom formats draw nothing, freeze or are hidden (checked on
iOS 26.5), so keep the timers. `compactCountdown`, in our patch of `@expo/ui`, draws each number from a timer, cut to its
digits, beside a fixed unit.

- No leading zeros: `1 h 5 min`, `9 min`, `9 s`. The last five minutes use `4:05` and the last one `48 s`. Always-On
  shows minutes only.
- `short` is the compact form: under an hour the number goes over its unit.
- The format is chosen when the activity is drawn, and time alone does not draw it again. The `countdown*` flags of the
  props change at each limit (an hour, ten minutes, five, one, ten seconds), so the server sends an update then and the
  open app refreshes (`nextPhaseBoundary`). Until it arrives the old width stays, and the time can read `09 s` for a
  moment.

Times that do not tick use `@hackos/shared/duration`. `pnpm check:copy` rejects "m" for minutes and a unit stuck to its
number.

## Keeping them current

`lib/live-activities/` reads `GET /api/me/live-activities` and makes the phone match it.

**When it reads:** on sign-in, each time the app comes to the front, on the person's queue events, at the next start, end
or format change, every minute while a counter is on screen, and on a queue or schedule push. A first-time scan raises
the counter at once.

**What it does** (`planReconcile`): one activity per kind and subject. It starts the missing ones, updates those that
changed, and ends duplicates and those the server no longer lists. It never shows more than the device's limit.

- **Registering.** `PUT /api/me/live-activities/device` sends the device after signing in, after a change of language and
  when iOS changes the push-to-start token (iOS 17.2 or later); Android sends its Expo push token. Each running activity
  is registered at once and again when iOS gives it a token, so the server does not start a duplicate.
- **Removed by the person.** The activity does not come back until its phase changes. On iOS, one that disappeared while
  the server still lists it counts as removed; on Android only the notification's delete event does. A removal that could
  not be sent is kept and sent later. Opening the app brings back what is still relevant (`POST …/dismissals/reopen`).
- **Started by a push.** iOS does not let the app read those props, so an unknown one is adopted by a listed subject of
  its kind and updated at once.
- **Order.** Each start and update passes `relevanceForRank(rank)`, through our patch of `expo-widgets`.
- **Late answers.** A read that crosses a sign-out, or that a newer one overtook, is thrown away. A 404 stops everything
  until the next sign-in.
- **Signing out** ends every activity, also the ended ones still on the Lock Screen, and disables the device. The session
  is revoked after that, or after 4 seconds.
- **In the background** a task defined in `index.ts` draws Android's data pushes and, on iOS, reads the state again after
  a queue or schedule push. iOS lets a background app update or end an activity, not start one, and does not wake an app
  the person closed.

**Links:**

| Link | Opens |
| --- | --- |
| `hackos://queue`, `hackos://project` | My queue |
| `hackos://scan?activity=<id>` | The activity's scanner, waiting for a deliberate start of the reader (R008) |
| `hackos://scan` | The scanner |
| `hackos://schedule/<id>` | The activity |

## Settings

Notifications has one switch per device: off ends every activity and disables the device. While it is on, its row opens
the kinds this person receives, each with a switch and a handle to order them. The first kinds take the device's places.
Screen readers get Move up and Move down. Those choices belong to the account and apply on all its devices. That page
cannot be opened with the switch off, because its rows would do nothing.

## Samples

Debug builds can show any state without a server:

```sh
xcrun simctl openurl booted 'com.hackudc.os.debug://dev/live-activity?sample=queue-waiting'
adb shell am start -a android.intent.action.VIEW \
  -d 'hackos://dev/live-activity?sample=queue-waiting' com.hackudc.os.debug
```

The names are in `lib/live-activities/dev-samples.ts`. Add `-es` or `-gl` for the language; `-long` samples are the worst
cases, `-starting` ones begin by themselves after a minute, `all` shows two at once and `end` removes them. Use the debug
scheme on a phone that also has the published app, which would otherwise open the link and overwrite the shared layouts.
