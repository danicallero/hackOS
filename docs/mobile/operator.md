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

`components/activities-screen.tsx` (`app/(tabs)/activities/index.tsx`) — the
legacy deep-linkable list of scannable activities, read straight from the local
`scanner_activities` cache. On iOS 26+ its native header follows Schedule: a
compact left-aligned title, a native `Stack.Toolbar.Menu` kind filter, and
Apple's integrated Liquid Glass search button. On iOS <26 and Android,
`LegacyScreenHeader` in `components/native-ui.tsx` supplies the same opaque
fallback, including the inline magnifying-glass search transition and native
`MenuView` filter. Both controls narrow the list together, and the pure
filtering/marker helpers sit in `lib/activity-list.ts`
(`lib/activity-list.test.ts`). Each row shows its start time and its real
kind pill (`scheduleTypeLabel`, so a talk no longer reads "Activity"), and
the selected row has a tinted background. The activity closest to the current
time is labeled "Now"/"Next" — "Now" only while it started within the last two hours, since
the scanner snapshot carries no end time. The spinner is driven by a local `refreshing` flag
set only by pull-to-refresh, and reloads keep the previous array identity
when `sameActivities` says the data is unchanged.

### List and scanner panes

Where `listDetailLayout` is enabled (same helper, book
crease and `resolveListPaneWidth` as Schedule), the list stays on the left with
its own title band and the selected activity's scanner opens on the right
instead of pushing `activities/[id]`: `ActivityScannerScreen` with `embedded`,
`activityId` and `topInset` draws its title, queue status pill and the scan
result overlay inside the pane, below the band (`twoPaneBandHeight`). Nothing is
selected at first, so the pane is empty and no camera or NFC session starts
unasked. The selection lives in `ActivitiesScreen` above the layout branch (it
survives rotation and a compact detour) and the scanner is keyed by activity.
`[id].tsx` in a two-pane window hands its id back to the list
(`dismissTo` with `selected`/`selectedNonce`), so deep links select the row.
Compact windows keep pushing the route. Pure helpers: `lib/activity-pane.ts`;
geometry hook and constants: `theme/layout-activity-pane.ts`. Scan, queue and
idempotency paths are unchanged.

On iOS each pane is its own native stack (`components/pane-native-stack.ios.tsx`,
an independent navigation tree) and the route sets `headerShown: false`, so no
transparent bar sits over the panes. The list pane's bar carries the shared
screen title, the kind filter as a native menu item and the integrated search.
The list pads its content below the header so its first row clears the transparent bar on iPad.
The scanner pane's root bar carries the activity name and the queue status as a
native button item (`lib/pane-header-items.ts`; the queue sheet is hosted by
`ScannerQueueStatus triggerless`). "View people" pushes the Scanner's
`PeopleDirectoryScreen` (`nativeHeader`, `requireBadge`) over it with an icon-only
back item; a pick is scanned as if read. Android and web keep the
in-page bands and `PeopleFinderPane`.

## People lists and person routes

The scanner and diary people lists accept one tap per visit and play selection
feedback. A scanner person route renders only `PersonProfileShell` (hero, avatar, name and email from the list, skeleton sections) on its first frame, so the push starts on the tap; the full screen mounts on the next frame. The scanner directory uses an iOS native underlay while a row is held. The highlight clears on release or cancellation. Profile fields
appear as soon as the profile read resolves. Diary actions populate separately.
