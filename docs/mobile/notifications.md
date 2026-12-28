# Mobile notifications, announcements and realtime (H50-H52)

Server behavior: [`notifications.md`](../features/notifications.md).

## Permission

Nothing asks for it at launch. `notification-permission-gate.ts` holds the question until the onboarding journey is read: while its notifications step is open, that step asks (with the phases of its bar filling thirds); otherwise the app asks once, after the opening animation, and only while the permission is still undetermined. After that only a button asks again: the line on [My queue](./projects.md#rows-and-states) when notifications are off. The gate also records when that question is settled, so a first-visit tutorial never opens under the system alert. The phone's token is always read through `readExpoPushToken` (`lib/expo-push-token.ts`), which gives up after ten seconds: the system may never answer, and one registration waits for the one before it (#1965).

## Inbox

The inbox (`components/alerts-screen.tsx`, presented as a modal sheet from
the Schedule bell at `schedule/alerts`) pages past the initial 20 notifications on
demand. The sheet is the activity creator's glass sheet (`glassSheetOptions` in `components/navigation.ts`, also used by
the help desk pickers; the inbox passes `fullHeight`, one full-height stop so it is open or dismissed): on Liquid Glass the content paints no background, so the system material
reaches the top of the screen and the rows sit on it; elsewhere the page colour backs it.

A row (`components/notification-row.tsx`) sits straight on the sheet, with no card and no separators:

- **Who says it**, at the start: the person's face (`actor`), or Emilia when the event itself is speaking, in a pose for
  each kind. A small badge says the kind (`notificationKind`, `lib/notification-item.ts`), parted by a cut
  (`components/kind-badged.tsx`).
- **The sentence**, with the names in it in semibold (`subjectParts`) and the date in grey right after it: the time for
  today's, the day for the rest. The text below is grey too.
- **What it is about**, at the end: the company's logo, or the activity's symbol on its colours when no single company
  runs it. Nothing when there is neither.
- A dot in the page's margin marks the unread ones, and the row's accessibility label starts by saying so.

A tap opens what the notification is about (`notificationHref`, over the
[shared map](../features/notifications.md#where-a-notice-leads-h50-h51)), with its text never cut. The sheet is dismissed first,
and `openNotification` (`lib/open-notification.ts`) keeps the first page of a tab under the page it opens. A tapped push
goes the same way (`components/notification-taps.tsx`): one that opened the app is held above `MeProvider`, which mounts
the app again when the account arrives, until there is a page to open it over. Announcements
and applications are read in place: three lines, and the whole text on a tap. So is the reminder of an activity that no
longer exists.

Rows are `SwipeActionRow` (`components/swipe-action-row.tsx`, shared with the entity picker's chosen rows) and reach both
edges of the sheet: the action's colour grows only where the row leaves, so nothing shows through it, one row stays
open at a time, and both actions are VoiceOver custom actions. A row swipes left to delete (after native
confirmation) and right to mark read/unread (`POST /api/me/notifications/:id/unread`). Under "unread only",
a row that was opened or marked stays until the filter changes (H50). The sheet header
has an inline centered title ("Notifications") on a transparent bar (`helpSheetOptions`,
soft scroll edge), with close (X) alone on the left and the unread-only envelope-badge filter next
to the gear on the right (`HeaderActions`). Settings are not in the sheet: the
gear dismisses it and opens `others/account?highlight=notifications&highlightAt=<nonce>` (fresh per tap, so every tap replays from the top), which
Account consumes once (shows the page at its true top — the resting offset
under the large-title inset, so the avatar starts expanded — then after the
transition settles animates the scroll to the Notifications row and flashes it
for about a second — no animation under Reduce Motion — then clears the
param).

## Settings

Account →
Notifications (`components/notification-settings-screen.tsx`,
`others/notification-settings/`) is drawn as the onboarding's notifications step
(`components/wash-page.tsx`, shared with the RSVP page): the deadline wash, the drifting
bell, its large title on the page and only Back in a transparent bar, with no band under
it at rest (iOS 26's own scroll edge, hidden until the page scrolls under Back, then soft) (its subpages too:
activity reminders, one kind's reminders on that kind's own wash and symbol, and Live Activities).

It lists each notification type, without icons, in two groups (The event: every category of
`OPTIONAL_CATEGORIES`, the same as the web, with the channels it is sent through; Judging: queue calls, teams entering rooms): its name, a one-line note of
what it sends only where the name leaves it unclear (queue calls, challenges, teams entering
rooms), and at the row's end its channels (`components/channel-menu`) labelled with those on
("Inbox, Email, Push", or Off). Each type is a `MenuRow` (`components/native-ui.tsx`): the
same leading inset, row height and label/subtitle styles as `ToggleRow` and `InfoRow`, and the
channels drawn as an iOS pull-down value (body-size secondary text and an up-down chevron at the
trailing inset, never more than three fifths of the row). Sending announcements is a plain disclosure row. On iOS that menu is SwiftUI and stays open while channels are
switched (`menuActionDismissBehavior("disabled")`, as the filters' menus); Off, at its top,
clears them all in one save and closes it. Android's menu closes after each choice. Changes
apply at once and save one after another (`lib/use-optimistic-writes.ts`, also behind the
reminders and the helper profile): the screen shows the server's last answer plus the changes
still waiting, so a refused one takes back only itself. A type with a single channel to choose is a switch instead (queue calls by email,
since they always arrive in the app; teams entering rooms by push); queue calls' email is a
locked switch, with the rule under it, while no phone is registered. Activity
reminders is a plain row to its own page (with how many are active), whose first row
holds its channels: a bulk switch per activity type (the label side, marked by a chevron, opens
that type's activities). An older link to another type's page lands on Notifications.

Promotional email is its own section with one switch, off until the person turns it on
([consent](../features/notifications.md#promotional-email-needs-consent-h51-1420)).

The header search (`lib/use-header-search.ts`, same native configuration as
Schedule) replaces the type list with the matching activities, each with its
own reminder switch; the per-type screen has the same search. Switch rows use `ToggleRow` from
`components/native-ui.tsx`; any other `Switch` placed in a row needs
`SWITCH_IN_ROW_STYLE`, because React Native's iOS Switch defaults to
`alignSelf: "flex-start"` and otherwise sits at the top of the row.
Reminder times use a leading column sized by `timeColumnWidth` (`lib/time-column.ts`),
on one line; at accessibility text sizes the time goes above the name (#2002).

## Time format

Every time in the app follows the phone's 12/24-hour setting, not the app language
(`lib/clock-options.ts`): format through `formatClock`, `formatDeviceClock` or
`formatEventTime`, never `toLocaleTimeString`. The setting is read with
`expo-localization`; a binary built without it falls back to the iOS overrides.

## Announcement management (H50)

Announcement management (`others/announcements`) sits under Notifications →
Send for `announcements:manage` holders. On Android the
inbox mounts the same native scroll gesture boundary as Schedule, so
vertical scrolling takes precedence over a row's horizontal delete reveal.
Announcement administration (`ANNOUNCEMENTS_MANAGE` only):
`components/announcement-manage-view.tsx` lists admin announcements with
the same swipeable edit/delete rows as Schedule
(`components/schedule-swipe-row.tsx`, reused as-is), and both the header
Add button and a row's swipe-to-edit open
`components/announcement-form-modal.tsx`, which mirrors the web admin's
`AnnouncementFormModal` field-for-field (H50) — same
audience/specific-recipient targeting exclusivity, per-announcement
channel candidates, and the notify-only-vs-screen-placed window
distinction. It states who will receive the announcement and disables save
without a destination; a stored announcement with none reads as having no
recipients. The recipient picker hits
`GET /api/announcements/recipient-candidates`
(`lib/announcements-admin.ts`'s `fetchAnnouncementRecipientCandidates`),
scoped to `ANNOUNCEMENTS_MANAGE` rather than the broader `USERS_READ`,
mirroring `/api/schedule/owner-candidates`. The mobile announcement and
schedule forms share their sheet shell, translation disclosure, review sheet and people
picker UI through `components/form-modal-sections.tsx`; each modal retains
its own fields and submission state.

## Push and realtime

- `lib/push.ts` — best-effort Expo push token registration, called once per
signed-in user and token from `app/_layout.tsx`; profile revalidations do
not repeat its POST, while token rotation still registers the new value.
Device-token registration is delivery plumbing, not an identity read-model
change, so the API deliberately does not publish an identity SSE refresh.
- `lib/notifications-setup.ts` — configures
Expo's foreground notification handler (shown even while the app has
focus — the default suppresses it), sets up the Android notification
channel, and wires `addNotificationReceivedListener`/
`addNotificationResponseReceivedListener`. Both re-emit the notification's
`category` on `lib/notification-events.ts` (a tiny in-process pub-sub) and
pass the data to the Live Activity push refresh (#966).
- `components/notification-taps.tsx` — takes a tapped notification to the same page as its
inbox row, or to the inbox when it is read there. A tap that opened the app waits for the
account, whose permissions decide which pages exist, and for the opening page to have gone
to the first tab.
- `lib/server-events.ts` — one authenticated transport per native instance,
joining personal, queue-operation and logistics scopes. The shared bounded
fetch core uses Better Auth's restored cookie, per-scope cursors and resyncs,
pauses in background, and fences old readers across account/origin changes.
Reference-counted consumers coalesce union changes; personal session changes
remain targeted. There is no event replay or global Last-Event-ID. SSE-backed
queue/wallet polls run only while disconnected. See
[realtime transport](../api/realtime-transport.md) for authorization, bounds,
revocation and installed-version compatibility. The cache-backed readers in `lib/use-cached-api.ts`
revalidate quietly when the app returns after at least 60 seconds away; wallet
and notification reads also poll every 30 seconds while active as a safety
net when their event stream is unavailable. A successful response clears the
stale-data state, while an outage keeps the last rendered data in place until
the next retry.
- `lib/notification-events.ts` — `subscribeToCategory`/`emitCategory`, unit
tested in `lib/notification-events.test.ts`. Lets a mounted screen react to
a push the moment it arrives instead of waiting out its poll interval.
