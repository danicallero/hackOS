# Mobile operator screens: queue operations and activities (H25-H31)

## Queue operations (H29-H31)

`components/queue-operations-screen.tsx` — Queue operations is available to
`queue:operate`, `queue:admin`, and `*`. It loads the room views of
every room the caller may list in one request (`GET /api/queue/rooms/views`). Each card keeps the
presenting team, teams called to the door, and the first waiting team easy
to scan. `operations/_layout.tsx` and `others/operations/_layout.tsx` wrap
it in its own `Stack` so it can use the same native
`headerLargeTitle`/`headerSearchBarOptions` search bar as
`people-directory-screen.tsx`; both use iOS 26's `integratedButton`
placement with toolbar integration disabled, so the inactive search control
stays a compact native button in the header on regular-width iPads instead of
moving into the custom bottom bar or expanding into a full trailing field. Queue
operations also pairs that search action with the same native filter pattern
as People Finder, offering all, live, and paused rooms.

Typing a query swaps
the filtered room grid for a flat, sorted list. The results include
every matching queue entry (by team name or member name/email) across every
challenge that team is in, each rendered as the
participant's own My Queue card, under a result count ("3 results" / "No
results"). `lib/queue-search.ts`'s `findQueueEntries()` does the matching
and folds the repeats `roomView` returns — its `next` list is the whole
challenge queue, so every room sharing a challenge repeats the same waiting
entries — into **one card per queue entry** that lists all of its possible
rooms as chips, the same way the participant's My Queue card does. Tapping a result — or any team already
shown on a room card — pushes `components/team-operations-screen.tsx`
(`/(tabs)/others/team/[entryId]`), a detail view built on the same layout as
the participant's own queue card but with the extra context only an
operator needs: full member emails, repository/demo links and the entry's
`queue_history` timeline. A caller with `projects:edit` (or `*`) can search
the project-edit candidate directory, add a selected account, and remove a
member after native confirmation. Team rows support swipe-to-reveal removal
through the single repository-member endpoint. Queue access alone never
exposes those controls.

Re-notification uses the existing
idempotent `notify-enter` transition with a React Native-safe generated
key. On top of the existing 10s poll, the screen opens
`lib/server-events.ts`'s `startQueueEventStream()` (the authenticated,
capability-gated `GET /api/queue/stream` topic) while focused, so
`QUEUE_TEAM_CALLED` / `QUEUE_ENTRY_CHANGED` / `QUEUE_ROOM_CHANGED` refresh
the board immediately and mark the newly-called room/entry with an accent
border and a "Just called" badge for ~12s. The native client sends the
Better Auth restored session cookie on every initial connection and reconnect,
and it stops the loop as soon as the screen loses its queue capability.
`notifyTeamCalled` (apps/api) also pushes the
existing opt-in `queue.staff` push category (same mechanism as
`notify-enter`'s staff alert) so an operator with a backgrounded app still
gets a device notification. The layout is one column on phones, two from
680 px, and three from 1100 px.

## Activities (H26)

Activity scanning opens from a scannable Schedule item; its RFID indicator and scannable filter are available to activity scanners. Standalone scanner directories and
person details are root-stack screens, so Back reveals the previous screen
and its existing tab bar.

There is no list of activities apart from the Schedule. `activities/[id]` (`ActivityScannerScreen`) is a
root-stack screen like the people and person routes beside it, behind the `canScanActivities` guard of
`app/_layout.tsx`. It fills the window at every size, iPad and foldables included. Back returns to the
schedule item it was opened from, or to Schedule from a cold link (a Live Activity's Scan button).
"View people" pushes `activities/people`; the badge picked there is scanned as if read.

## People lists and person routes

The scanner and diary people lists accept one tap per visit and play selection
feedback. A scanner person route renders only `PersonProfileShell` (hero, avatar, name and email from the list, skeleton sections) on its first frame, so the push starts on the tap; the full screen mounts on the next frame. The scanner directory uses an iOS native underlay while a row is held. The highlight clears on release or cancellation. Profile fields
appear as soon as the profile read resolves. Diary actions populate separately.
