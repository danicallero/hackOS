# Navigation: capability-based workspaces

The web sidebar and the mobile tab bar are both driven by capability and
association data, never by a display role. IA rules live in
[`DESIGN.md`](./DESIGN.md) §7 (H8: capabilities resolved through the user's
assigned role hierarchy, never a single display role; H55: one app,
additive tabs).

Web: `apps/web/src/lib/nav.ts` (data) + `apps/web/src/components/layout/app-sidebar.tsx`
(rendering). Mobile: `apps/mobile/lib/tabs.ts` (data) +
`apps/mobile/app/(tabs)/_layout.tsx` (rendering).

Certificate types, policy (#1083) and presence live in **Certificate settings**
(`/certificates/settings`), behind the gear on the certificates view, for
organizers with `presence:manage`; the issued register is `/certificates`.
The section owns one Save for automatic/review thresholds, presentation
requirement and issuer name. **People → Certificates**
(`/users?view=certificates`, `presence:manage`) provides the review
queue and university filters; each person opens on their record's Certificates
view (`/users/{id}?tab=certificates`) with the explicit certified-hour award and
the full evidence timeline. `presence:manage` alone admits that reduced
record. CSV exports require `logistics:stats`.

## Contents

- [Principle](#principle)
- [Web: personal area + workspaces](#web-personal-area--workspaces)
  - [Stable personal area](#stable-personal-area-personal_nav)
  - [Work workspaces](#work-workspaces-workspaces)
  - [Behavior](#behavior)
- [Mobile: custom tabs and overflow selector](#mobile-custom-tabs-and-overflow-selector-h55)
- [Decision-only applications](#decision-only-applications)
- [Association-aware domain pages](#association-aware-domain-pages)
- [Back navigation on record pages](#back-navigation-on-record-pages)

## Principle

Every navigation decision is a function of **effective capabilities,
role-derived event access, and association facts** (is this account on an
enterprise judge roster? a linked sponsor rep?),
never of the illustrative `role` string (`apps/api/src/modules/access/role.ts`
computes a single-priority `role` for *display* only — admin > judge > sponsor
> staff > participant — and explicitly says it must never gate a permission
check). A multi-capability account keeps every relevant destination
simultaneously; nothing is hidden to make room for something else, and there
is no role switcher.

`GET /api/me` also returns `isEnterpriseJudge`, `isSponsorRep`, and the
effective capability set precisely so navigation can check association and
permission facts independently — the single `role` field collapses a sponsor
rep who also judges to `"judge"`, which would hide their sponsor workspace if
nav gated on `role` instead. The mobile My Projects tab needs only event access (`canSeeMyQueue` in
`apps/mobile/lib/tabs.ts`), no capability or role name.

## Web: personal area + workspaces

### Stable personal area (`PERSONAL_NAV`)

The personal sidebar exposes, in this order, **Home**, **Help desk** (with a help desk
capability), **Projects**, **Contacts**, **My applications** and **My profile**.
The **Workspaces** group (label and divider) only renders when at least one workspace has a visible item. Home opens Event (`/event`) and groups Schedule (`/timetable`)
and Inbox (`/inbox`) in a shared internal navigation row. The inbox's "Unread
only" toggle (`/inbox?view=unread`) and its notification settings
gear (`/inbox/preferences`; the old `/inbox?tab=preferences` redirects there)
sit in one control row above the messages.
Schedule opens on today, else the next day with activities, else the event's
first day; a day stepper in the grid header moves between days, and phones
show the day as a list.
Projects groups My projects (`/my-project`), Gallery (`/gallery`) and the project list (`/projects`): Manage projects for staff with
`projects:read` or `projects:edit`, plain Projects for representatives and room
judges who only read it (`projectsTitle` in `lib/nav.ts`, H55). Reviews have no
tab of their own: `queue:admin` and sponsor representatives get the Evaluation
and Score columns, the evaluation filter and the reviews export in the project
list, and `/queue/reviews` redirects there. All record routes share the reading presentation and expose editing explicitly. The sidebar
keeps the parent selected on every grouped route, including records, and Home
retains the unread indicator. Existing URLs and bookmarks remain valid. Sibling views share the same
PageLayout content width and parent header/navigation tracks, including loading
states. Record titles and route-specific controls sit below those tracks.

A **pure applicant** has no role-derived event access, operational capability,
or room-judge/sponsor-rep association (`isPureApplicant` in `session.tsx`).
Contacts and the profile's Wallet section hide; Home omits Inbox and the personal Projects entry links
straight to `/gallery` (`personalProjectsNavItem`, applied by the sidebar and quick search), so no
client redirect flashes `/my-project` first; a direct visit to `/my-project` still lands on the gallery. Projects itself hides while the gallery has no
public opening (`hideWithoutGallery`), since it would lead nowhere; `/gallery`
then says that a project needs a confirmed place and links to My applications.
API audience and capability checks still govern every destination.

**Agenda** (es "Agenda", gl "Axenda", en "Contacts"; `/people`, #935,
address-book icon) is the attendee's event diary:
the people and sponsor stands they scanned, in People and Companies tabs.
There is no people directory to browse. It needs only current event access,
like Inbox, and no capability. It sits just above My profile,
where each person decides whether to share a public profile with the people
who scan their badge. See [`diary.md`](./diary.md).

**My profile** (`/settings/profile`, H28, #1083) holds the Wallet, as the
mobile Account tab does. It is a settings page (`docs/ui-standard.md` T4,
`SettingsLayout`): the section navigation sits beside the open section from
`lg` up and is the page itself (an index) below it. `?tab=` names the section:
`public` (Public profile), `mentoring`, `attendance` (RSVPs to meals and
activities; always available with event access, with an explicit empty
state), `wallet` (ticket and badge, the share image, Certificates),
`account` (identity, language, shirt size, dietary preferences, Security,
Active devices, Roles, Legal) and `danger` (Danger zone, on its own).
`?tab=personal` and `?tab=preferences` open `account`.
Each part shows only when its API serves the account: passes unless a pure
applicant, Certificates and Public profile with current event access, Roles
with at least one role; a section left empty is dropped. One section is
mounted at a time: editable ones save from the `ContextualSaveBar`, and
leaving one with unsaved edits asks first.
`/wallet` redirects to `?tab=wallet`, keeping the email's `add=` (Next forwards the query).

`/event` is the default landing destination after sign-in and verification.
It answers "what now?" in this order, and each part disappears when it has
nothing to say:

1. **For you**: what this person has pending, most urgent first. The team was
   called and which room to go to (live, over the personal stream), a place to
   confirm, an application unsent, in review or on the waitlist (or an open
   form, for an account that has none), the RSVPs still open without an answer
   (one row, with the first to close, H59), and a project not submitted with its
   deadline. Application items show only without event access, and the
   invitation to apply never reaches judges, sponsor representatives or staff.
2. **Now** and **Later**: the program's current activities and the ones sharing
   the next start, with the program's own rows, linked to `/timetable`.
3. The event-phase countdown, which names what ends, then public announcements,
   challenges and sponsors.

Home only points: the full program stays in `/timetable`, and applications and
projects are handled in their own pages. Explicit return paths still win.

My projects stays visible to every admitted participant. Projects have one
draft-to-submitted lifecycle and one team roster (H19/H20). Live queue status appears
inside the relevant project record, rather than as a separate destination.
`/my-queue` remains a compatibility redirect for saved links. Participant project
details use `/my-project/:id` for drafts, submitted content, the team and queues.
The server-rendered `/gallery` and `/gallery/:id` use the API’s event phase and
audience policy; navigation does not grant gallery access. Both gallery routes
retain the application shell when signed in and public navigation otherwise.
The public landing links to the gallery once it is open to the public. The Home `/event` view
links to the pending item or current activity in Applications, Projects and
Schedule, and never lists their full contents. Challenge records retain the same
Home navigation for signed-in viewers and return to `/event`; anonymous visitors
return to the public landing.

### Work workspaces (`WORKSPACES`)

Six capability-gated groups, object first: Overview, Participation, Companies,
Judging, Event and, last, Control (reports, audit and configuration). Every role
gets the same tree, trimmed by capability (H8). Each nav item and its page `h1`
share one name, and so does every back arrow that leads to it
(`apps/web/src/lib/back-names.test.ts`). A group never takes the name of one of
its items. A workspace renders only when at least one of its items is
visible; each visible item still checks its own capability so a workspace
never over-grants access.

| Workspace | Items | Visible when |
| --- | --- | --- |
| Overview | Stats (`/logistics/stats`) | `logistics:stats`, `statistics:manage` or a shared Statistics panel |
| Participation | People (`/users`, with its views), Applications, Manage projects (Projects for readers without `projects:*`) | People: any capability of one of its views (below); Applications: `applications:review`, `applications:decide` or `applications:manage`; Manage projects: `projects:read`, `projects:edit`, or an assigned-judge/sponsor-rep association, exactly what the page admits (`judge:panel` without a room opens nothing there; the project form and rules live in `/projects/settings` only: the settings search entries point there, and `/projects/form` and `/settings/event?tab=projects` redirect to it) |
| Companies | Company portal (`/sponsor-logistics`) | Sponsor reps or any capability that opens one of its staff views (see [Sponsor logistics](#sponsor-logistics)); company and challenge management live in this portal |
| Judging | Queue operations (`/queue`, *Queues* in the sidebar), Judging desk | Queue operations: `queue:operate`, `queue:admin`, `judge:panel`, `sponsors:manage` or a sponsor-rep association (Plan and Room setup tabs: `queue:admin` only); Judging desk: `queue:operate`, `queue:admin`, `judge:panel` or an assigned-judge association |
| Event | Schedule (`/schedule`, with its views), Announcements, Campaigns (`/campaigns`), Screens (`/tv/control`) | Schedule: any capability of one of its views (below); Announcements: `announcements:manage`; Campaigns: `campaigns:read`; Screens: `tv:control`. Representatives without a staff view book their hours from their portal; `/schedule` takes them there (H68) |
| Control | Reports, Audit log, Event settings, Libraries, Translations (`/translations`), Roles (`/permissions`) | Reports: `users:write` or `projects:edit`; Audit log: `audit:read`; Event settings: any of `event:manage`, `venue:manage`, `wallet:manage`, `presence:manage`, `invites:manage`, `queue:admin` (judging hours), each section individually gated (H8); Libraries: `intolerances:manage` for the catalogs, `helpdesk:manage` for the Categories tab; Translations: any capability that edits multilingual content (`TRANSLATION_CAPABILITIES`), each content type gated by its own; Roles: `permissions:manage` |

#### Object views (`?view=`)

People and Schedule are objects with views, declared once in
`apps/web/src/lib/object-views.ts` and rendered with `ObjectViewsNav` beside the
title. A view the caller may not open, or none named, opens their first one;
with no view at all the page denies access.

| Object | View (`?view=`) | Opens with |
| --- | --- | --- |
| People `/users` | All (none) | `users:read` reads the full directory; `accredit:scan`, `presence:scan` and `logistics:stats` read the operational roster; `activity:scan` alone reads the limited scanner list (H22, H25) |
| | Presence (`presence`) | `presence:scan` or `logistics:stats` |
| | Hours (`hours`) | `presence:scan` |
| | Certificates (`certificates`) | `presence:manage` |
| | Helpers (`helpers`) | `helpdesk:manage` or `helpdesk:coverage` |
| | Invitations (`invites`) | `invites:manage`; `sponsors:manage` sees sponsor links only (#929) |
| Schedule `/schedule` | All (none) | `schedule:read` (view only) or `schedule:manage` |
| | Attendance (`attendance`) | `activity:scan` or `logistics:stats` for the figures and the table; `exports:run` for the export |
| | RSVP and diets (`rsvp`) | `logistics:stats` or `meal-plans:export` |
| | Company talks (`talks`) | `schedule:manage` or `sponsors:manage` |
| Enterprises `/enterprises` | All (none), Merchandising (`merch`), Stands (`stands`) | Reached from the Company portal |

Moved addresses that need no logic are listed in `apps/web/src/lib/redirects.ts` and served by `next.config.ts` `redirects()`
(query strings are forwarded); a `page.tsx` stub remains only where a redirect rewrites a query value, reads a path
parameter or the session (`/logistics/presence`, `/logistics/rsvps`, `/sponsor-merch`, `/logistics`).

Old addresses redirect to their view: `/logistics/presence?tab=` overview to
`presence`, hours to `hours`, people to All, certificates to `certificates`;
`/logistics/accreditation` to All; `/logistics/activities` and
`/logistics/meals` to `attendance`; `/logistics/rsvps` to `rsvp` (keeping
`tab=diets`); `/users/invites` to `invites`; `/company-tags` to `stands`;
`/logistics/presence/:userId` to the person's record, `/users/:id?tab=attendance`.
`/logistics` itself opens the live dashboard (`/logistics/stats?tab=during`) for
`logistics:stats`, otherwise the first People or Schedule view the caller can open.
The helpers directory also stays in the help desk at `/help-desk/helpers`.

The company portal's settings (`/sponsor-faq`) open from the gear in the
Enterprises header: an object's settings live with the object (owner decision 3).

#### Challenges

Company and challenge lists are reached from their Company portal views, not
from separate sidebar destinations. The whole challenge row opens
the challenge record, `/challenges/:id`, where it is edited (H44). The record
gathers what used to be spread across pages: besides Content, Judging, Winners
and Publication, holders of `queue:admin` and the company's representatives see
its **Queue** (the judging queues that hold it, each opening `/queue/queues/:id`)
and its **Reviews** (opening `/projects?challenge=:id` for the full list).
The global evaluation list lives in the Projects workspace. Sponsor
representatives opening `/challenges` land on the portal's Challenges view;
staff can still open the existing route directly, but the portal is the only
Companies workspace destination.

#### Sponsor logistics

`/sponsor-logistics` is the Company portal and the sole destination in the
Companies workspace. Its views sit beside the title, with the open view's
actions on the same row. Opening a company keeps its record below that tab bar.

| View (`?tab=`) | Shows |
| --- | --- |
| Company (`company`) | One representative's company, or a list of their companies; staff with `sponsors:manage` see all companies and can create one |
| Merchandising (`merch`) | The representative's companies' merchandise |
| Challenges (`challenges`) | Their challenges |
| RSVP (`rsvp`) | Their people's RSVPs |
| Talks (`schedule`) | Their talk slots |

Staff views are gated per capability and show the data in their scope: sponsor
managers see every company's merchandising, challenges and talks; `queue:admin`
and `challenges:manage` can open the shared Challenges sheet; `logistics:stats`
can open the RSVP overview. Talks show every company's programme for staff.
Representatives see their companies' content. The Company tab opens their only
company directly, or lists the companies they can open; staff with `sponsors:manage`
see the global list and can create from the portal heading. `/sponsor-merch`
redirects into the portal.

The web navigation uses Phosphor concept icons: `Flag` for Reports and `Log`
for the Audit log. Coverage remains in the Help desk gear menu.

Users shows **Invite user** as its header action to holders of `invites:manage`
(H10).

Invitations are a People view (`/users?view=invites`), reached from Users for
holders of `invites:manage`, and from an enterprise's header for holders of
`sponsors:manage`, who see and create only sponsor links (#929).
The invitation list and its record inspector stay together in that view (#777).

A representative of exactly one company, without `sponsors:manage`, sees the
Company portal destination as **My company**, opening the Company tab
(`ownCompanyPortalNavItem`); its company page has no back link (H73). The entry
moves to the personal area, right after Home (`withOwnCompany`), and leaves the
Companies workspace (`isOwnCompanyMoved`) in the sidebar. Home's
**For you** adds a row for that company while it has pending items, with the
nearest deadline, linking to its page. A representative of several companies
gets the same place in the navigation: **My companies**, right after Home,
opening the Company tab's list (`useOwnCompanies` gives `"several"`); see
[Sponsors](./sponsors.md#representatives-of-several-companies-h44-h68-h72).
A representative does not see the personal **Projects** entry unless they are
also building a project (`hideForSponsorRepWithout`): their company's projects
and the gallery live in the Projects workspace. **My applications** stays for
everyone, so a representative can always reach or start an application.
Page instructions longer than 280 characters start folded (`PageInstructions`).
For the same reason the public page shows its apply button and open
applications only to visitors who are signed out or may still need a place. Everyone else's navigation is unchanged.

`BackLink` names the previous in-app page by the `main h1` captured when it was
left, except an immersive page (`data-immersive-page`, the onboarding intro):
that entry is never named, so Back falls back to the canonical parent.

The enterprise detail page (`/enterprises/[id]`) has Summary (default for
representatives), Profile (default for sponsor managers) and Members for
`sponsors:manage` and the enterprise's own representatives, plus Tags for
`sponsors:manage` only (#935). Overview, Invitations, Challenges and Judges are
not tabs: `?tab=overview` renders Profile, `?tab=challenges` Summary,
`?tab=judges` Members, and `?tab=invitations` sends sponsor managers to
`/users?view=invites` (others see Profile). A link to a tab the caller may not see
renders their default tab.

The admin wildcard (`*`) passes every capability check and therefore sees
every workspace and every item (`apps/web/src/lib/session.tsx`).

### Behavior

- The shell exposes one `main#main-content` and a first-focusable Skip to
  content link. The sidebar list is a named navigation landmark. Public landing
  sections have anchor links under “On this page”, visible only while focused;
  activating one focuses the heading and then scrolls it below the sticky top
  bar, because the links collapse once focus leaves them and shift the layout. The embedded Home overview does not
  introduce another main landmark.
- Path changes focus the destination main without moving the viewport during
  browser history restoration; forward navigation starts at the top. Initial
  loads, same-page anchors and query-only filters keep their native behavior.
- Group labels fold with Enter/Space. Mobile sheets expose every authorized destination, close after
  selecting a link, and retain native modal Escape/focus restoration.
- Safari follows its own keyboard preference: Option-Tab includes native links;
  enabling **Safari → Settings → Advanced → Press Tab to highlight each item on
  a webpage** makes plain Tab include them. Keep destinations as native links.


- The sidebar is flat (`docs/ui-standard.md` §1): each workspace is a group
  label with every authorized leaf listed under it. A group label folds its
  group; the group holding the active route is always open. Folded groups are
  remembered per account (`localStorage` key
  `hackos-sidebar-collapsed:<userId>`, via
  `readCollapsedGroups`/`writeCollapsedGroups` in `lib/nav.ts`). The icon rail
  (`Sidebar collapsible="icon"`) and the mobile sheet never fold, so every item
  stays directly reachable.
- On phones the control that opens the sheet starts the page's title row, below
  any shell notice; `PageHeader` always reserves its width
  (`--shell-trigger-room`), so no title starts under it. The public shell has no
  such control and sets that room to 0. A header built without
  `PageHeader` (a person's profile) puts the way back in `BackRow`, or the
  control covers the arrow and takes its taps.
- The account row in the sidebar footer shows the full name and email as a
  tooltip only when the row cuts them (or the rail hides them).
- A destination is listed only for callers its page admits: the item's gate
  and the page's gate match (`nav.test.ts`, "nav offers only what the page
  admits").
- Sidebar labels are one or two words in every language. A destination whose
  page title is longer sets `navTitle` (a shorter message key) on its
  `NavItem`; `nav.test.ts` enforces the length for es/gl/en.
- One name per destination: `nav.ts` and the page `h1` reference the same
  message key. `/timetable` (the read-only one every participant uses) and
  `/schedule` (the editor) are both **Schedule** (es and gl "Programa"); no
  multi-destination workspace is labeled with one of its own items.
- `/timetable` (one route for signed-in and signed-out viewers, rendered by
  `PublicScheduleView`; `/horario` redirects to it) get a client-side audience filter (H59 follow-up,
  `components/public/schedule-audience-filter.tsx`) whenever the caller's own
  feed from `/api/public/activities` contains audience tags —
  the API projects each item's tags to that caller's accessible segments, and
  its options are derived from those distinct `audiences` tags (plus a
  `staff` pseudo-segment for empty-audience items, kept available when the API returns staff-only projection metadata), never a separate role or
  capability lookup, so it can only ever offer segments the viewer already has
  access to. A pure participant sees only the participant option. A second,
  independent filter by activity kind (`components/public/schedule-kind-filter.tsx`)
  is grouped in the same FilterMenu whenever the feed spans more than one `ACTIVITY_KINDS`
  value, mirroring the mobile app's kind filter (open to everyone there too —
  `docs/mobile/schedule.md`). The Manage Schedule table
  (`app/(app)/schedule/schedule-dialogs.tsx`'s `useScheduleFilters`) offers the
  same filter over the full, unfiltered `ACTIVITY_KINDS` list rather than what
  happens to be present, since a staff editor also needs to find kinds with
  zero items scheduled yet.
- Every href in `nav.ts` is a stable, published URL: existing deep links and
  bookmarks must keep working without a redirect.

## Mobile: custom tabs and overflow selector (H55)

The reusable shell's public contract is documented in
[`router-tabs.md`](./router-tabs.md). This section records the hackOS-specific
capability mapping and pseudo-tab policy; it is not a replacement for the
component API reference.

`apps/mobile/lib/tabs.ts` computes `primaryTabs()`/`overflowTabs()` from
effective capabilities plus the `/api/me` accreditation and queue-membership
facts. Every platform uses the custom Expo Router shell in
`components/router-tabs.tsx`, with iOS 26+ Liquid Glass surfaces and solid
surfaces on earlier iOS and Android. Five total destinations are rendered
directly on compact layouts; tablet-width layouts can fit up to six before the
separate `Others` circle is needed. The full route registry remains mounted so
hidden destinations stay routable:

- **Non-operator account**: schedule, **Diary** (#935,
  [`diary.md`](./diary.md); People and Companies segments only, with no
  directory to browse, opened directly with `?view=companies`; the direct tab is
  `app/(tabs)/diary/`, its own Stack for the native header and search) and
  **Account** are direct, with **My Projects** (tab key `queue`, labeled
  **Projects** in the tab bar so it fits, H19/H20) always
  added: every account in the event-access shell can open it before any queue
  entry, and the live queue status appears inside each project record, so five fit
  directly. Wallet
  is not a tab: every account opens it from the wallet button in Account's
  top-left corner, as an overlay whose close button is that same button (H28);
  it has no route. Notifications are not a tab either: the Schedule header bell (with an unread
  badge) presents the inbox as a sheet, and every notification setting lives in
  Account → Notifications (H51, H59); the sheet's gear dismisses it and
  navigates to `/(tabs)/others/account?highlight=notifications`, so the tab bar
  selection follows the pathname to Account.
- **Operator** (any of `accredit:scan`, `presence:scan`, `activity:scan`, or
  the admin wildcard): the daily shift tools take the bar — schedule,
  **Scanner** (NFC waves icon, with explicit camera fallback) —
  scanning must never sit behind an ellipsis. Activity scanners open individual scanners from Schedule, where scannable items have an RFID indicator and filter. Schedule remains selected while an activity scanner is open; selecting it returns to the schedule. In the vertical side column
  (foldable) the bar holds at most five direct destinations before its
  overflow circle, however tall the window is. The separate
  **"Others" overflow selector** (only when more than five destinations)
  holds My Projects, Diary, Account, and any queue operations destination as pseudo-tabs. Account's
  Statistics destination is the staff operations hub for the person finder,
  scan history, and sync reconciliation. Holders of `sponsors:manage` (with or
  without a scanner capability) also get Account → Staff → Company tags, to
  link NFC tags and wristbands to companies (#935, `mobile/diary.md`); it is not a
  tab. Company-tag links `/s/<code>` (`app/s/[code].tsx`) open outside the
  session guard and resume after sign-in.
- **Queue-only operator** (`queue:operate`, `queue:admin`, or `*`, without a
  scanner capability): Queue operations is a direct tab alongside Schedule; My Projects, Diary and Account move to Others when the set
  exceeds five. If
  the person also has a scanner capability, Queue operations joins Others so
  Scanner stays directly reachable.

Account is always the last overflow destination (`overflowTabs()` order:
Queue, Diary, Queue operations, Account) and therefore the entry nearest the
thumb. SwiftUI's bottom-anchored `Menu` lists its first action closest to the
trigger, so iOS passes `nativeMenuOrder(overflowIds)` (reversed); Android's
card menu renders the array top-to-bottom as is (H55).

The "Others" slot is a **dropdown selector**, not a screen. It is a
direct custom button in its own perfect circle; it does not need fake
`role="search"` semantics or a full-width layer over another tab. iOS uses
`@expo/ui/community/menu`'s native SwiftUI `Menu`, with a 64pt bar, a 64pt
circular control, and 16pt horizontal display padding (tablet-width layouts
use a slightly thinner 56pt surface and can fit up to six direct
destinations). Android renders the same trigger geometry but skips
`@expo/ui`'s Android path: its Jetpack Compose `DropdownMenu` fallback is a
plain system list with none of SwiftUI `Menu`'s card chrome, so
`components/opaque-router-tabs.tsx`'s `AndroidOverflowMenu` instead
reproduces that card look by hand — an anchored `Modal` + `GlassView` panel
(the same recipe `ScheduleFilterPanel` uses), positioned from a
`measureInWindow` reading of the trigger circle, and takes the same
`fallbackColorScheme` `OpaqueRouterTabs` already resolves for the rest of the
bar — light or dark with the system everywhere, forced dark over the
scanner's own camera view (`isDarkScannerSurface`) — so the card's surface,
text, and dividers always match the screen it floats over. iOS's native
`Menu` needs no such prop; UIKit adapts it to the system appearance itself.
Selecting an item navigates to the corresponding overflow pseudo-tab with the
same replacement contract below; both menu implementations mark the current
overflow section as the selected row.

Selection simulates tab navigation
(`apps/mobile/lib/operations-navigation.ts`
`resolveOperationsNavigationAction`): picking the section already on screen
is a no-op (except Account subpages, which return to the profile), and picking another always `router.replace()`s — a tab switch,
never a stack push — so overflow screens don't stack duplicates and back
behavior stays sane. Direct tabs use the headless Expo Router tab state
(`JUMP_TO`) and emit `tabPress`, preserving each tab's stack and its
scroll-to-top/live-activity handlers; deeper screens inside a section still
push normally on top of it. Pathname matching normalizes Expo Router route groups first
(`/others/...` vs `/(tabs)/others/...`).

The direct Account tab and its overflow-menu entry target
`/(tabs)/others/account` (H55). On mobile, Account settings and their
nested details are pushed above the tab navigator. Back returns to the
previous settings page or Account. The tab still targets the profile from
the foldable rail, tab scrubbing and hardware keyboard shortcuts.

Section classification covers the whole Others stack: `queue`, `diary` and
`operations` own their route (plus `others/team/*`, opened from queue
operations), and every other `others/*` page (Wallet, RSVPs, notification settings,
reminders, announcements, Storage, Statistics, Company tags, Legal, Delete
account, scan log, people and person details) is an Account
subpage. The Others circle therefore stays on Account — and navigating
programmatically to `/(tabs)/others/account` selects it — for as long as the
user is anywhere inside Account.
A direct Account tab uses the same rule through `RouterTabItem.isActive` (an
optional per-tab predicate overriding the default href prefix match, for both
the selection lens and the selected state), so it is not highlighted on
queue/diary/operations pages that share the `/others` prefix. The Others circle
shows the account photo on every Account subpage.

A saved person's profile (#935) is the root-level `app/people/[id].tsx`,
pushed above the tabs from either diary placement (direct tab or Others), the
same way `app/schedule/[id].tsx` sits above Schedule; its back action falls
back to `/` when there is nothing to pop.

A company (H44) is the root-level `app/companies/[id].tsx`
(`components/company-profile-screen.tsx`), pushed from a challenge's company
row, a schedule item's companies or speaker subtitle, and a person's company
row; the transparent native header gets the company name on scroll. Its
representatives open `people/[id]`, its challenges `projects/challenge`, its
activities `schedule/[id]`.

The direct surface is one continuous scrub surface: on touch-down the Liquid
Glass selection lens follows the finger in real time, including across several
tabs. On release, the tab whose cell contains the final finger coordinate is
selected with the same replacement semantics; navigation never fires midway
through the drag. The gesture runs through native gesture-handler/Reanimated
worklets so JS-thread stalls do not make the lens jump. The separate Others
circle remains its own menu (native on iOS, hand-rolled on Android — see
above) and is not part of the scrub sequence.

`RouterTabs` also publishes its geometry through `useRouterTabBarInsets()`.
Routes rendered by its `TabSlot` can use `contentBottomInset` for
`paddingBottom`/`scrollIndicatorInsets.bottom`, and `tabBarHeight` plus
`tabBarBottomPadding` when positioning controls above the bar. The hook tracks
the platform safe area, so consumers do not need to duplicate device-specific
bottom constants. Screens that keep iOS
`contentInsetAdjustmentBehavior="automatic"` should use the companion
`useRouterTabBarScrollBottomInset()` for `contentContainerStyle.paddingBottom`;
it removes the safe-area portion UIKit already contributes while preserving the
full clearance on Android.

`OVERFLOW_TAB_KEYS` and the exhaustive descriptor maps in
`apps/mobile/lib/overflow-tabs.ts` are the single source of truth for these
destinations. `operations-navigation.ts` derives both its route type and its
pathname classification from that source; it must never introduce a parallel
union or a default destination. Adding an overflow page therefore requires a
key plus its icon, route, and localized-label descriptors (enforced by
TypeScript `Record`s). `operations-navigation.test.ts` iterates every declared
key and verifies grouped/ungrouped pathname recognition, same-section no-op,
Account child returns, all cross-section replacements, and entry from outside
the overflow stack.
This guards every new destination without requiring someone to remember an
extra hand-written navigation case. Keep this registry free of React Native
runtime imports so its contract tests remain deterministic outside Expo.

The `operations` and `team` child layouts have their own Stack on every device: overflow
destinations are header-less pseudo-tabs, and the parent Stack hides its header for them, so
there is one navigation bar.

Every native Stack, including the root one that hosts `schedule/[id]` and
`people/[id]`, spreads `nativeStackScreenOptions` from `components/navigation.ts`
(`headerBackButtonDisplayMode: "minimal"`). On iOS 26 a chevron-only back item
is a circular Liquid Glass button; a back title widens it into a capsule.
The previous route keeps its localized title so pointer hover can reveal where
Back returns; do not override `headerBackTitle` with an empty string. A route's
own compact title can stay hidden without erasing that return label.
A route that sets no title would show its file name, "scan/person/presence/[id]", so the shared
options start with an empty one (`test/stack-titles.test.ts`); name every pushed page
with its `title` option or `useBackMenuTitle`.
The long-press back menu is off (`headerBackButtonMenuEnabled: false`): it
lists previous screens by title, and a detail pushed over the tab navigator
would offer the route group's name, "(tabs)". So that name never surfaces,
`app/(tabs)/_layout.tsx` also titles its root-stack screen after the active
tab (`tabLabelKeyForSegment`). Pushed screens keep that native item. A route opened from a cold deep link has
nothing to pop, so it hides the native item and sets `headerLeft` to
`components/header-back-button.tsx`, which calls `safeBack`. UIKit pads a
custom bar item horizontally: a 44 pt-wide view becomes a capsule, while the
bare symbol with `hitSlop` becomes the same circle.

## Decision-only applications

`applications:decide` is a first-class Applications workspace capability. A
decision-only account can discover and open the protected application list and
form metadata, then use Outbox and Sent decisions, but it never receives form
builder, review, score, note, or response-edit controls solely from that
capability.

On an application, the tabs are Review, Waitlist, Outbox and Sent decisions; the form
(`applications:manage`) and duplicates (`applications:review`) are settings
behind a gear beside the status capsule. Search and answer filters carry across
the four tabs; the review modal walks the list as it was when opened.

## Association-aware domain pages

Several domain pages gate access on association facts (`isEnterpriseJudge`,
`isSponsorRep`) in addition to capabilities, because a judge or sponsor
rep can be granted access to a domain without holding the matching
capability directly — the backend already authorizes them through the
association (`enterprise_judge_links`, sponsor-rep links), so the frontend gate must
check the same fact or it strands them on a client-side "no access" screen
despite a working API.

- `apps/web/src/app/(app)/judging/judging-workspace.tsx` — `canUse`/`canJudge`
  (`apps/web/src/lib/judging-workspace.ts#workspaceAccess`) fold in
  `isEnterpriseJudge` alongside `judge:panel`/`queue:operate`/`queue:admin`.
- `apps/web/src/app/(app)/projects/page.tsx` — `canView` folds in
  `isEnterpriseJudge` for judges (rather than `judge:panel` alone) and
  `isSponsorRep` for sponsors (rather than `me?.role === "sponsor"`, which
  collapses to `"judge"` for a sponsor rep who also judges — see
  [Principle](#principle)). `GET /api/repos`
  (`resolveRepoScope` in `apps/api/src/modules/projects/routes.ts`) scopes
  correctly for both already; only the frontend gate needs to match.
- `apps/web/src/app/(app)/sponsor-logistics/layout.tsx` and
  `apps/web/src/app/(app)/enterprises/page.tsx` gate on `isSponsorRep`.
  `apps/web/src/app/(app)/queue/rooms/page.tsx` does not: pooling a
  room into an enterprise is `queue:admin` only.
- Queue operations (`/queue`) is one destination with three tabs (`?tab=rooms`
  the default, `?tab=queues`, and administrator-only `?tab=configuration`):
  the rooms, the queues themselves, and room setup (H46). The Queues tab is the only place a judging
  queue that no room serves is reachable, and the only place a queue is named
  or merged into a shared one. For `queue:admin` it is also where the rooms are
  planned ([queue-operator.md](queue-operator.md#queues-and-plan)); `?tab=plan` opens
  it. Its scope is the caller's own —
  `GET /api/queue/groups` returns every queue for `queue:admin`/
  `sponsors:manage` and only their own enterprises' for a sponsor rep.

Event settings (`/settings/event`) is the settings template
(`docs/ui-standard.md` T4): a section nav grouped as General (event, dates and
times, venue, brand, notifications, Discord, editions), Participation (onboarding), Access
(invites, wallet) and the danger zone, beside the open section on desktop; on
mobile the nav is the index and a section opens with a back link to it (#932):
`?tab=event|dates|venue|brand|notifications|discord|editions|onboarding|invites|wallet|danger`.
`notifications` merges activity reminders and Live Activities
(`event:manage`) with judging alerts (`queue:admin`) under one save bar (H8).
Object settings live with their object: project rules and form at
`/projects/settings` (gear on Projects), certificate types, policy and
presence at `/certificates/settings`.

Saved links keep working: `?tab=schedule` opens `dates`, `judging` and
`liveActivities` open `notifications`; `projects`/`projectForm` redirect to
`/projects/settings`, `certificates`/`presence` to the certificates pages.
With no `?tab=`, or one the caller cannot manage, the first section opens on
desktop and the index shows on mobile. The URL is the only state, so
selecting writes nothing back. Dirtiness is tracked for the open section only;
leaving it with unsaved edits — back link, sidebar, browser Back/swipe-back or
unload — asks for confirmation (`useUnsavedChangesGuard`; browser Back is
guarded only here, via the opt-in `guardBrowserBack`: a sentinel history entry
is pushed once while dirty and consumed by the popstate confirm. Other users of
the hook, e.g. the profile and application builder, guard links and unload only).

Brand (`/settings/event?tab=brand`, `brand:manage`) shows the slots of the viewed edition's brand and uploads, replaces and deletes their files ([brand](./brand.md), #2138).

Editions (`/settings/event?tab=editions`, `event:manage`) lists the installation's editions with Make current, Close (confirmed, with its consequences) and Reopen, and creates draft editions. The edition selector lives in the account menu and shows only when more than one edition exists; a closed edition shows a non-dismissable read-only notice in the shell.

Judging hours are in Event settings (`/settings/event?tab=dates`) and retain
the `queue:admin` gate. `/queue/settings` redirects to the judging alerts
(`/settings/event?tab=notifications`). `/queue/rooms` remains available as the room setup page;
it is embedded in Queue operations' Room setup tab and has no sidebar entry of its own.

The Home overview keeps the active countdown without a separate milestones list.
Public and authenticated event views share a sponsor logo grid, sorted by ascending
enterprise priority (1 first); sponsor websites open in a new tab. Home sibling
pages keep a consistent content width. Schedule search and categorical filters share
the standard ListToolbar/FilterMenu; long activities remain in the hourly grid,
with category metadata and an internal daytime scroll position.

The program requests the audience-aware feed with session credentials from the
configured app origin; CORS reflects only trusted app origins for this endpoint.
Anonymous public/TV consumers keep the credential-free feed. Project creation is
the primary action of the Projects page header.

Gallery and challenge records share the persistent app route layout with the personal
pages. That layout chooses public chrome only for anonymous record visitors, so
switching My projects/Gallery preserves the sidebar instance. The page header reserves
the default control height even while an asynchronous primary action is loading.

Gallery navigation streams six skeleton cards while the API read is pending. Cards
reserve two summary lines and group challenge previews with their disclosure count;
team avatars and the project action share the footer. My projects loads its private list in
the browser: the session cookie belongs to the API origin, so a Next server render cannot
authenticate it and would bounce signed-in people through `/login` in a loop.

Audit response links (H53) resolve into Review for reviewers, or the matching
Outbox/Sent decision workspace for decision-only staff. They preserve the
response query parameter through client navigation and reload, including when
the viewer can also manage the form builder.

## Help desk (H61–H67)

The web personal sidebar adds **Help desk** (`/help-desk`) for any of
`HELPDESK_REQUEST`, `HELPDESK_OFFER` or `HELPDESK_COVERAGE`. Its entry shares
one selector: My requests with request capability, Open and My assignments with
offer capability plus server eligibility. The Support team directory remains
one labeled sibling link with the live count of available people. Opening hours
(`/help-desk/hours`, `HELPDESK_MANAGE`), Coverage
(`HELPDESK_COVERAGE`) and My support profile (server eligibility, including
accepted mentors before confirmation) stay in the header menu. The latter
opens `/settings/profile?tab=mentoring` (`?tab=help-desk` resolves there too); `/help-desk/profile` redirects there.

Published `/help-desk/requests` and `/help-desk/inbox` entries render the same
selector. `?tab=mine|open|claims` restores selection; request-row links preserve
the originating list URL for the labeled return action. The inbox URL defaults
to Open, other entries to the first authorized view. Numeric notification links
at `/help-desk/requests/:id` remain readable under API authorization. Published
helpers use `/help-desk/helpers/:userId`, rendering the shared public profile.

Mobile exposes **Help desk** as a direct tab during the event for
`HELPDESK_REQUEST` or `HELPDESK_OFFER`. Participants land on their own/team
requests; helpers land on their inbox. The browsable helper directory and
other authorized views remain reachable alongside, including both request
and helper views for an account holding both capabilities. Contacts/Diary
moves to overflow when the tab budget is tight; Scanner stays direct for
staff. Coverage-only accounts retain an entry to coverage without gaining
request or helper actions.

The tab implementation must keep the exhaustive route/overflow registry,
selection and return behavior, and notification deep links consistent.
The tab key is `help-desk`, with the `lifepreserver` icon and `helpDesk`
label. The home, Support team and Coverage live in `/(tabs)/help-desk`. Requests and
profiles are pushed above the tab navigator. The overflow pseudo-tab is
`/(tabs)/others/help-desk`, first in overflow order. It is offered for any of
`HELPDESK_REQUEST`, `HELPDESK_OFFER` or `HELPDESK_COVERAGE` and promoted ahead
of Projects and Contacts when direct space is available. The home selects
participant requests, helper inbox or the dual-capability view as appropriate.
The root `/helper-profile` editor and `/help-topics` modal remain separately
routable. Coverage requires `HELPDESK_COVERAGE`; request actions follow the
server's viewer permissions.

The mobile helper profile is the root `/helper-profile` route, with access
resolved by `GET /api/me/helper-profile` eligibility. An eligible accepted
mentor without event access can sign in to prepare that profile while the
event tabs remain guarded. Publication/profile fields and availability have
separate saves. Explicit help desk publication makes the helper and stated
schedule browsable without creating a diary contact or changing networking
sharing consent (H61–H63).

The Logistics `/logistics/rsvps` destination is labeled **RSVP y dietas** in both the sidebar and page header, and holds the RSVP and Dietas views ([`catering-rsvp.md`](./catering-rsvp.md#rsvp-and-diets-page)).

At the end of Event data, Mobile Account shows RSVP only when the API offers an activity to the person’s roles. It opens personal RSVP answers at `/others/rsvps`, using the same root-stack push and native back navigation as notification preferences (H59, H55).

## Back navigation on record pages

Every drill-down record page has one return control: `BackLink`
(`apps/web/src/components/common/back-link.tsx`) in `PageHeader`'s `context`
slot (`ProjectsSectionHeader` and the help desk pages use the same one).

- **Where it goes.** `href` is the record's canonical parent and the label is
  that parent's name. `lib/in-app-history.ts`, installed once by
  `InAppHistoryTracker` in `app/(app)/layout.tsx`, stamps every `pushState` /
  `replaceState` with its position and remembers the URL. If the entry
  just below the current one is the parent's pathname, the link calls
  `router.back()`, so the list returns with its search, filters, page and
  scroll. Otherwise it is a plain link to `href`.
- **Direct opens never dead-end or leave the app.** A new tab, deep link,
  refresh or an entry the app did not create is unknown to the tracker, so the
  link goes to the canonical parent. A record that replaced its list entry
  (single-project redirect) is not mistaken for a pushed one. Arriving from a
  different page than the parent (a user opened from the audit log) also goes
  to the canonical parent, never to a page the label does not name.
- **No history writes at the target.** If the current URL already equals `href`
  the click does nothing. Modified clicks (new tab) are left to the browser.
  Unsaved-changes guards intercept the click as for any link.
- **Tabs and filters inside a record use `replace`** (`useUrlTab`), so they add
  no history entries and one Back leaves the record.

| Record route | Canonical parent |
| --- | --- |
| `/challenge/:id` | `/event` (public: `/`) |
| `/applications/:id` | `/applications` |
| `/audit/:id` | `/audit` |
| `/campaigns/:id` | `/campaigns` |
| `/campaigns/:id/deliveries/:deliveryId` | `/campaigns/:id` |
| `/campaigns/:id/pieces/:pieceId` | `/campaigns/:id` |
| `/challenges/:id` | `/sponsor-logistics?tab=challenges` |
| `/enterprises/:id` | `/enterprises` (none on a representative's only company) |
| `/gallery/:id` | `/gallery` |
| `/my-applications/:id` | `/my-applications` |
| `/my-project/:id` | `/my-project?view=all` |
| `/projects/:id` | `/projects` |
| `/people/:userId` | `/people` |
| `/queue/queues/:id` | `/queue?tab=queues` |
| `/queue/reviews/:entryId` | `/projects` |
| `/users/:id` | `/users` |
| `/permissions/:roleId` | `/permissions` |
| `/help-desk/requests/:id`, `…/requester`, `/help-desk/helpers/:userId` | the originating list or request (`?from=`) |

`/applications/response/:id` and `/logistics/presence/:userId` are redirects
and have no header; the latter opens the person record's Attendance view
(`/users/:id?tab=attendance`), the one person record (H22-H24).
`/permissions/:roleId` is the role record (Permissions, Members and Rules
views) and returns to `/permissions`, whose views are Roles, Rules and Deleted
(H8).

### Dates and times

`?tab=dates` is the event's calendar: one row per date, grouped by the day it
falls on and ordered by time, with undated rows last. A row opens in place to
change its date, one at a time, and moves to its new day when it closes; until
the save it shows the previous date. `event:manage`, `presence:manage`,
`queue:admin` and `applications:manage` each show their own rows;
`applications:manage` alone does not open the section. Quick search finds each
date by name, opening on its row.

The common entry time, project creation and project submissions follow the event
start, hacking start and hacking end. Their row says so, and opening it offers
that or a date of its own. An undated row proposes the day of the closest date
before it; that day is saved only once a time or day is picked.

All rows save together through `PATCH /api/event/dates`
([event configuration](./event-config-wallet.md)).

The People All view also serves accreditation and presence operators with the capability-limited roster; legacy `?view=accreditation` links resolve to All.
