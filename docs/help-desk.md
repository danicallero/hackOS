# Help desk (H61-H67)

Participants ask for help; mentors, sponsor representatives and staff offer
it. Endpoint shapes for clients live in
[`help-desk-contract.md`](./help-desk-contract.md); route schemas in
`/documentation` carry the same rules. Module:
`apps/api/src/modules/helpdesk/`. Tests: `apps/api/test/helpdesk/`.
Migration: `0901_help_desk.sql` includes the complete unmerged PR schema, challenge routing and FCFS edits.

## Who can do what (H8)

| Capability | Seeded on | Grants |
| --- | --- | --- |
| `helpdesk:offer` | Mentor, Sponsor, Organizer, Volunteer, Event Director | Own helper profile and availability, helper inbox, claim/release/resolve |
| `helpdesk:request` | Hacker, Event Director | Browse helpers, open/cancel/resolve own requests |
| `helpdesk:coverage` | Organizer, Hacker Experience, Event Director | Coverage view (H67) |
| `helpdesk:manage` | Hacker Experience, Event Director | Rename, merge and delete unused catalog categories (Libraries › Categories); set the opening hours (H64) |

**Eligibility.** A helper is eligible while they hold `helpdesk:offer`, or
have an accepted or confirmed application response to a form whose granted
role carries it. Application roles are granted only on confirmation
(H15), so the second clause is what lets an accepted mentor prepare their
profile right after acceptance (H61) without event access. Eligibility is
evaluated on every read: an ineligible helper's card disappears from
browsing, routing and coverage even if it was published, and they cannot
claim. The catalog (`GET /api/helpdesk/topics`) also accepts eligible
helpers for the same reason; `POST` (adding a category) is limited to eligible
helpers and `helpdesk:manage`, so requesters get 403 `helper_not_eligible`.

**Public role.** Cards and expanded profiles expose `visibleRoleName`: the highest-position assigned visible, non-deleted role, using the same identity projection as badges. Hidden roles are never exposed. This label is independent of routing kind; sponsor company stays in `affiliation`.

**Kind** (routing/coverage category only): `sponsor` when the person belongs to an enterprise
(`sponsors`), else `mentor` when they hold, or were accepted for a form
granting, the default Mentor role (`seed_key`, whatever its name), else `staff`.

## Helper profile (H61) and availability (H62)

`helper_profiles` stores only the explicit publication (`published`,
`published_at`). Name, photo, headline and bio are projected from `users` and
`user_public_profiles`, never copied. The helper profile is the public profile:
the bio and every other field are edited only in the public profile editor, and
`PUT /api/me/helper-profile` takes `published`, `topicIds` and, optionally, `challengeIds` (any eligible helper: the visible challenges, plus the hidden ones of their own company for sponsor representatives, they want alerts and inbox limited to, stored in `helper_profile_challenges`; omitted keeps the set, `[]` clears it, unknown ids, and hidden ones outside the caller's own company, are 400). Optional `ownChallengesOnly` (sponsor representatives only, else 400; omitted keeps it, stored in `helper_profiles.own_challenges_only`) limits them to every challenge of their company, including ones added later, and overrides `challengeIds`; with no challenges yet they get no requests, and it stops applying when they no longer represent a company. Turning publication on also sets the public profile's `directory_visible` in the same transaction (audited as `directoryVisible`); unpublishing never unshares. `GET` adds `suggestedInterval` (hacking window, else event window) for prefilling availability, plus `challengeIds`, `challenges`, `challengeOptions`, `company` (null unless they represent one) and `ownChallengesOnly`. `PUT /api/me/helper-profile/availability` rejects (400 `availability_before_window`) an interval starting before `suggestedInterval.startsAt`; with no window there is no limit. The helper
detail (`GET /api/helpdesk/helpers/:userId`) returns the directory's own entry
as `profile`, honoring the person's per-field switches; publication is the
consent for help desk readers, who also get the CV (while `share_cv` is on)
and photo routes for that helper. Publishing does not change
per-field sharing switches; publishing enables `directory_visible`, and sharing a public
profile alone does not publish a helper card. The card follows the public profile's
surname and photo switches; the photo route serves a published helper's photo
to anyone with a help desk capability while the photo switch is on.

Publishing does not need any category: a helper with none is a generalist and is a candidate for every request (H65). While published, the categories also appear
as `helpTopics` on the person's #934 public-profile card (`DirectoryEntry`)
for the people who scanned them.

Availability is a set of dated intervals, replaced as a whole (≤30, each
≤24 h, no overlaps). It is a statement of intent only: venue presence comes
from H24 door scans (`time_logs`, latest scan is `in`), and neither creates
the other. Availability starts no earlier than hacking and may continue through
midnight after the final hacking day in the event timezone. The event window
is the fallback when hacking dates are absent; no dates means no date bounds.
Personal intervals remain limited to 24 actual hours, including clock changes.
The event's dates can move after somebody states their hours: both editors leave
out or cut what falls outside (`availabilityWithin` in `packages/shared`), since
the API refuses the whole replacement for one such interval.
A helper's own availability and topic edits are not audit events; publishing
or unpublishing is. Successive staff availability edits coalesce in the audit
trail under the same bounded edit policy as draft autosaves (see
`audit-trail.md`).

In My profile → Mentoring the intervals are drawn as one line per event day, one
under the other, on a continuous time axis. Drag across a line to mark a stretch
(30-minute steps) and carry on to the next line to cross midnight (21:00 to 03:00
shows on both days); drag a marked stretch to move it or either edge to change its
time; press it without dragging to edit or remove it; press an empty spot or the
day's plus button to add with the dialog. The time before hacking starts is
hatched and cannot be marked. A stretch drawn over existing ones absorbs them (a
19:00–21:00 over 08:00–20:00 leaves 08:00–21:00) as long as the result stays within
24 hours. The Add availability button and the keyboard-activated stretches are the
keyboard route. On touch, a swipe scrolls and a short hold picks up a stretch or an empty
spot; the calendar of the schedule shares this (`usePickUp`). A helper's page shows the same lines read-only.

## Category catalog

`help_topics` is one self-service list shared by profiles and requests, like
the university picker: eligible helpers and catalog managers can add a category, and
equivalent names (case, accents, spacing; `name_key`) resolve to the existing
row instead of a duplicate. "Other" is not a row — requests carry `other`, shown as Unspecified —
and its translations are reserved. `helpdesk:manage` renames categories and
merges duplicates (profiles and requests move to the one that stays, see
[Merging values](./form-libraries.md#merging-values)).

## Opening hours (H64)

`helpdesk_open_windows` holds the dated windows in which the help desk accepts
**new** requests ("opens with the hacking, continuous until day X, reopens
at..."). No rows means always open (`configured: false`). `PUT
/api/helpdesk/schedule` (`helpdesk:manage`) replaces the whole set (≤30
windows, each ending after it starts, no overlaps; an empty list clears it)
and is audited as `helpdesk_schedule` / `replaced` in the same transaction;
repeating the stored windows writes nothing. `GET /api/helpdesk/schedule`
(any signed-in person, event access not needed) returns `configured`, `open`
(server clock), sorted `windows`, `nextChangeAt` (next window start when
closed, end of the current continuous opening when open; touching windows
count as one) and `suggestedInterval` (hacking window, else event window).
Outside the windows only `POST /api/helpdesk/requests` is refused (409
`helpdesk_closed`, checked in the creating transaction, `details.nextChangeAt`
when known); claims, resolution, canceling or editing existing requests,
browsing and helper settings are unaffected. Idempotent retries of an
already created request replay the original response. Writes wake the
payload-free `domain:helpdesk` refresh.

## Browsing (H63)

`GET /api/helpdesk/helpers` lists published, eligible, real (non-fixture)
helpers, leaving out people whose companies are all unpublished (their profile
answers 404 too), with categories, stated schedule, `scheduledNow`, `present` and
`availableNow` (actual presence; the stated schedule is advisory). Exposing `present` for published helpers is a
deliberate H63 requirement; nobody else's presence is exposed. Browsing
creates no diary contact and returns nothing beyond the card. Without `limit`
the whole list comes back; with `limit` (1-200) and `offset` the same
ordering is sliced and `total` is added.

## Requests (H64-H66)

A request always belongs to one person, the requester (H64): there are no
team requests, and teammates neither see nor act on each other's requests
(0902 dropped `help_requests.repo_id`). Opening one requires event access. At
most one request is active (open or claimed) per person (a partial unique
index plus a locked check), so
double submits cannot open two. Canceling withdraws the request and keeps its
audited history; it does not physically delete the record.

**Routing (H65)** runs once, at creation, inside the creating transaction:

1. The audience is every listed helper currently present at the venue,
   excluding the requester. Planned availability intervals do not gate it.
2. Without Other, helpers knowing **any** requested category are notified
   (`routing: matched`).
3. With Other, or when no audience member matches, the whole audience is
   notified (`fallback`).
   A helper who chose challenges (`helper_profile_challenges`, any eligible
   helper; none means every request) is a candidate only for requests about one
   of those challenges, and their inbox and claims follow the same set. A
   representative with `own_challenges_only` is a candidate only for requests
   about any of their company's challenges, with the same effect.
   Sponsors of the request's `challenge` match regardless of category, in
   addition to category matches.
3b. `preferSponsor` requires a selected challenge. With at least one available
   sponsor from that challenge’s company, only those sponsors are notified (`routing: sponsor`); otherwise routing continues
   as above. A limited sponsor also sees and claims only requests about their
   challenges in the inbox (others answer 404).
4. An empty audience leaves `routing: none`. The request still appears in
   every helper's open inbox; nobody is notified later automatically.

Each notified helper gets a `help_request_recipients` row and one inbox +
push notice (category `helpdesk`, email never). Helpers see every open
request in `GET /api/helpdesk/inbox?scope=open` in first-come, first-served
order (`queued_at`, then id); `viewer.notified` marks the ones routed to them.
The inbox keeps its caps without `limit` (100 for `team`, 50 for `mine`); with
`limit` (1-200) and `offset` it pages the whole set and adds `total`.
`scope=team` lists every claimed or resolved request of the edition whoever
claimed it (claimed first, then most recent; a challenge-limited helper only
sees their challenges plus their own claims), so all mentors see what is
covered and what was closed; `scope=mine` stays the caller's own claims. On
mobile, the helper status view splits `scope=team` + `scope=open` into four
collapsible sections — **Claimed by you** (`claim.helper.userId === me.id`),
**Claimed** (other helpers' claims), **Available** (`open`) and
**Closed** (`resolved` / `cancelled`) — while web keeps one table with a
"Handled by" filter. Open requests carry `queuedAt` and `queuePosition`
(1-based among all open requests).

**Editing (H64).** The requester can `PATCH` an open request
(same fields and validation as creation; `challengeId` and `preferSponsor` keep
their stored value when left out, and clearing the challenge also clears the
sponsor preference). The row is locked `FOR UPDATE`, so a
simultaneous claim and edit serialize: an edit after a claim answers 409
`help_request_already_claimed`, a claim after an edit takes the edited request.
Editing sets `queued_at = now()` (end of the queue; `created_at` is unchanged),
re-runs routing and notifies only helpers who were not already recipients.
It is broadcast once; the requester's own edit is not an audit event. On the
web, requesting and editing share one side panel; editing states that consequence
beside Save instead of asking for a second confirmation, and closing a changed
draft goes through the shared discard guard.

**Lifecycle.**

```text
open ──claim──▶ claimed ──resolve──▶ resolved
  ▲               │
  └───release─────┘
open / claimed ──cancel (requester)──▶ cancelled
```

- **Claim** (H66): a published, eligible helper picks `on_my_way` (to the
  requester's stated location) or `meet_at` with a location. The request row
  is locked `FOR UPDATE`, so exactly one concurrent claim wins and the rest
  get 409 `help_request_already_claimed`. A retry by the winner with the same
  meeting returns the claim without another notice; the route also has an
  `Idempotency-Key` guard. Helpers cannot claim their own
  request. Changing the meeting means release and claim again.
- **Release**: only the claimer; back to `open`, the requester is
  told, the original audience is not notified again.
- **Resolve**: only from `claimed`, by the claimer or the requester.
- **Cancel**: requester, from `open` or `claimed`; a claimer is told.

**Requester profile and presence.** `GET /api/helpdesk/requests/:id` adds
`requesterProfile` (the requester's directory entry) for helpers the request
was routed to, its claimer and `helpdesk:manage` (only for requesters with a
request in the current edition), only while the requester
shares their public profile; the requester's photo and CV routes open for the
same viewers. A resolved request is a presence checkpoint at `resolved_at`
for the claimer and the requester (see the logistics section of
`docs/api/logistics.md`): it never creates presence by itself.

Every transition a helper makes (claim, release, resolve) is audited
(`help_request` entity) in the same transaction; the requesting side opening,
editing or cancelling its own request is not. Every transition broadcasts `helpdesk.request.changed` `{requestId, status}`
to the personal stream of the requester, the routed helpers and the
claimer, plus a payload-free `domain:helpdesk` refresh.

## Coverage (H67)

`GET /api/helpdesk/coverage` counts listed helpers (mentor, sponsor and staff
alike) scheduled in each slot of the range (default: the event window), by
kind and by category. Default windows widen the requested step to keep at most 500 slots, and the response reports the effective step; explicit ranges over the limit return 400. For the current moment it separates `scheduled`, `present`
(H24) and `available` (actual presence, independent of schedule), per category too, and lists categories of open
requests that no available helper covers.

## Realtime and notifications

- `domain:helpdesk` (`SSE_TOPICS.HELPDESK`): payload-free refresh for any
  help desk mutation, including `/api/me/helper-profile`; subscribing needs a
  help desk capability. Helper-profile writes also wake `domain:directory`,
  since they change the shared bio and `helpTopics`.
- `helpdesk.request.changed` on `user:<id>`.
- Notification templates `push.helpdesk.*` in
  `packages/shared/locales/*/email.json` (`request`, `requestOther`,
  `onMyWay`, `meetAt`, `released`, `cancelled`, `resolved`); the help desk sends no
  email. A request's notice has its place and the first 140 characters of its
  description, a released one who can't come, and a cancelled one where the helper was
  going. Payloads carry `kind` and `requestId` for deep links.

## Account removal and export (H54)

Anonymization deletes the helper profile (categories and availability cascade)
and routed-audience rows, clears `help_topics.proposed_by`, and detaches the
person from requests: their requests lose description, location and
requester and are canceled if active; a claim they held returns to `open`. The data
export includes `helperProfiles` (one per edition) and the requests they opened.

## Categories and staff edits

The catalog is also a mentor's list of areas (`GET /api/me/mentor-profile`
reads the same categories). `GET /api/helpdesk/topics/manage` (`helpdesk:manage`)
lists every category with `helpers` and `requests` counts for the manager in
Libraries › Categories; `DELETE /api/helpdesk/topics/:id` removes a category
nobody uses (409 `topic_in_use` otherwise: merge it).

User management edits a person's helper profile with
`GET/PUT /api/users/:id/helper-profile` and
`PUT /api/users/:id/helper-profile/availability` (`users:read`/`users:write`),
audited with source `admin`. Staff can change categories, challenge alerts and
availability and can unpublish, but never publish: that is the person's own
consent (403 `helper_publish_own_consent`).

## Categories when asking for help

A request form lists only the categories that a published helper who is in
the venue now (door scan, H24) offers: `GET /api/helpdesk/topics` answers
requesters, and any call with `available=1`, with those; eligible helpers and
managers otherwise get the whole catalog. Only eligible helpers create areas
(`POST /api/helpdesk/topics`); managers rename, merge and delete unused ones.

## Who may request help

By default only people with event access may open a request (403 otherwise).
`PUT /api/helpdesk/schedule` takes `eventAccessOnly` (omitted keeps the stored
value, `editions.helpdesk_event_access_only`); `false` lets
any account holding `helpdesk:request` ask. The switch is at the top of
Help desk › Hours and is audited with the opening windows.

## Editions

Help desk data is per edition (`docs/multi-edition-plan.md`). Helper profiles are
keyed `(user_id, event_key)`: a helper published in 2027 is not listed in 2028
until they publish again, and their categories, challenge limits and availability
live in that edition's profile. Helper browsing, coverage, open windows, the
request lists, the helper inbox and routing all use `current_edition()` (the
viewed edition). The category catalog is global, so category proposals and manager
edits are allowed in any edition and a merge re-points rows of every edition.
Writes in a closed edition answer 409 `edition_closed`; the opening-hours
schedule is a current-edition setting.
