# Mobile help desk (H61-H67)

API contract: [`features/help-desk-api.md`](../features/help-desk-api.md); behavior:
[`help-desk.md`](../features/help-desk.md). Every value shown is read from the API;
nothing is derived locally except form validation (`lib/help-desk.ts`).

## Entry and navigation

Any of `helpdesk:request`, `helpdesk:offer` or
`helpdesk:coverage` adds a **Help desk** tab (`lib/tabs.ts` `canUseHelpDesk`;
key `help-desk`). It is the first overflow-order destination, so it takes a
spare direct cell before Queue and Contacts: participants see Schedule, Queue,
Help desk, Contacts, Account; with scanner capabilities Schedule and Scanner stay direct and Help desk takes the third cell; destinations beyond five move behind Others. Routes: the tab owns a Stack at `app/(tabs)/help-desk/` (`index`, `helpers`, `coverage`), and `app/help-desk/` holds `helper/[id]`, `new-request`, `request/[id]` and `requester/[id]`; `app/(tabs)/others/help-desk.tsx` is the Others-menu pseudo-tab
rendering the same root. Pressing the tab (also via the rail, scrub and
keyboard shortcut paths) navigates to the root, like Account.
The public profile editor (`app/networking-profile.tsx`; its preview has an Exit preview button back to the editor) has one Help desk row
(On / Off = published) that opens `app/helper-profile.tsx`, the same editor
presented as the form card (`formCardOptions` while the person has event access); the editor re-reads the profile when it regains focus because
publishing also shares it. The route serves an accepted mentor without
event access (`GET /api/me/helper-profile` → `eligible`) as a plain page instead
(their home after sign-in, so nothing to close back to), with Sign out. The mobile
access gate lets only that route and `app/help-topics.tsx` through
(`use-helper-preparation-access`).

## Root list

`components/help-desk/home-screen.tsx`. Participants default to
their own requests (`/api/helpdesk/requests/mine`) grouped into Active and
Closed; eligible helpers default to
the Help view, which merges every claimed or resolved request of the edition
(`inbox?scope=team`, whoever claimed it) and the open queue (`inbox?scope=open`)
into four collapsible sections: **Claimed by you** (`claim.helper.userId ===
me.id`), **Claimed** (claimed by other helpers), **Available**
(`open`) and **Closed** (`resolved` / `cancelled`). Tapping any section heading
(`GroupHeader` / `HelpGroup`) animates its rows open or closed while keeping its
count visible (dividers appear between rows only, not above the first row);
collapsed sections, sort, group-by and filter choices persist per view on the
device (SecureStore `hackos.help-list-prefs`) and are cleared on sign-out. The bar
menu has three groups: Sort (queue arrival, newest, oldest), Group (by state,
by challenge) and Filter (All, plus State and Challenge submenus that name what
is chosen inside them); people with both capabilities get a two-segment control, Help first, then My requests.

A request row is the My Projects row
(`ProjectRow`): the ask in two lines at most, then one meta line that opens with the state
as a symbol and plain coloured text (waiting, claimed, resolved, canceled; shown once, never
as a capsule or a second leading icon), then the queue position or the moment it reached that
state, then the challenge (own requests) or the location (others', led by the requester's
photo). Every state uses that same row, in Active, Closed and the helper queue.  An empty
list uses the shared empty state.

Support team, My support profile (opens the help desk settings page) and Support coverage follow as one
set of bar destinations, each gated by capability, left of the Request help button: a person who only has
Support team gets that destination as its own button (`person.2`) on every platform, and two or more share the
"..." menu. Holders of `helpdesk:offer` get the menu from the first frame, before `GET /api/me/helper-profile`
answers, so the button never changes shape while it loads. Request help is the trailing toolbar button (`hand.raised`, `helpdesk:request` only; a native toolbar item, so it joins the system column on foldables like other trailing actions); coverage-only accounts see no request or
helper actions.

Request rows show one status symbol and label. My requests omit the viewer's name
and location; other inboxes retain that context. Filtering narrows the loaded list without changing queue order.
Claim notifications name the support person and meeting destination; resolving a
request notifies the other participants once, with a deep link to the request.

The collapsed sections, sort, grouping and filter choices live in `lib/help-list-prefs.ts`.

## Look and request detail

Like Schedule, its tab pages keep the plain page background. Only an opened request takes the help desk's wash (the talk-category blue mesh while waiting, green once resolved, a calm red once canceled, via `HelpPage tinted`), with the state as the hero's large faint mark near the top, drifting slightly like the signed-out mark (hourglass while waiting, party popper once resolved, cross once canceled; never on list rows). The title is the fixed Help request (the native title is empty); once it has scrolled away it moves into the bar as a compact title with the state beneath, clear of the action pill, which then gathers the tile actions on iOS 26. Text on the wash uses the label colour and every state mark is drawn in it, since the warning, success and secondary hues fail contrast there, including under the hero mesh (`test/ui/help-contrast.test.ts`). The hero carries no absolute dates: History always lists Asked, Claimed and Resolved or Canceled once each, and a claim and a resolution at the same moment read as one line.

The requests home keeps the shared `FilterMenu` (sort, status, challenge) in the header toolbar on every tab, tinted when a filter or order is applied, always enabled and identical on every tab (the options differ, the button does not); all views stay loaded so a tab switch swaps rows already in memory, and lists and the detail show skeletons of the real geometry while loading. Rows carry no lifebuoy mark: the state symbol and label, with `#N` after it while queued, then the place or challenge.

The detail reads the fixed title, the state, the action tiles, the Description (the whole request text once, markdown, clamped at 10 lines with More), facts (location, challenge, labelled Position, categories), requester and helper rows of the same anatomy, then History with absolute dates. List rows use the text itself as a two-line clamped snippet. On iOS 26 the top edge is the system's soft scroll edge (`ScrollEdge`, as Schedule; a custom band only beside a side column, see [Detail bar titles](./ui.md#detail-bar-titles)), with the compact title revealed by scroll offset (`useNameReveal`, `ScrollBarTitle`, `useLargeTitleFade` in `floating-title.tsx`: the large title fades out before the bar's rises, un-blurring, into place); Android and older iOS keep `TopEdgeBlur`. The compact bar title ends before the action pill: `toolbarInset` counts its icons and takes the labelled button's width from a hidden measured Text.
 The request creator is the form card (`RisingFormCard` + `FormCard`, transparent-modal route `help-desk/new-request`). Live and closed requests are separate sections.

## Opening hours (H64)

`lib/use-help-schedule.ts` reads `GET /api/helpdesk/schedule`
(rereading at the next change). While `open` is false the Request help action and
the new-request Send are disabled and an `InfoNotice` (neutral, action-less
`status-notice.tsx` line) says the help desk is closed and when it opens; editing
an open request is unaffected. Hours are edited on web only.

## Requests (H64-H66)

New request (sheet, Close / Send), always for the person sending it: details and location in one
group, categories and Challenge rows in another, and a "Prefer a sponsor"
switch with its one-line consequence. A request with no category chosen reads Unspecified and
is sent as `other: true` with `topicIds: []`; neither picker has a row for it, and the
challenge picker clears on a second tap of the chosen one. The form row shows the choice; requests
only list categories currently offered by helpers present at the venue.
Every picker sheet (`SearchablePickerSheet`) has xmark (Close: restores the
draft as it was
when the sheet opened) left and checkmark (confirm) right; the project
challenges picker saves each tap, so its Close only dismisses. Challenge opens
`app/help-challenges.tsx` (`challenge-picker-screen.tsx`, draft in
`lib/help-challenge-selection.ts`): "None" plus `GET /api/helpdesk/challenges`,
the requester's own project challenges first; one tap chooses and closes.
Request rows show the challenge and "Prefers a sponsor" on a secondary line;
the detail has Challenge and Prefer a sponsor rows. Detail reads like a Calendar
event: the ask as the title with a status row and time, then location,
requester and categories, then a Helper section whose row opens the claiming
helper's profile (the API lets the requester read it) followed by the
meeting row ("On the way to Table 20" / "Meet at …"). Actions follow the
server's `viewer` permissions: Claim is the prominent toolbar item with a menu
(On my way / Meet elsewhere…, the latter asking for the place), Resolve likewise;
Resolve opens a confirmation menu from the button, like Claim, before changing the request; Release and Cancel are rows in their own group, Cancel confirmed by an action
sheet. A ref guard drops a second tap in the same frame; a competing claim
shows the localized conflict and refetches.

Request help (H64): a request with no category or challenge reads as Unspecified, and tapping the chosen challenge again clears it. With a request already open or claimed, the toolbar action shows an alert that leads to it instead of opening the form.

The Request help sheet (H64) keeps its `ScrollView` directly under the native
screen on iOS, matching New project. A flex wrapper between a `formSheet` and
its scroll view can clip the form when native detent sizing settles. The
transparent header still uses measured top padding, and keyboard insets remain
enabled. Ordinary help pages and Android modals retain the full-height wrapper.

## Helper profile (H61-H63)

A helper's page
(`helper/[id]`) is `PersonProfileScreen` — the scanned-person profile with the
avatar that collapses into the Dynamic Island — fed by
`GET /api/helpdesk/helpers/:id` (`profile` has the directory entry's shape), plus
a presence row (inside or outside the venue, H24: an actual state, kept out of the
plan) and one "Planned availability" section: a "Scheduled now" row when the plan
covers the moment and one 24-hour line per day (`AvailabilityOverview`); from
0:00 to 23:59 with the stated stretches as blocks on it, the hours before 8:00 and from 22:00 darker
and the hours in words beside the day, so a stretch over midnight shows on both days; today's line
carries a red mark at the current time. Editing happens in the same public profile
editor: `components/help-desk/helper-profile-section.tsx` sits under the card
for eligible helpers, as a **Help desk** section under the card (there is no separate help desk page: `/helper-profile` is the same
screen, or only the section plus Sign out for an accepted mentor without event
access). The card and the help desk settings both save themselves. The role
renders as an accent pill.

Then: an "Available to
mentor" switch (the published state; it needs no category: a helper with none
is a generalist who receives every request; publishing also turns the public profile's share
switch on, and the screen mirrors it; unpublishing leaves sharing as is). It also sets
`published` on `/api/me/mentor-profile` (`lib/mentor-profile.ts`), as the web does: the onboarding's
mentor step is done only with that one. Then one
"Request alerts" select (H66) over the stored pair, shown when there is more than one
option: every challenge (`ownChallengesOnly` off, `challengeIds` cleared), only the
company's challenges (representatives only: `ownChallengesOnly` on, the stored list
kept) or only some challenges (with challenges in the event). The row's value is short
(the company's name, "Some challenges") since it has three fifths of the row; the menu keeps the full labels. "Only some" opens the same
searchable multi-select sheet used by the request creator, and while it is the choice a
"Challenge alerts" row lists the chosen names and reopens it (`challengeIds`; none
selected = every request; the checkmark saves the draft, Close discards it); the
categories; then

"When you can help" (`availability-editor.tsx`, also the hours page of the onboarding's mentor step):
a 24-hour dial (`availability-dial.tsx`, rules in `lib/availability-dial.ts`) for the day chosen in
the row above it, where each day shows its own hours in small. The days are those of
`suggestedInterval` (hacking window, else event window, always including its last day). The dial is
ours, not a system control, so it is the same on iOS and Android.

- A dial is one calendar day. It is open on top, with 0:00 on one side and 24:00 on the other: an
  edge stops there however far the finger goes round, and never reaches another day. Turning back
  picks the edge up where the finger is (`lapped`). A whole day has no ends, so its ring closes and
  its two grips become one.
- The track is lighter by day and darker from 22:00 to 8:00, over whatever colour the page has. The
  hours stated are a soft band between two solid grips.
- Before hacking starts there is no ring, only a dot an hour, and the hour it starts is written on the
  dial. An edge pulled past a stop gives a little and is felt (`rigid` haptic).
- An edge follows the finger and lands on the quarter hour; the half hours are felt, and 8:00 more. An
  edge within an hour of the other takes it along (`follow`), the middle of a stretch moves it whole,
  and a finger anywhere else scrolls the page. The hours being set are read in the middle, clear of
  the finger.
- Add section puts a stretch in the free hours with the most daylight (`withAnother`, up to four a
  day). Stretches that touch become one. With more than one, each has a minus beside its hours in the
  middle.
- Not this day clears the day; I can help this day gives back what it had while the screen is open,
  or 8:00 to 20:00 cut to the event (`usualHours`).
- A screen reader gets the day and its hours in one phrase and each edge as an adjustable value.

A stretch over midnight is drawn on both days and saved as one, up to 24 hours (`dialIntervals`).
Without event dates or stated hours the section is not shown. Saves
are optimistic (controls never disable or fade while one is in flight, so toggles
do not flicker) and go out one after another (`lib/use-optimistic-writes.ts`): a refused
change takes back only itself.

## Support team directory (H63)

The Support team: photo rows with the name over a
"role · company" line and the presence (inside or outside the venue); categories stay in the filter and on the profile, the same native header
search as People, and Schedule's persistent `FilterMenu` beside it (Role and
Category multi-selects over the loaded list, `filterHelpers` in
`lib/help-desk.ts`). The root's first row opens it with "N available".

Support rows keep the name and highest visible public role together; a sponsor's
company stays on its own line, followed by technologies. A green dot on the avatar
marks someone inside the venue; outside has no indicator. The accessible row label
still describes presence. The schedule appears in the expanded profile. Its highest
visible role is a line of text under the header. A Company
section with name and logo precedes categories through `ProfileCard`'s `beforeCategories` slot, preserving CV, bio, projects, links and avatar collapse.

The layout follows Apple's [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables)
and [Color](https://developer.apple.com/design/human-interface-guidelines/color)
guidance: scan-friendly text hierarchy and an accessible presence description. Roles are text, not capsules.

## Coverage (H67)

`coverage-screen.tsx` over the event window the API
returns by default: Now (scheduled vs inside the venue), requested categories
nobody available covers, categories covered now, then one section per event day in
which consecutive hours with the same helpers merge into one range
(`coverageDays`, `@hackos/shared/help-desk`), so a gap reads as one
"Nobody scheduled" row. Each day opens with a 24-hour bar strip
(`coverage-chart.tsx`, plain Views): bar height is people scheduled, a tinted
full-height bar is an hour inside the event with nobody, and a line marks now.

## Native chrome and building blocks

`HelpPage` is a [`TitledPage`](./ui.md#page-titles), on the tab root and on pushed pages; sheets retain their native titles. Every help desk page and sheet uses one header
configuration, the People/Account one: a transparent native header with the
soft scroll-edge effect, no `headerStyle` color and no custom blur, with the
`ScrollView` as the screen's direct child. Sheets (`new-request`,
`help-topics`) share `helpSheetOptions` (`components/navigation.ts`) and the
`withNativeHeaderSheet` route wrapper (`components/adaptive-frame.tsx`, also
used by the networking profile); because UIKit does not inset content under a
transparent *sheet* bar, `HelpPage` pads sheets by `HeaderHeightContext`.

**Building blocks (`components/help-desk/primitives.tsx`, `rows.tsx`,
`components/searchable-picker.tsx`).** Inset-grouped `Section`s, `NavRow` /
`InfoRow`, `ProfileRow` for one person and `EmptyState`. Request and helper rows are
Contacts-style rows (avatar or status symbol, title, secondary line, chevron);
status is a symbol plus label, not a pill. Catalog selection (`TopicField`)
is one row that opens `app/help-topics.tsx`, built on the same
`SearchablePickerSheet` / `CheckRow` as the project challenge picker; request
forms filter to categories currently offered by helpers present at the
venue, while helper profiles use the full catalog. The form and the sheet share
one draft through `lib/help-topic-selection.ts`. Loading
and live refresh live in `lib/use-help-resource.ts`: the last response stays on
screen and only a user pull spins the refresh control.

## Realtime and tests

Screens refetch on focus, `helpdesk.request.changed`,
`domain:helpdesk` changes and notification events.

Tests: `lib/help-desk.test.ts`, `lib/tabs.test.ts`, `test/ui/help-*.test.tsx`,
`packages/shared/src/help-desk.test.ts` (validation and coverage ranges).
