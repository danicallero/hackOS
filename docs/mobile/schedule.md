# Mobile schedule (H45, H47-H49, H59)

Two-pane geometry is in [adaptive](./adaptive.md#bar-color).

## Agenda

`app/(tabs)/schedule/index.tsx` is the participant agenda, grouped by day. On first
load it opens (unanimated) on whatever is happening now — the active card, or
the "Now" divider drawn between entries when nothing is running — instead of
at the top of a multi-day schedule. Tapping the Schedule tab while it is
already open animates back there; switching back from another tab leaves the
list where you left it. Two details of `SectionList` make this fiddly and are
easy to regress: `scrollToLocation`'s `itemIndex` counts the section header as
0 (so a row at data index N is `N + 1`), and the call is a silent no-op while
the target sits past the list's highest measured row — hence the
`onScrollToIndexFailed` handler, which jumps to the estimated offset to force
measurement before re-issuing the exact scroll. The tab listener must be
registered on the *screen's* own navigation object: "tabPress" is emitted
targeted at that route's key, so a listener on the tab navigator never fires.

There is no in-place
expansion: every card always opens `app/schedule/[id].tsx` for the full
detail, with the same zoom transition as profiles. The timeline
(`components/schedule-timeline.tsx`) draws one line per day with a node per
entry, coloured by category, and the cards carry title, kind, location and
linked companies (no speakers, no pictures). On compact single-pane screens,
small dots use the leading color of the activity's detail gradient, replacing
the rail icons, and its gaps narrow to give the
cards more horizontal room while keeping the times separate. The time column
comes from `timeColumnWidth` (`lib/time-column.ts`), which fits the widest label of
the phone's clock ("12:30 AM") and grows with text size (#2002). At accessibility text sizes
the card takes the full width, with the category icon, the bell and the times
above the title, and the timeline is not drawn (#1914). The list rests below the
transparent header through `components/header-inset-section-list.tsx` (a list resting at its top follows the inset when the pane bar's height arrives late, so the first pinned date sits above the first card). The
reminder bell (`reminderSymbol`: with waves while the reminder is on) sits absolutely positioned in the card's top-right corner
(`hitSlop` — a 44pt touch box stretched the row and pulled the bell off the
title, #374) and toggles the H59 per-category notification model
**straight from the list** via `lib/use-schedule-notifications.ts`;
filled/accent means on, outline/grey off.

The header branches on
`isRealLiquidGlassAvailable()` (`components/glass-view.tsx`): on iOS 26+ it's
a real native header (`app/(tabs)/schedule/_layout.tsx` gives this tab its
own Stack so `navigation.setOptions` can drive one) beside the title the page draws
([page titles](./ui.md#page-titles)), with `HeaderActions` for the Notifications bell (unread
count badge, `lib/use-unread-notifications.ts`) and the filter —
real adjacent `UIBarButtonItem`s the OS groups into one Liquid Glass capsule
on its own, no manual divider or shadow to get wrong — and Apple's own
integrated search button (`headerSearchBarOptions`, which owns its
expand/collapse animation and Cancel affordance). On Mac, the same toolbar
position opens a focused field above the list and changes to Close. Closing
clears the query. This avoids activating the UIKit search controller that
crashes there. Everywhere else (iOS
<26, Android) `TitledPage` draws the bell, the filter and the search as circles in the page's own
bar, and the magnifier swaps them for a field with Cancel.

The filter is the shared one (`useScheduleFilterMenu` in `components/schedule-filter-menu.ts`, `docs/mobile/ui.md` § Filters): kind filter open to everyone, audience filter only to `schedule:read` / `schedule:manage` holders (edit, delete and the + button stay `schedule:manage`-only).

## Pinned dates (H45)

On a single-pane iOS Liquid Glass screen,
`SectionList` uses an explicit top content inset equal to the native header
height, so its sticky section headers stop below the bar. The list mounts only
after the native bar reports its measured height, with its inset and initial offset already set;
its initial jump to the current activity completes before the list is shown.
UIKit can report the bar before placing it under the status bar (54 pt, then 116 pt on an iPhone 18 Pro), so that
jump is repeated at the new height until the person scrolls (#1886).
Expo Router exposes that measurement before its debounced height update ([expo/expo#53691](https://github.com/expo/expo/issues/53691)).
A full-screen modal such as the onboarding moves the bar behind it (64 pt on that phone), and `react-native-screens`
ignored the layout that puts it back because the modal is still closing, so our patch lets that one through (#1904).
A filter or sort change mounts a new list on the native scroll view of the old one, which has lost its inset;
`HeaderInsetSectionList` asks for a slightly different inset on every mount so React Native sends it again.
The native local
module `scroll-edge-container` renders the date as a UIKit `UILabel`.
The label wraps and reserves its own height, because React Native cannot measure it, and rebuilds its
font when the system text size changes with the app open (#1930).
While it is still in the list it is plain text. Only at the pinned position
does the module move that label into a sibling overlay outside the scroll
content and attach `UIScrollEdgeElementContainerInteraction` to extend the
existing soft edge behind it. Putting the protected label inside the source
scroll content blurs the date itself; registering every inline date extends
the effect down the entire page. KVO follows native scroll offsets; the pinned state and the push-out by the next
date come from layout positions, not from React Native's sticky transform,
which lands frames late and left dates over cards or under the bar. The pin line is the list's own inset, never
the safe area: while a page is popped UIKit counts the bar twice there (170 pt instead of 116) and doesn't announce
the way back, which left the date over the first card (#1904). UIKit ignores for good
an interaction added inside a transparent view, and the list is transparent until its initial jump, so no date is pinned
before `listShown`; pinned earlier, the soft edge ended at the bar and the card showed through the date (#1989). Once added,
UIKit follows the container's size and place by itself. A label alone gets a very weak edge there, so the container also
holds a blank `UIButton`, which UIKit protects fully, reaching below the date (less as the next date comes up). Judge the
edge by a capture with a card's text behind the date: the height of UIKit's effect view does not tell how strong it is. A wrong height is fixed where the bar reports it. A date
the next one has replaced is hidden instead of scrolling on under the bar (#1886). The date's
own header has the page's ground, and so has the bar above it (`pinnedAt` in `ScrollBarTitle`): the edge
alone left cards readable behind both. The module moves the ground inside the list, not in the overlay, where UIKit
tints it and it shows as a band. Android and older builds retain the ordinary
section header. Rebuild the native client after changing this module.

React Native doesn't move these headers: `PinnedDateHeader` is their `StickyHeaderComponent` and only keeps them above
the cards. Its own sticky header adds the list's inset to the scroll position, and after the inset shrinks it keeps the
old sum until the next scroll. A Duo that unfolds can report the pane's bar at 140 pt and then at 82, which left the
date 58 pt too low, over the first card (#2018). React Native also sizes the list's content before it moves the rows, so
the module places the dates again in the layout pass after a change of `contentSize`; doing it at once left the date
8 pt too high after unfolding, with the first card blurred.
Apple documents custom edge containers in
[Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/).

## Event time (H45/H47)

Every schedule time, day grouping, reminder row,
presence timeline entry and `DateTimeField` is the event's clock, not the
phone's. `lib/me-context.tsx` publishes `GET /api/me`'s `eventTimezone`
(cached offline with the profile) to `lib/event-time.ts`; screens format with
`formatEventTime` / `eventDayKey` and re-render through `useEventTimeZone`.
The native pickers only speak the phone's zone, so `DateTimeField` feeds them
the event wall clock as device-local fields (`toPickerDate`) and converts the
result back (`fromPickerDate`); props and callbacks stay real instants. A
terse zone name (e.g. "CEST") follows a time only when the zone differs from
the phone's. RSVP days and deadlines, inbox and announcement dates, the
team queue history and the Android live activity follow it too. Not yet
converted: scan logs, scanner confirmations, sync queue timestamps and the last
scan in Statistics, which describe when something happened on this device; only
those screens use `formatDeviceClock` (`pnpm check:patterns`).

## Activity detail

- `app/schedule/[id].tsx` — a [`DetailPage`](./ui.md#detail-bar-titles) over a category-tinted
backdrop (`components/activity-hero.tsx`): the kind over the name, the company
byline when there is exactly one or the stack of their logos when there are more, the day, the start time in bold with the
end secondary, and the location. Within a day of the start it shows "Starts
in …"; while running, a pulsing "Live" with the time left
(`components/activity-status.tsx`); nothing once over. Glass back and action
buttons float on top and the title joins them once it scrolls away.
- **Actions** (`lib/activity-action-plan.ts`) depend on who is looking and
  stay available at any time: scanners get Scanner (highlighted from 30
  minutes before until 30 after), schedule managers Edit, everyone the
  reminder, attendees Calendar, and Staff info / Contact when there is
  something to show. Someone who runs it sees four, whose labels fit side by side on a
  phone in every language (`test/activity-tile-labels.test.ts` measures them). The bell in the bar says it is on with its symbol and its
  name, never `selected`: iOS fills a selected item, off centre under the bell's waves. Scanner needs the item's `activityId` from
  `GET /api/schedule`.
- **Calendar** opens the system new-event editor (`expo-calendar`, a native
  module; a build without it asks for an app update).
- **Description** renders Markdown (`components/markdown-text.tsx`); only
  web and mail links open.
- **Staff info** opens a two-stop glass sheet (`app/glass-sheet.tsx`).

Schedule managers also see how many said yes when the activity asks an
RSVP (`GET /api/schedule/:id/rsvp`). The attendance switch stays disabled until those settings load.

The schedule detail lists Speakers
(avatar, name, companies as a truncated subtitle; opens `people/[id]`; without a photo the avatar shows the person's mascot, as for the company's Representatives) as rows
after the description, followed by the speakers without an account (no profile to open, H69). One company sits under the title; several sit there as their overlapping logos (`components/company-stack.tsx`), in the order staff set. Up to five are all shown; from six on, four and "+N". Tapping them opens a glass sheet with every company, each row opening `companies/[id]`, from the item's optional
`speakers` and `enterprises` (`components/profile-rows.tsx`). A person's profile
shows every company they belong to (`enterprises`, one row each, opening its
company screen with the same zoom) and Talks (`activities`) when the API sends
them, and a challenge's company row opens the company screen.

Activity details draw their large title in the content (a native large title moved the header and back circle while the card was dragged back), with a compact title in the bar once it scrolls under.

## Schedule management

The Add button
(admin only) is a
floating glass FAB pinned bottom-right, mirroring the scanner screen's torch
button, rather than
living in the header row. Admin rows are swipeable to reveal edit/delete
(`components/schedule-swipe-row.tsx`); both the swipe's edit action and the
Add button open `components/schedule-form-modal.tsx`, which mirrors the web
admin's `ScheduleFormModal` field-for-field (including the
responsible-person picker, ordered speakers and linked companies from
`components/schedule-links-fields.tsx`; speakers and companies are sent with the item as
replace-all `speakerUserIds`/`enterpriseIds`; the same picker adds speakers without an
account by name, sent as `guestSpeakers`, listed after the accounts, H69). The editor's options are six rows: type,
audience, publishing (with the Live Activity opt-in), attendance (check-in scan and RSVP),
speakers and companies, and staff information (coordinators, contact note, notes). Speakers and companies, and
staff information, open as full screens like the description; audience, publishing and
attendance open sheets. A picker opens over either. When editing, Delete sits at the
bottom and asks first. Its sheet shell and translation review sheet are shared with the announcement form in
`components/form-modal-sections.tsx`; every list of accounts, companies and loose names
(coordinators, speakers, linked companies, announcement recipients) is one `EntityPicker`
(`components/entity-picker.tsx`): a grouped card of avatar or logo rows, removed by swiping,
under a heading with add and, where order matters (speakers and companies), reorder, which swaps in trailing
drag handles until confirmed (`components/sortable-list.tsx`, shared with the Live Activities
order). An empty card holds the "Add…" row. On iOS adding opens the
same sheet as the Help desk category and challenge pickers (`SearchablePickerSheet` with `CheckRow`),
so the system search sits above the keyboard. All of them list through `EntityChoices` (`components/entity-choices.tsx`):
the tapped row spins while its change applies, and a search groups everything chosen above the
other matches (closest names first) and Add, in the same list and a pull away when space is short; Android keeps a modal with an inset field. Where the
list allows it (coordinators), a typed name that has no account is added from the same sheet.

The language menu switches title, location and description together. Title and description are required in
only one language: when the language the form opened in is blank,
`prepareScheduleSubmission`
(`lib/schedule-save.ts`) promotes the first filled translation and sends its
`titleLanguage`, which every save carries. The menu also moves a text to the
language it is really in, or swaps it with the text already there. A failed save shows the localized reason
(`scheduleSaveError`: business/validation errors from the API, the
connection message only when the request never got a response) in a banner
at the top of the form, scrolled into view.

The schedule has no mobile push
channel (`content.schedule.changed` rides the public content topic), so the
list and detail screens refetch on focus and foreground and on every
`public-content` signal (`useStreamRefresh`, random 0–3 s delay; the
`SCHEDULE_POLL_MS` (60 s) poll runs only while focused and that stream is
disconnected); both support pull-to-refresh. On Android, manager schedules also mount one
native gesture on the `SectionList`; each row waits for that vertical gesture
to fail before its horizontal swipe can activate, keeping diagonal/vertical
drags in the list (issue #626). The row's `hitSlop` additionally excludes its
non-interactive time column from the swipe's touch-starting area entirely, so
a scroll begun there is never offered to the row gesture in the first place.

Reminder writes use one serialized optimistic
queue: individual last-item category promotion is included in the same PUT,
and committed preference snapshots update mounted caches without triggering
inbox/unread reloads. A refused change takes back only itself. Covered by
`lib/notification-preference-writes.test.ts`, `test/ui/schedule-list.test.tsx`,
`test/ui/schedule-swipe-row.test.tsx`, and `lib/notification-events.test.ts`.

The activity and announcement editors use the same iOS native sheet
presentation as Schedule notifications. Their
scroll view hands a downward drag at the top to UIKit for interactive
dismissal. Android keeps the shared card shell. Opening an editor from the list
shows its sheet immediately, with a skeleton until its editable data arrives.

Shared client models (#1001): schedule and announcement forms use the framework-free models in
`packages/shared`; schedule and scanner localized text use the same resolver.
Presence math, role/category labels, timezone-store behavior and account-removal
progress parsing are shared too. Native rendering, ISO date inputs and
SecureStore access stay in this app. See
[shared client models](../features/notifications.md#shared-client-models-1001) for the
trimming/null decisions and the unchanged announcement fallback policy.

## Activity reminders on the device

Activity reminders are scheduled on the device (`lib/local-reminders.ts`,
`lib/use-local-reminders.ts`, mounted as `LocalReminders` in `app/_layout.tsx`);
see [notifications.md](../features/notifications.md#device-local-activity-reminders-h51-h59)
for the sync triggers, the 50-reminder budget and the server fallback.
