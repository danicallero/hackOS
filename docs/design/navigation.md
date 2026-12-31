# Navigation

Which destinations each person sees on the web and in the app, what opens them, and where Back goes.

| Surface | Data | Rendering |
| --- | --- | --- |
| Web | `apps/web/src/lib/nav.ts`, `lib/object-views.ts`, `lib/sponsor-logistics.ts` | `components/layout/app-sidebar.tsx`, quick search |
| Mobile | `apps/mobile/lib/tabs.ts` | `apps/mobile/app/(tabs)/_layout.tsx` |

## Principle

A destination depends on **effective capabilities, current event access and association facts**, never on the
`role` string of `GET /api/me`, which only exists to be displayed (H8, H55). `isSponsorRep` is such a fact: a
member of a company, who also judges its challenges (H46). The admin wildcard (`*`) passes every capability
check.

- An account with several jobs keeps every destination of each. Nothing hides to make room, and there is no
  role switcher.
- A destination is listed only for callers its page admits (`nav.test.ts`). A page that a representative can
  use checks `isSponsorRep` beside its capability, as the API does; otherwise it strands them on "no access".
- One name per destination: the nav item and the page `h1` use the same message key, and so does every back
  arrow that leads there (`back-names.test.ts`). `/timetable` (read by everyone) and `/schedule` (the editor)
  are both Schedule.
- Every href is published. Old ones must keep working: see [Moved addresses](#moved-addresses).

## Web: personal area

`PERSONAL_NAV`, in this order:

| Item | Opens | Who |
| --- | --- | --- |
| Home | `/event`, with `/timetable` and `/inbox` as sibling views | Everyone; Inbox needs event access |
| My company / My companies | The Company view of the portal | A representative without `sponsors:manage`. It leaves the Companies workspace |
| Help desk | `/help-desk` | Any of `helpdesk:request`, `helpdesk:offer`, `helpdesk:coverage` |
| Projects | `/my-project`, with `/gallery` as a sibling | Everyone, except a representative without a project |
| Contacts | `/people`: the people and company stands this person scanned ([diary](../features/diary.md)) | Current event access |
| My applications | `/my-applications` | Everyone |
| My profile | `/settings/profile` | Everyone |

A **pure applicant** has no event access, no operational capability and no company or room (`isPureApplicant`
in `session.tsx`). They see no Contacts, Inbox or wallet passes. Their Projects entry goes straight to
`/gallery`, and hides while the gallery has no public opening.

**My profile** is a settings page with `?tab=`:

| Tab | Holds |
| --- | --- |
| `public` | Public profile |
| `mentoring` | Support profile, request alerts and availability; only for people who can offer help |
| `attendance` | Answers to meals and activities |
| `wallet` | Ticket and badge, share image, certificates |
| `account` | Identity, language, shirt size, diet, security, devices, roles, legal |
| `danger` | Account removal |

Each part shows only when its API serves the account, and a tab left empty is dropped (`profile-sections.ts`).
`personal` and `preferences` open `account`; `help-desk` opens `mentoring`.

## Web: workspaces

`WORKSPACES`, after the personal area. A workspace shows only when one of its items does.

| Workspace | Item | Opens with |
| --- | --- | --- |
| Overview | Statistics (`/logistics/stats`) | `logistics:stats`, `statistics:manage` or a shared statistics panel |
| Participation | People (`/users`) | Any capability of one of its [views](#object-views) |
| | Applications (`/applications`) | `applications:review`, `applications:decide` or `applications:manage` |
| | Projects (`/projects`), "Manage projects" for project staff | `projects:read`, `projects:edit` or `isSponsorRep`. `judge:panel` alone does not open it |
| Companies | Company portal (`/sponsor-logistics`) | Any capability of its [views](#sponsor-logistics), or a representative |
| Judging | Queues (`/queue`) | `queue:operate`, `queue:admin`, `judge:panel`, `sponsors:manage` or `isSponsorRep` |
| | Judging (`/judging`) | `queue:operate`, `queue:admin`, `judge:panel` or `isSponsorRep` |
| Event | Schedule (`/schedule`) | Any capability of one of its [views](#object-views) |
| | Announcements (`/announcements`) | `announcements:manage` |
| | Emails and social (`/campaigns`) | `campaigns:read` |
| | Screens (`/tv/control`) | `tv:control` |
| Control | Reports (`/reports`) | `users:write` or `projects:edit` |
| | Audit log (`/audit`) | `audit:read` |
| | Event settings (`/settings/event`) | Any capability of one of its [sections](#event-settings) |
| | Libraries (`/settings/libraries`) | `intolerances:manage`; `helpdesk:manage` for Categories |
| | Translations (`/translations`) | Any capability that edits multilingual content; each content type checks its own |
| | Roles (`/permissions`) | `permissions:manage` |

A sidebar label is one or two words in every language, not counting an "and" between them; a longer page title gets a `navTitle`. A page without
an entry of its own is listed in the `activePaths` of the one it belongs to. `nav.test.ts` checks both.

An object's settings live with the object, behind its gear: projects (`/projects/settings`), certificates
(`/certificates/settings`, `presence:manage`), the company portal (`/sponsor-faq`).

### Object views

People, Schedule and Enterprises have `?view=` views, declared once in `lib/object-views.ts`. A view the
caller may not open, or none named, opens their first one; without any, the page denies access.

| Object | View | Opens with |
| --- | --- | --- |
| People `/users` | All | `users:read`; `accredit:scan`, `presence:scan`, `logistics:stats` and `activity:scan` read a list the API trims (H22, H25) |
| | `presence` | `presence:scan` or `logistics:stats` |
| | `hours` | `presence:scan` |
| | `certificates` | `presence:manage` |
| | `helpers` | `helpdesk:manage` or `helpdesk:coverage` |
| | `invites` | `invites:manage`; `sponsors:manage` sees and creates only company links (#929) |
| Schedule `/schedule` | All | `schedule:read` (read only) or `schedule:manage` |
| | `attendance` | `activity:scan`, `logistics:stats` or `exports:run` |
| | `rsvp` | `logistics:stats` |
| | `diets` | `meal-plans:export` |
| | `talks` | `schedule:manage` or `sponsors:manage` |
| Enterprises `/enterprises` | All, `merch`, `stands` | `sponsors:manage` |

### Sponsor logistics

`/sponsor-logistics` is the Company portal, the only destination of the Companies workspace. A view shows
everything to staff with its capability and only their own companies to a representative
(`lib/sponsor-logistics.ts`). That is decided per view, so a member who is also staff for one thing keeps
their company's side of the rest (H55).

| View (`?tab=`) | Staff capability |
| --- | --- |
| Company (`company`) | `sponsors:manage` |
| Merchandising (`merch`) | `sponsors:manage` |
| Challenges (`challenges`) | `sponsors:manage`, `queue:admin` or `challenges:manage` |
| RSVP (`rsvp`) | `logistics:stats` |
| Talks (`schedule`) | `schedule:manage` or `sponsors:manage` |

- Representatives book their talk hours here; `/schedule` brings them to it (H68).
- A challenge is edited in its record, `/challenges/:id` (H44), which also holds its queues and reviews for
  `queue:admin` and the company's representatives.
- A company's own page is described in [web screens](../web/screens.md#company-page-h73); representatives of
  several companies in [Sponsors](../features/sponsors.md#representatives-of-several-companies-h44-h68-h72).

### Queues

| `/queue?tab=` | Holds | Who |
| --- | --- | --- |
| `rooms` (default) | The rooms of the event | `queue:operate`, `queue:admin`, `judge:panel` |
| `queues` | Every judging queue, also one that no room serves; the only place to name or merge queues, and to plan the rooms ([queue operator](../features/queue-operator.md#queues-and-plan)) | `queue:admin`, `sponsors:manage`; a representative sees their companies' |
| `configuration` | Room setup (also at `/queue/rooms`) | `queue:admin` |

### Event settings

`/settings/event?tab=`, each section with its own gate (H8). With no `?tab=`, or one the caller cannot manage,
the first section opens on desktop and the index shows on phones (#932).

| Group | Sections |
| --- | --- |
| General | `event`, `editions`: `event:manage`. `dates`: `event:manage`, `presence:manage` or `queue:admin`. `venue`: `venue:manage`. `notifications`: `event:manage` (reminders, Live Activities) or `queue:admin` (judging alerts). `brand`: `brand:manage`. `discord`: `event:manage` |
| Participation | `onboarding`: `event:manage` |
| Access | `invites`: `invites:manage`. `wallet`: `wallet:manage` |
| Danger zone | `danger`: the admin wildcard |

`schedule`, `judging` and `liveActivities` still open their section; `projects`, `projectForm`, `certificates`
and `presence` redirect to the settings of their object. The edition selector is in the account menu and shows
only when there is more than one edition.

### Dates and times

`?tab=dates` is the event's calendar: one row per date, grouped by day and ordered by time, with undated rows
last. A row opens in place, one at a time, and moves to its new day when it closes. `event:manage`,
`presence:manage`, `queue:admin` and `applications:manage` each show their own rows; `applications:manage`
alone does not open the section.

The common entry time, project creation and project submissions follow the event start, hacking start and
hacking end. Their row says so, and opening it offers that or a date of its own. An undated row proposes the
day of the closest date before it, saved only once a time or day is picked. All rows save together through
`PATCH /api/event/dates` ([event configuration](../features/event-settings.md#event-dates)).

### Applications

The views of an application form are Review, Waitlist, Outbox and Sent decisions; the form
(`applications:manage`) and duplicates (`applications:review`) are behind a gear. `applications:decide` alone
opens Outbox and Sent decisions, and never gives builder, review, score, note or answer-editing controls.
Audit links to a response (H53) open the view the reader is allowed to use.

### Moved addresses

`lib/redirects.ts` lists the ones that only change path; `next.config.ts` serves them and forwards the query
string, which matters for reminder emails (`/wallet?add=`). A `page.tsx` stub remains only where the redirect
rewrites a query value, reads a path parameter or needs the session: `/logistics`, `/logistics/presence`,
`/logistics/presence/:userId`, `/logistics/rsvps`, `/sponsor-merch`.

## Mobile: tabs

Schedule comes first and Account last; the daily tool of a shift is never behind `Others`.

| Person | Tabs |
| --- | --- |
| Can scan (`accredit:scan`, `presence:scan`, `activity:scan`) | Schedule, Scanner, then the rest |
| Operates queues and does not scan | Schedule, Queues, then the rest |
| Anyone else | Schedule, Projects, Help desk, Contacts, Account |

Help desk needs one of the help desk capabilities. Wallet and notifications are not tabs: one opens from
Account, the other from the Schedule header (H28, H51). How many tabs fit, the `Others` menu, back behavior
and page titles are in [mobile navigation](../mobile/shell.md).

## Back navigation on record pages

Every drill-down page has one return control: `BackLink` in the `context` slot of `PageHeader`.

- **Origin first.** It returns to the page the person came from inside the app, cross-links included, and is
  named after that page's `h1`. `router.back()` keeps its search, filters, page and scroll
  (`lib/in-app-history.ts`).
- **Canonical parent otherwise.** A new tab, a deep link, a refresh, or an entry the app did not create goes
  to `href`, named `label`. An immersive page (`data-immersive-page`, onboarding) is never named as an origin.
  `useOrigin={false}` always takes the parent.
- **No history entries of its own.** Tabs and filters inside a record use `replace` (`useUrlTab`), so one Back
  leaves the record. If the current URL already equals the target, the click does nothing. Unsaved-changes
  guards intercept it like any link.

The parent is the list the record belongs to. The ones that are not obvious:

| Record | Parent |
| --- | --- |
| `/challenge/:id`, `/companies/:id` | `/event`; the landing for an anonymous visitor to a challenge |
| `/challenges/:id` | `/challenges` for staff, `/sponsor-logistics?tab=challenges` for representatives |
| `/campaigns/:id`, `/campaigns/:id/deliveries/:deliveryId`, `/campaigns/:id/pieces/:pieceId` | `/campaigns`, or its Templates for one of a template |
| `/enterprises/:id` | `/enterprises`; none on a representative's only company |
| `/my-project/:id` | `/my-project?view=all` |
| `/queue/reviews/:entryId` | `/projects` |
| `/help-desk/requests/:id`, `/help-desk/helpers/:userId` | The originating list or request (`?from=`) |

## Sidebar behavior

- Group labels fold with Enter or Space. The icon rail and the phone sheet never fold, so every destination
  stays reachable there; the sheet closes after choosing a link.
- On phones the control that opens the sheet starts the page's title row. `PageHeader` reserves its width
  (`--shell-trigger-room`, 0 in the public shell). A header built without `PageHeader` puts the way back in
  `BackRow`, or the control covers the arrow and takes its taps.
- Views that share a header (Home, Projects, the portal) keep it mounted in their layout, with the same
  content width while they load.
