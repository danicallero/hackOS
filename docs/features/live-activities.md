# Live Activities and Live Updates (#966)

What the phone shows outside the app during the event: ActivityKit Live Activities on iOS (island, Lock Screen, watch)
and ongoing notifications on Android. This document says which kinds exist, who receives them and how the server
keeps them current. How they are drawn is in [mobile, Live Activities](../mobile/live-activities.md) and
[mobile, Android Live Updates](../mobile/live-updates-android.md).

- `packages/shared/src/live-activities.ts` is the contract: the data of each kind and every sentence, in three
  languages.
- `apps/api/src/modules/live-activities/` works out what each person should see (`candidates.ts`) and sends it
  (`worker.ts`). `GET /api/me/live-activities` uses the same code, so a refresh in the app and a push never disagree.

## Kinds

| Kind (default order) | Who, besides [the roles chosen](#settings) | When | Opens |
|---|---|---|---|
| `activity` (H25, H26) | `activity:scan` | From the lead time before a meal or an activity with scanning until it ends | The scanner on that activity |
| `queue` (H38) | Whoever has a team in a queue | During the judging hours | My queue |
| `attendee_activity` (H59) | The audience of a schedule item marked for it | From the lead time until it ends | The item |
| `accreditation` (H22, H24) | `accredit:scan` | Around the arrivals | The scanner |
| `deadline` (H19, H20) | `queue:status` and access to the event | During the hacking, until submissions close | `hackos://project`, which the app sends to My queue |

`*` counts as any capability. Once the current edition is closed there are none, and the open ones end.

### Queue (H38)

- **Without a start time of the judging there is no activity.** The queue itself treats an empty start as open; a surface
  outside the app must not appear before the judging is planned.
- A person has one, for their nearest queue: in the room first, then called, then the one with fewest turns ahead
  (`queueStep`). The rest are only counted. `presenting` and `completed` are over for the team.
- The room is only sent once the team is called (H29).
- When the judges ask the team in (H31), the phase stays `called` and only the words change: "Go to" becomes "Go into",
  and "Wait at the door" goes away.
- The estimate travels in every push but its change alone sends none, because it falls every minute.
  `liveStateHash` compares the turns ahead in its place.
- The bar uses `queueTotal`: every team of the queue, also those already judged.

### Activities (H25, H26, H59)

- Scannable is the same rule as in the scanner: meals, and activities with `requires_scan`.
- Everyone with `activity:scan` receives every one of them. The owners of a schedule item prepare it; they are not who
  scans at it.
- **One card for each schedule item.** Whoever gets the scanner's card does not get the attendees' one. Both look the same until
  it starts.
- The count is people scanned out of people accredited. Test operators count test accounts, and the real ones real accounts
  (H54).
- `liveActivityAudience` marks an item for its attendees. It follows the visibility and audience of the schedule. Staff
  do not receive every item because of their capabilities, as they do in the schedule.

### Submission deadline (H19, H20)

- It covers the whole hacking, because people expect the countdown while they hack. Only without a hacking start does it
  use a lead time before the deadline.
- It says submitted when all the person's projects are, and draft when one is not. **Without a project it says nothing**: it is
  unknown, never "not submitted".
- With a draft, the last minutes turn urgent (`closing`) and alert once.

### Accreditation (H22, H24)

The event has no check-in hours, so the window comes from its dates: from the lead before the event starts until the tail after the
hacking starts. The count is people with a badge out of people with access, the same as in the scanner.

## Settings

Event settings, Notifications (`event:manage`, audited):

| Setting | Default | Range |
|---|---|---|
| How many at once on a device | 2 | 1 to 5 |
| Lead time of activities | 15 min (`LIVE_ACTIVITY_LEAD_MINUTES`) | 0 to 240 |
| Deadline: lead without a hacking start | 180 min (`LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES`) | 15 to 1440 |
| Deadline: when it turns urgent | 15 min | 1 to 240 |
| Accreditation: before and after | 60 min each (`LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES`, `_TAIL_MINUTES`) | 0 to 1440 |
| Each kind: on or off, its order and its roles | All on | |

- The times and the number belong to an edition. The kinds, their order and their roles are shared by all.
- A time equal to its default is stored as empty, so it follows the default if that changes.
- **Roles choose an audience and grant nothing** (H8): the capability or the data of the table above is always needed too. Without
  roles nobody receives the kind, and a new role is in none until someone ticks it.

Each person can turn the device off, turn off a kind and change their own order of kinds. Kinds and order are stored by account, so
they follow a reinstall. Only what differs from the organisers is stored, so whoever changed nothing follows them.

### Which ones a device shows

The candidates are sorted by the person's order, or the organisers', and then by start time. The device shows the first ones up to the limit.

- One already open goes before a new one of the same kind, so two activities do not keep swapping. A more important kind does take
  the place of a lesser one, which comes back when there is room.
- One the person removed takes no place. It returns when its phase changes (from waiting to called) or when they open the app.
- `rank` says the order to the device. **The app must send the score of `relevanceForRank` on every local start and update**: ActivityKit
  replaces the whole content, and without a score the oldest activity leads the island.
- This orders only the activities of hackOS. Between apps the system decides.

## How it stays current

The app reads `GET /api/me/live-activities` when it opens and applies it. In the background, the `live-activities` worker compares what each device
should show with what it was last sent (`live_activity_sessions`) every 20 seconds.

| What the device has | The worker |
|---|---|
| Nothing, or one that ended | Starts it |
| Open, and something visible changed | Updates it |
| Open for 7 h 45 min on iOS | Ends it and starts it again, because ActivityKit ends them at 8 hours |
| Removed by the person, same phase | Nothing |
| Removed by the person, another phase | Starts it: it is new information |
| Open, and it no longer applies | Ends it, and it leaves the Lock Screen at once |

A queue without changes is sent again every 15 minutes, so that its `stale-date` (30 minutes) does not grey it out.

### Latency

| Step | Time |
|---|---|
| A change in a queue, the judging hours, the schedule, the dates of the event or these settings | 2 seconds: `requestLiveActivitySync` asks for an early run |
| Any other change (counts, submission state) | Up to 20 seconds |
| Counts of the same phase | One push every 30 seconds for each activity. Queue changes, phase changes, moved or renamed items and countdown formats do not wait |
| A start, an end or a new countdown format (an hour, ten minutes, five, one…) | On time: the worker schedules a run for that instant |
| Updating or ending on iOS | Needs the token of that activity, which only the app can report. One started by push cannot be updated until the app runs |

The start of an activity does not depend on a push: its `stale-date` is the start, iOS draws it again at that moment, and a stale
state that had not started is drawn as started.

A queue or schedule notification can arrive before the update of the activity. That push also wakes the app on iOS (`isLiveActivityPushCategory`), which
reads its state again. iOS does not wake an app the person closed, and lets one in the background update or end, but not start.

### Traps

- **Two activities for the same thing.** While the app is open it starts them itself. Its read marks the device for 30 seconds in Valkey, and the worker
  sends no start in that time. The app registers each one at once, still without a token. The server cannot end a duplicate it does not know.
- **An iOS activity without a token stays open in the server** until the app reports it or 12 hours pass. Marking it as ended would leave it on the phone and
  start another.
- **A rejected token of an activity means the person removed it.** The phase recorded is the one they saw, never the one of the failed update: otherwise
  a call sent to a removed card would not bring it back.
- One run at a time across replicas (advisory lock), and each push needs to win its row first, so a retry never sends twice. A push that
  fails gives its row back for the next run. No transaction stays open during a network call.

## Push formats

**iOS (APNs).** Token authentication with [its own variables](../operations/env-vars.md#live-activities-966). Without them iOS receives no pushes; the
app still shows and updates activities while it is open.

| Field | Rule |
|---|---|
| `attributes-type`, `content-state` | They must match the structures of `expo-widgets`, and `name` must be in `LIVE_ACTIVITY_WIDGET_NAMES`. If not, iOS drops the push without an error |
| `attributes.url` | Required on a start. It is where a tap goes |
| `alert` | Required on a start, or iOS drops it. In an update, only when the team is called or a draft enters the last minutes. Without sound, because the call notification already has it |
| `stale-date` | `liveActivityStaleDate`. One minute earlier than wanted, because iOS marks it a minute late, and never in the past, because iOS does not show an activity that starts stale |
| `dismissal-date` | Now, on an end. Without it iOS keeps the last state for up to 4 hours |
| Priority | 10 for a start, an end, a phase change or a moved item; 5 for the rest, which iOS may delay |
| Size | 4 KB at most |

**Android.** An Expo push with data only (`AndroidLiveUpdateMessage`), which the app draws in the background.

## Compatibility

The server and the app are published apart, and the iOS extension cannot load the app's translations.

- Every sentence is written by the server, with its plural and its ordinal. `{time}` marks where the device puts a time that ticks.
- Every field or sentence added after version 1 is optional, and the ones older builds read are still sent (`calledAhead`,
  `recentArrivals`, `inside`, the stage labels). Do not remove them while those builds are installed.
- Countdowns travel as instants, never as a push each second. The `countdown*` flags only tell the card to change its format.

## Privacy

Devices, removed kinds and own order are deleted with the account (H54). The data export has the devices without their tokens. A token belongs to one device,
and a device to its last account: what was open for the previous one is updated for the new one or ended.
