# Android Live Updates (#966)

How the Android app draws the same states as an ongoing notification: `modules/live-updates` (Kotlin) and the mapping
`toLiveUpdateSpec` in `lib/live-activities/model.ts`. The states and when they are read are in
[live-activities.md](./live-activities.md).

## Two drawings

Android 16 promotes a notification to a Live Update (chip in the status bar, always on the lock screen, first in the
shade) only when it is ongoing, has a title and has **no custom views**. A card like iOS's needs them, so
`LiveUpdatePoster.choosePath` picks one:

| Device | Drawing |
| --- | --- |
| Android 16 that can promote it | Promoted: title, text, `ProgressStyle` bar, chip and one Scan action |
| Android 16 with promotion turned off, and Android 8 to 15 | Custom card, small and expanded, with Scan inside the expanded one |
| Android 7 | Nothing (`isSupported()` is false) |

The card is never used where the notification can be promoted. A promoted one stays whole on the lock screen after it has
been seen; Android 16 can move an ordinary one to a row of icons, and an app cannot change that.

Limits of the promoted one: it cannot be coloured, action symbols are not drawn and coloured action text is ignored, so
Scan is only bold text.

## Mapping and states

| State | Chip | Promoted: title, text, header | Card: small line, headline, detail |
| --- | --- | --- | --- |
| Queue, waiting | The wait, or the place without one | 3 teams ahead of you, About 12 min, challenge | Challenge, 3 teams ahead of you, About 12 min |
| Queue, called | Room | Go to A2.1, location and door, challenge and time since the call | Challenge and how long ago, Go to A2.1, location and door |
| Queue, in the room | Room | You're presenting, room, challenge | Challenge, You're presenting, room |
| Activity before it starts (H25, H59) | Time to the start | Name, place and time, "Starts in" | Place and time, name, Starts in 17:00 |
| Activity started, for attendees | Time left | Name, place and time, "Ends in" | Place and time, name, Ends in 40:00 |
| Activity started, for whoever scans | `142/180`, or the count alone | 142 of 180 people, name, place and time left | Name, 142 of 180 people, 52:00 left |
| Deadline | Time left | Project submission, Still a draft when known, "Closes in" | Project submission, 2:40:00 left, Still a draft |
| Deadline, submitted | Time left | Submitted, Project submission, "Closes in" | Project submission, Submitted, Closes in 2:40:00 |
| Accreditation (H22) | Accredited count | 1412 of 1600 people, Accreditation | Accreditation, 1412 of 1600 people, time left |

- iOS's ring is a headline and a bar here. The queue, started activities, the deadline and the counts have a bar.
- The chip holds seven characters. It keeps its text while a time runs in the header, and it is hidden while the app is
  open.
- **The time looks different from iOS's.** A card's ticking time is a `Chronometer`, which only writes `52:13`, and the
  system writes the time of a promoted one in its own words.
- A long room uses a smaller size on up to three lines (#1885).
- A label an older server does not send is left out, never replaced by a text of the app. An unknown kind is not posted.
- `rank` becomes the sort key. Android may ignore it between different channels.

## Rules

- **Channels.** `hackos_live_updates` is silent. `hackos_live_updates_alert` alerts, and only when the team is called or
  the deadline enters its last minutes.
- **A countdown card stops at zero** with an inexact alarm (`LiveUpdateCountdowns`), which needs no permission. Android can
  deliver it up to ten minutes late, and until then the card shows a negative time.
- **Removal.** Every notification has a delete intent, which Android sends only when the person removes it (possible since
  Android 14). `LiveUpdateDismissReceiver` stores the phase, so nothing is lost while JavaScript is not running.
- After the person turns promotion on or off, every notification is posted again with the other drawing.
- Links are pinned to this package. Text colours are resources with a night variant; bitmaps use the mode of the moment
  they are posted.
- Without notification permission nothing is posted.

## Testing

```sh
# Force the card on Android 16. Restore with "default"
adb shell appops set com.hackudc.os.debug POST_PROMOTED_NOTIFICATIONS deny

# Post one without JavaScript, in debug builds
adb shell am broadcast -f 32 -p com.hackudc.os.debug -a expo.modules.liveupdates.DEBUG_SHOW \
  --es id queue:judging --es title Queue --es chip '#4' --es icon people
```

`LiveUpdatesDebugReceiver.kt` lists the extras. The [samples](./live-activities.md#samples) run the real mapping. The log
tag is `LiveUpdates`.
