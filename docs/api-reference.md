# API reference — module and convention overview

The hand-written tour of `apps/api`: what each module owns, and the
conventions that hold across all of them. It exists because `plan/`,
`architecture.md`, `background-workers.md` and the per-module docs each tell
one slice of the story well — this page is the map between them, plus the
things (capability list, error shape, route-policy kinds) that don't have a
doc of their own.

**This is not a route-by-route spec.** Every route's request/response shape
is generated straight from its Zod schema and served live at `/documentation`
(Swagger UI) — that *is* the API doc; nothing here duplicates it. What follows
is the layer above individual routes: which module owns what, and the rules
every module follows so a change in one reads predictably next to the others.

Functional source of truth: [`plan/historias-hackos.md`](../plan/historias-hackos.md)
(stories H1–H59). Hard invariants: [`plan/07-datos-relevantes-ers.md`](../plan/07-datos-relevantes-ers.md).
If this page disagrees with either, they win.

## Where to start

| Question | Read |
|---|---|
| "What does hackOS do, how do I run it locally?" | root [`README.md`](../README.md) |
| "How is the system deployed — services, networks, scaling?" | [`architecture.md`](./architecture.md) |
| "What's this route's exact request/response shape?" | `/documentation` (generated, not a file) |
| "What does module X own, module by module?" | this page, § Modules |
| "Which capability guards which route?" | [`access-control-route-ledger.md`](./access-control-route-ledger.md) (generated) |
| "How does background work / retries / the outbox work?" | [`background-workers.md`](./background-workers.md) |
| "What changed recently, and why — a specific bug fix's rationale?" | [`audits/implementation-notes.md`](./audits/implementation-notes.md) (historical), [`projects.md`](./projects.md) |

## Shape of the system

Fastify 5 + `fastify-type-provider-zod`, raw parameterized SQL via `pg` (no
ORM — see `architecture.md` §8 for why), Better Auth for sessions, BullMQ +
Valkey for background ticks and realtime fan-out, MinIO (S3-compatible) for
files. Postgres is the only durable source of truth; Valkey and in-memory SSE
subscriber lists are fully disposable (`architecture.md` §4). The API and the
background worker ship as the same image (`apps/api/Dockerfile`) and share
every domain module — the worker just runs `dist/worker.js` instead of
`dist/server.js` and never opens an HTTP listener.

Each domain is a directory under `apps/api/src/modules/<domain>/` exporting
`register<Domain>Module(app)`, wired up in one alphabetical line each from
`src/modules/index.ts`:

```
registerModules(app)
├─ applications    (H11-H15, H27)
├─ certificates    (#1083 attendance certificates)
├─ challenges      (H44, H74)
├─ diary           (#935)
├─ directory       (#934)
├─ event           (H45, H47)
├─ exports         (H54, H56)
├─ form-libraries  (H11/H16 question-owned catalogues)
├─ github          (GitHub App repo linking, activity ranking)
├─ helpdesk        (H61-H67)
├─ identity        (H1-H10)
├─ live-activities (#966 · H38, H25, H26, H59, H19, H22)
├─ logistics       (H22-H28, H59)
├─ notifications   (H50-H53)
├─ onboarding      (edition onboarding)
├─ projects        (H16-H21, H60)
├─ queue           (H29-H42)
├─ realtime        (#892 multiplexed stream)
├─ reports         (H18 content reports)
├─ rsvps           (per-activity RSVPs)
├─ sponsors        (H43-H45, H58, H72, H74)
├─ statistics      (H27)
└─ telemetry       (#544 browser refetch observations)
```

A module owns routes, its own DB access (no cross-module raw SQL — call the
other module's exported function instead), and, if it does background work, a
`registerWorker(name, processor)` call at import time (`lib/queues.ts`).

## Modules

### editions (multi-edition · H8, H53)

The edition catalog and lifecycle: `GET /api/me/editions` (editions the caller may view; clients show a selector only when there is more than one), `GET/POST /api/editions`, `PATCH /api/editions/:eventKey` and `POST /api/editions/:eventKey/activate|close|reopen` (event:manage, audited, idempotent). Closing stops submissions (drafts become `not_submitted`), cancels pending queue entries and open/claimed help requests, ends judging sessions and help windows, and notifies nobody. See [multi-edition plan](./multi-edition-plan.md) and [Edition scope](#edition-scope-multi-edition) below.

### onboarding (HackUDC 2027 onboarding)

Resolves current-edition participant steps from attendance and profile facts, and persists idempotent decisions. See [onboarding](./onboarding.md).

### identity (H1–H10)
Better Auth session lifecycle (`/api/auth/*`, pass-through, exempt from the
route-policy ledger by design), the caller's own profile (`GET/PATCH
/api/me`), authenticated password change (`POST /api/auth/change-password`),
staff user management, and invitations including reusable enterprise and
account links (H9/H10/H43).
Email verification links open the web page with a fragment token. The page
requires an explicit form POST to `/api/auth/verify-email/confirm` from the
configured web origin. The API rejects direct verification GETs, and the POST
invokes Better Auth's supported GET handler internally so its token checks,
session behavior and redirect remain authoritative (H2). A matching active
session is refreshed; Better Auth creates a target-account session when needed.
The landing page uses `Referrer-Policy: strict-origin`: a native form POST then
sends the site Origin for CSRF validation, while no token or return path leaves
in a referrer. Run the browser regression with `VERIFY_API_URL`,
`VERIFY_WEB_URL`, `TEST_DATABASE_URL` (an isolated `_test` database) and
`pnpm --filter @hackos/api test:browser:verify-email` after starting both apps.

Changing a password verifies the current credential in Better Auth, then revokes
all existing sessions and creates a replacement for the browser making the
request; the password and its hash are never included in audit data. Email
invitation listing retains terminal expired, used, and withdrawn records, including
the redeemed account and timestamp for used invitations (`GET /api/invites`
returns a plain array without `limit`, `{ items, total }` with `limit`/`offset`;
`GET /api/invites/directory` pages emails and reusable links together with
`status`, `q`, `sort`/`dir` and per-status `counts`), and the
hierarchical role model is a global reorderable role hierarchy with a tri-state
(ALLOW/DENY/INHERIT) per capability, resolved over each user's own assigned
roles, plus the `ADMIN_ALL` wildcard's "at least one active holder" invariant
(`role-authority.ts`, replacing the retired `permission-graph.ts`). Role catalog reads
load capabilities and members in batches while keeping edition and active-account
filters. Account removal (H54) branches to hard
delete or irreversible migration to a random `anonymous_participants` subject
depending on canonical accreditation. Legacy door/activity/badge references
without accreditation are integrity warnings, not an automatic retention rule.
The original user row and identity bridge are removed; only application answers
explicitly retained by the submitted form version and the system-generated
verified presence total survive. A generic per-account UI-preference store
(`GET/PATCH
/api/me/ui-prefs`, H59) namespaces one jsonb column by view (e.g.
`scheduleTable` holds the Manage Schedule table's column visibility/order) —
a thin merge-patch, not a table per view; the browser also keeps a
localStorage copy for an instant read, and this is what makes the preference
follow the account across devices.

The same role record also carries the independent `event_access` entitlement
bit. The canonical `user_event_access` projection makes `hasEventAccess` true
only for an active, non-anonymized user when any assigned, non-deleted role has
that bit enabled; it is an OR across roles and does not depend on role
visibility, capability grants, application status, or sponsor/
judge relationships. `hasEventAccess` is the single access signal returned by
`GET /api/me` and used by the mobile app. Its illustrative highest-visible
role label is exposed consistently as `visibleRoleName` to web and mobile;
clients never derive an identity or authorization field from a local role
alias. `/api/me` computes its identity,
roles, capabilities, association flags, project/queue flags, and removal state
from one repeatable-read database snapshot, so the bootstrap response cannot
mix values from different authorization moments. Ticket QR/wallet exposure, scanner
eligibility, and physical check-in use the same live query; role transitions
reconcile wallet passes and retain the historical ticket row.

`/api/me` also returns `eventTimezone` (H45/H47), the event's IANA timezone,
readable by any signed-in account (`GET /api/event` needs `event:manage`). Web
and mobile show and accept every date and time as that zone's wall clock, never
the device's; see [Event time](./DESIGN.md#event-time).

`/api/me` also returns `pendingProfileTasks` (#933): `dietary` until an
event-access account gives an explicit dietary answer (its own `PATCH /api/me`
with `foodIntolerances`/`foodIntoleranceNotes`, an empty list included; an
invite claim that explicitly supplies dietary fields (the web form sends them only when shown); or an application form that
asks for dietary data — staff edits through `PATCH /api/users/:id` do not
count; never once dietary data is locked, H7: after an accepted application
it takes one first answer, then only staff change it, and `/api/me` reports
`dietaryLocked`), and
`meal_plan` while a sponsor representative has an open offered
meal without an answer. The meal plan is a facade over per-activity RSVPs ([`catering-rsvp.md`](./catering-rsvp.md)): eligible attendees (never registered participants) read and replace it through `GET`/`PUT
/api/me/meal-plan`; a meal is offered when its activity kind has meal semantics,
its RSVP settings are enabled for the current event key and ask the caller's attendance kind, and it locks `event_config.meal_plan_cutoff_hours`
(24 by default, set through `PUT /api/event` `mealPlanCutoffHours`) before it
starts; responses carry it as `cutoffHours`. `PUT` ignores meals that ended or stopped being offered since the list
was loaded, and locked meals that were never answered. Staff read a sponsor's plan through `GET
/api/users/:id/meal-plan` (`users:read`) and correct it through `PUT
/api/users/:id/meal-plan` (`meal-plans:manage`, same rules but partial: meals left out stay
unanswered and the sponsor's `confirmedAt` is not set; always audited as
`meal_plan.updated`); logistics reads aggregate headcounts and the catering
CSV under `/api/logistics/meal-plans` (see `docs/statistics-dashboard.md`). The
staff profile response includes `isSponsorRep` so the web overview only loads a
meal plan for sponsor representatives, rather than probing non-sponsors and
receiving the expected `403 meal_plan_not_eligible`.

On the web, the `(app)` layout shows a dismissable dialog with one step per
pending task ("Later" hides it for the browser session via `sessionStorage`),
and My profile shows a sponsor-only Meals section plus an explicit "No
restrictions" box; the profile form only sends dietary fields when they were
edited, so saving a name never records an empty dietary answer, and both
refuse a ticked box with nothing chosen (unticked means none); the invite claim uses the
same `DietaryFields` component, so nobody has to type "nothing" into the notes. Both surfaces share
one copy of the meal plan; a save refused because the plan changed
(`meal_plan_incomplete`, `meal_plan_locked`, `meal_not_offered`) reloads it.

Primary-email verification is deliberately not required by Better Auth at sign
in: H1 allows an unverified account to establish a session and use read-only
or preparation surfaces. The shared route-policy layer requires a verified
primary email for authenticated, capability, and contextual event mutations;
the application service repeats the check inside the transaction for
submission. Token-based confirmation and decline routes apply the same check
to the target account while holding its user row lock. Account and preparation
operations that do not advance event state opt out explicitly, and the
generated route ledger records the resulting boundary.

### applications (H11–H15, H27)
Configurable application forms (`applications` table), an applicant's
draft/submit flow with a verified-email gate (a draft is created on entry and
autosaved from the applicant form; a late autosave/read response never
replaces newer local answers), staff review + scoring, batch
and per-response accept/reject decisions, the three confirm/decline paths
(email link, authenticated web, admin override — H15), file uploads for
template `file` fields proxied through an owner-or-staff check (never a
presigned URL). Staff response correction can upload a replacement file under
the applicant's identity with `APPLICATIONS_EDIT_RESPONSE`; the uploaded key
is saved with the corrected answers. Form field key renames explicitly map
old and new keys during the form update, copying existing answers (and sponsor
sharing consent) only when the field kind matches. Old keys remain for
responses' immutable historical form versions. Draft preparation and
uploads remain available before verification; submitting or confirming a
place does not. Owners can permanently delete a never-submitted draft from
**My applications**, including after close and before email verification. This audited, idempotent
operation never deletes submitted responses or drafts returned by staff.
The list, response read and draft-save endpoints expose `can_delete_draft` from the status and
audit history (returning a response clears its submission timestamp).
An actionable draft shows its discard action instead of a duplicate status badge.
The open form also offers discard beside its title on desktop and mobile;
the global email-verification banner is the only verification notice, and
submission stays disabled until verification. Discarding stops new autosaves, waits
for pending writes, deletes the draft and returns to **My applications** without
creating a replacement draft. Failed deletion keeps the form and permits retry.
Decision-makers can return a response to its owner as a draft.
A response owner can retrieve that immutable form snapshot with their answers
even after the form closes; the applicant page renders it read-only unless the
form is open or that returned draft is allowed to resubmit after close.
A confirmed response keeps its application-granted role and live ticket access
only when auto-accept is enabled; otherwise those are revoked until a later
review and confirmation. The decision-maker can optionally allow that one
response to resubmit after the form window closes and auto-accept that next
submission with a fresh confirmation email.
A rejection can instead be decided as **reject and allow resubmission**
(`return_to_draft` on decide/revert/batch decide; `return_on_send`). Like any
internal decision it stays in the outbox, its reason is editable and the
applicant sees nothing until it is sent (individually or in a batch). Sending
returns the response as a draft that can be resubmitted after close, emails the
reason (`application.returned`) and shows it on the draft until resubmission.
Every rejection a response went through before coming back as a draft (this
one, or a rejection later returned with **Return to draft**) is kept in
`application_response_rejections` and listed as `previous_rejections` on staff
reads, so the re-review shows when, by whom and why it was rejected.

Decision waves (H14) group unsent internal decisions per form. Existing pending
decisions start in wave 1. Starting a new wave makes it active for decisions
recorded from then on. `decide`, `waitlist` and their batch variants accept an optional `wave` to file the decision directly in an earlier wave that still has pending decisions. Staff can also make an existing wave with pending
decisions active again. The empty active wave can be deleted, which re-activates the latest earlier wave with pending decisions and frees its number. Changing an already pending decision keeps its wave.
Staff with `applications:decide` can move pending responses between existing
waves. Sending a wave processes only its selected outcomes, and rechecks the
wave on each locked response before sending. Outbox readers can switch between
waves with pending decisions. Communicating the last decision in the active
wave re-activates the latest wave that still has pending decisions, and starts a new wave only when none is left. The form-wide send endpoint defaults
to the active wave if none is given. Until a form has had a second wave the web
hides wave numbers and offers **New wave** in the application settings menu. Single-form statistics include pending acceptances,
rejections and waitlist decisions by wave in the overview, alongside the full status totals.

**Certificate lists (H53).** `GET /api/certificates/participants` and `/issued` filter (`q`, `status`, `universityId`/`guestsOnly`) and sort (`sort`, `dir`) on the server; with `limit` the participants roster also returns `total`, per-status `counts` and the `universities` list. Without `limit` the response is unchanged.

**Paged response list (H13, H14).** `GET /api/applications/:id/responses` returns every
matching response unless `limit` (1-200) is sent; then it returns that page by `offset`
plus `total` for the same filters. Optional filters: `ids`, `status`/`statuses`, `search`
(`include_review_notes`), `wave`, `dietary`, `my_review`, `answers`, `score_op`/`score`; optional
`sort`/`dir` with an id tiebreaker. `GET .../responses/counts` returns totals per status, answer
facet and outbox wave for the same filters, and `GET .../responses/ids` the ids of the whole
filtered set in sort order (select-all, export, prev/next). The web review tab reads pages of
50 and never loads the full list. Decision pool, late-grant, candidate, per-user and form lists
stay unpaged: they are bounded by waves, manual permits, a 20-row cap, one user's forms
and the edition's forms.

**Late submission permits (H10, H12).** Staff with `applications:decide` let an
existing account with no response, or only a draft, submit one form outside its
window (`GET/PUT/DELETE /api/applications/:id/late-grants[/:userId]`, plus
`/late-grants/candidates?q=`; web: the form's gear menu). A permit has an optional
`expires_at` and an `auto_accept` flag (acceptance and confirmation link instead
of review). It skips the window and the waitlist, applies to that form only, is
consumed on submit and is audited as `application_late_grant`. The public form
endpoints return `late_grant: true` to its holder. No notification is sent.
A reusable `participant` invite link (`applicationId` required on create and
edit; options from `GET /api/invites/application-options`) grants the same
permit, without expiry and with review, to every account that redeems it. It
does not open other forms, unlike a participant email invite.

**Waitlist (H11–H14).** Staff switch a form's `waitlist_enabled` by hand to
turn applying into joining a waitlist; a closed window still closes the form
completely. Submitting while `waitlist_enabled` requires `waitlist_ack: true` (the applicant
was told there is no place), else `409 waitlist_required`, and stores the
response as `waitlist`; invited participants and responses staff returned for
a fix are not affected. A waitlisted response holds no place and is not
counted against `capacity`. `POST /api/responses/:id/waitlist` and
`/batch/waitlist` (`applications:decide`) move reviewed or unsent-decision
responses to `waitlist_internal`, an unsent decision like accept/reject: the
applicant still sees `review`. `POST /api/applications/:id/send-decisions`
(`include_accepted` default on, `include_rejected` and `include_waitlisted`
default off) and `send-decision` turn it into `waitlist` and notify the
applicant (`application.waitlisted`). The staff response list identifies whether each waitlisted response joined directly or was communicated by staff, using the recorded transition; missing history leaves the origin unknown. Staff decide a waitlisted response with the
normal `decide` once a place frees up. `POST /api/applications/:id/response/withdraw`
lets the applicant leave the waitlist; it ends as `declined` (audit action
`waitlist_withdrawn`), so staff can still re-accept it. The exit also stamps
`waitlist_withdrawn_at` (equal to `declined_at` until a later decline moves it), which
the statistics overview uses to report `left_waitlist` apart from `declined` (a
place the applicant had been offered) and to keep waitlist exits out of the
confirmation-rate `sent` count. Form deletion removes its responses, reviews,
versions, grants and confirmation tokens transactionally; anonymous-retention
records remain a deliberate deletion boundary. The confirmation-window expirer worker is registered in `applications/expirer.ts`;
its transition implementation lives in `applications/expirations.ts`, not a
request path. The public `applications/service.ts` entry point re-exports the
split form, submission, review, decision, confirmation, response-read and
expirer services; shared transition locks live in `applications/internal.ts`.
Reviewers can find one person's two applications (same DNI, similar names or
emails), dismiss the pair or propose a merge the applicant answers from an
emailed link, keeping one account and deleting the other (or, when one is
already accepted, confirms deleting the other account); see
[`duplicate-applications.md`](./duplicate-applications.md).

Acceptance email links carry their bearer token in a URL fragment so the web
server, referrer and request logs do not receive it. Landing pages do not act on
load. The confirmation button requires a signed-in applicant, and the API checks
that the session belongs to the response owner. Signed-out visitors press
**Sign in to confirm**; after sign-in the landing page checks the link and
confirms without a second click. The decline
route still accepts the email token directly. Each route checks purpose, unused
state, expiry, association with the response, owner and current email while
holding user, response and
token locks. Successful use consumes the token. A repeated request with the same
idempotency key replays its response; another use reports `confirmation_used`
without issuing another Wallet credential. Expired and invalid links have
separate errors. An authenticated owner may still decline through their own
response route after confirming.

The review modal opens on a standard view: `applications.review_hidden_fields` lists the answer keys
hidden by default (set with `PATCH /api/applications/:id`, `applications:manage`, no form-version
bump). Reviewers can reveal everything with **View all details** (editing also shows everything) and
keep their own hidden set in the browser; birth years read as ages in the standard view (H13).
Its header shows **Decide**; the response link, visible answers, editing and export sit in the
**…** menu.

Form fields can belong to a named section via `section_key`, or remain ungrouped
and appear immediately after a section via `after_section_key` (H11). These
properties are mutually exclusive and must reference an existing section.
Ungrouped fields without an anchor appear before the named sections; within each
section or anchored group, template array order applies. Create and partial
update validate the complete resulting template against the sections, and the
anchor is preserved in the immutable form-version JSON alongside the other
field definitions. No database migration is needed for this layout metadata.

The form catalog also supports curated university-degree IDs and city
suggestions. The city picker (`apps/web/src/lib/city-search.ts`) answers from a
bundled offline index of Spanish places first (~1,600, GeoNames, CC BY 4.0; rebuild with
`apps/web/scripts/build-city-data.mjs`), and only when that has no match asks
Photon/OpenStreetMap (`en` for English, `default` for Spanish/Galician, since
the public server rejects `es`/`gl`), then Open-Meteo geocoding if Photon fails
or is empty. Each live service gets five seconds; stale requests are canceled.
It exposes loading, empty and failure states and supports keyboard selection.
Leaving the field never discards the text: a pending search is awaited, an
exact city match is selected, and otherwise the text is kept in the manual
city/province/country fields (H12). City labels are stored as text in one
canonical spelling: `@hackos/shared/places` names a country in Spanish whatever
language it arrived in, including the country's own ("Spain" → "España",
"Polska" → "Polonia"), and each Spanish autonomous
community and province once ("Catalonia"/"Catalunya" → "Cataluña", "La Coruña"
→ "A Coruña"). The picker suggests that form, the API applies
`canonicalCityAnswers` to every stored application and project answer, and
migrations `0209` (countries, communities), `0210` (provinces) and `0211`
(countries in their own language) backfilled
earlier answers. Degree
answers retain the catalog ID. The degree catalog follows the university
catalogue's authenticated-proposal and staff-curation boundary.
Universities and degrees referenced by application answers cannot be deleted,
including drafts and answers tied to older immutable form versions. The routes
return 409 with `details.reason` and `details.code` set to
`university_in_use` or `degree_in_use`. Clients show localized guidance
to consolidate into another catalog value first. Creation and rename
trim surrounding whitespace and collapse internal whitespace. Account
removal detaches degree/university proposal authorship while preserving
catalog entries used by other applicants.

Staff can merge duplicate catalog rows transactionally. Every matching
field in a stored response moves to the retained ID before the duplicate
is deleted. The audited result counts affected responses, including
responses with multiple matching fields (#846).

### projects (H16–H21, H60)
A "project" is a `repos` row; "team" is the set of `submissions (repo_id,
user_id)` rows (`invited`/`active`/`declined`) — there is no `teams` table.
Challenge intent is stored in `project_challenges`; submitted answers are
immutable snapshots tied to a `project_form_versions` row. `GET /api/repos` accepts optional paging, `q`, `submission`, `challengeId`, `memberIds`, `evaluation` and `sort`/`dir`, and returns a per-project `evaluation` to callers with review access; see `docs/projects.md`. Public gallery,
uploads and winner publication are under `/api/public/projects` and
`/api/challenges/:id/winners/*`. Full
detail: [`projects.md`](./projects.md).

### diary (#935)
The caller's private event diary under `/api/me/diary`: people saved by
scanning a badge/ticket (the only way to add a person), and companies collected by
scanning one of their company tags (NFC tag or wristband, QR, or the tag link
`/s/<code>`). Cards are projected live from `directory` and the
public sponsor profile. Full detail: [`diary.md`](./diary.md).

### directory (#934)
Opt-in public profile: the caller's profile (bio, links and a shareable CV)
under `/api/me/public-profile`, the profile and shared-CV reads of people the
caller saved in their diary (there is no listing), and `users:write`
moderation. The account photo (`/api/me/photo`, staff edits through
`POST`/`DELETE /api/users/:id/photo`, read through `GET /api/users/:id/photo`)
lives in identity but follows the profile's photo switch. Full detail:
[`directory.md`](./directory.md).

### helpdesk (H61–H67)
Help desk: helper profiles (`/api/me/helper-profile`, projected from the
public profile so the bio is shared), the self-service category catalog,
planned availability, browsing helpers, help requests with H65 routing to
available present helpers (with admin-set opening hours for new requests), single-winner claims and organizer coverage under
`/api/helpdesk`. Full detail: [`help-desk.md`](./help-desk.md); client
contract: [`help-desk-contract.md`](./help-desk-contract.md).

### challenges (H44, H74)
Sponsor-owned challenge templates bound to an enterprise: draft/published
status, hidden/visible visibility, a scheduled `available_from` reveal,
immutable version snapshots on edit, and winners. Admins control publication;
sponsor reps (via a `sponsors` row on their enterprise, not necessarily an
explicit capability) edit their own challenge's content and judging panel.
`GET /api/challenges/:id/versions` lists those snapshots to the challenge owner
or staff with challenge edit access. `POST /api/challenges/:id/versions/:versionId/restore`
restores one snapshot's editable content, creates another immutable version,
and writes an audit entry in the same transaction. Visibility, reveal timing
and mandatory participation stay as they are; the normal public-content and
judging-panel locks still apply.

### queue (H29–H42)
The judging queue state machine's common path is `waiting → called → in_room →
presenting → completed/disqualified`. It also supports `returned_to_queue`,
`no_show`, `skipped`, and `cancelled`, plus re-entry branches. There is one queue
entry per repo per challenge and a hard
guarantee that a team is never called into two rooms while a member is
occupied elsewhere. Rooms, the auto-call pump tick, judge evaluation (1:1
with a queue entry), and the data behind the venue TV screens (manual mode
selection → default rooms) all
live here. Every queue action writes exactly one history row and emits
exactly one broadcast (`plan/07` invariant 5).

Judges are **enterprise-scoped**, not room-scoped. Every member of a company
judges it (H46); `enterprise_judges` only holds outside judges. The view
`enterprise_judge_links` (`enterprise_id`, `user_id`, `member`) is the union of
both and the only thing that decides who judges: a judge reaches every
challenge that enterprise authored and every room currently serving one.
Contextual queue guards resolve the chain `room → room_queue_groups →
queue_groups.enterprise_id → enterprise_judge_links`. People are managed on the
enterprise (sponsors module); the queue module has no room-scoped judge routes.

Text answers and private judging notes use short-lived, database-clock editing
leases (`judging_field_leases`) scoped to the queue entry and field. The live
panel acquires a lease on focus, refreshes it while that field remains active,
and releases it on blur, an explicit save, or session exit; PostgreSQL expires
abandoned leases after inactivity. The review save transaction verifies the
lease owner before changing a text field, so the browser's read-only state is
not the concurrency boundary. Numeric and choice answers retain the existing
field-level merge behavior.

The web panel (`judging/review-form.tsx`) mounts one form per queue entry.
Leaving an entry — switching teams or navigating elsewhere in the app — makes one save
attempt for edits still in the 800 ms autosave window or held after a failed
save; a field leased by another judge rejects it with an error toast rather
than retrying. Responses requested for a previous entry are dropped. A failed
autosave stays visible with a retry action and pauses autosave until a save
succeeds; while edits cannot be saved (failed save, conflict, offline),
switching teams asks for confirmation, and leaving with any unsaved edits
triggers the shared unsaved-changes guard (#1014).

### live-activities (#966 · H38, H25, H26, H59, H19, H22)
The device/session registry (`PUT /api/me/live-activities/device`,
`PUT`/`DELETE /api/me/live-activities/sessions`), the read model
`GET /api/me/live-activities`, the organizer configuration
(`GET`/`PUT /api/live-activities/settings`, `event:manage`, audited; it also carries the lead, deadline and accreditation timings), the automatic notification
switch and lead (`GET`/`PUT /api/notifications/automation`, `event:manage`, audited), and the
`live-activities` worker that pushes iOS ActivityKit updates over APNs (token
auth) and Android Live Updates as data-only Expo pushes. `candidates.ts`
gates and ranks the kinds (queue, staff activity, attendee activity,
deadline, accreditation desk) for both the read endpoint and
the pushes; the queue state reuses `myQueueStatus`. The registry routes are
the caller's own delivery plumbing, so they follow the push-token posture
(authenticated, no capability, no audit row). See
[Live Activities](./live-activities.md).

### logistics (H22–H28, H59)
Accreditation (badge issuance, rotation, revocation), presence (door in/out
with certainty-window derivation and conflict detection; `GET /api/presence/conflicts`
lists every pair to repair, and the person timeline names its subject), meal/activity
scanning, the pre-event schedule, cross-station people search, and Apple/Google
Wallet pass issuance + the Apple PassKit web-service protocol. Ticket
eligibility is read from the identity role graph's `event_access` bit, so
losing one of several event-bearing roles keeps access while losing the last
one stops live ticket exposure and voids active wallet passes. Presence has three
signal sources: door `in`/`out`, activity scans, and resolved help requests
(H66, `kind: "help"`, `source: "help"`, category `helpdesk`; canceled requests
count for nothing). A resolved request is an in-person checkpoint at
`resolved_at` for the claimer and the requester: it can secure and renew a
certainty window that a door entry or activity opened, but with no live window
it is ignored, it never opens presence by itself, and it does not change the
door in/out state or the in→in conflict check. Staff cannot edit or delete these
signals; they follow the help request. Scanner
mutation routes carry `idempotencyGuard` so an offline device's queued retries
never double-apply. The web screens over this module are read and repair only
([logistics-web.md](./logistics-web.md)).

Schedule items (H48) carry an optional `audiences` set made only of publicly
visible roles as `role:<id>` (`GET /api/schedule/audience-roles` lists the roles
that can be named; naming any other fails with `schedule_audience_role_invalid`;
migration `0806` turned the former `sponsor`/`participant`/`mentor` tags into the
seeded roles, and `participant` into "everyone"). An empty `audiences` means
everyone once the item is shown, anonymous web/TV visitors included; otherwise
whoever holds at least one named role sees it, and is asked for an RSVP when the
activity asks attendance, besides the configured kinds. Staff always sees every
item and is never a stored audience value. `visibility`/`publishAt` always apply
(a new item is a draft until shown). Items also carry an optional staff-only
`notes` free-text field (the run-of-show's "observations" column), an optional
`contactNote`, the `liveActivityAudience` opt-in (#966: the item's audience, or
every attendee when it is empty, gets an attendee Live Activity), and coordinator
assignment (the person who makes sure the item goes well; served to staff and to
holders of the Sponsor role on items tagged with it, never to other callers) via
`schedule_owners`
(`GET/POST /api/schedule/:id/owners`, `DELETE /api/schedule/:id/owners/:ownerId`,
`SCHEDULE_MANAGE`-gated, modeled on the `sponsors` enterprise-member join
table). Each owner row is either a real hackOS account (`userId`) or a
free-text name with no login (`freeTextName`) — exactly one of the two, per
`schedule_owners_exactly_one_identity`; the delete route keys off the owner
row's own `id`, not `userId`, since a free-text row has none. Picking a
coordinator searches `GET /api/schedule/owner-candidates`
— `SCHEDULE_MANAGE`-gated like the write itself, deliberately not the broader
`USERS_READ` (mirrors `projects`' `listProjectMemberCandidates`). `POST /api/schedule/publish-at` sets a
shared scheduled-reveal time for several items at once (`SCHEDULE_MANAGE`,
one audit entry + one broadcast for the whole batch), alongside the existing
single-item `publishAt` field and the bulk `POST /api/schedule/visibility`.
`GET /api/public/activities` is audience-aware and anonymous-callable.
Every caller receives the items without audience, plus those naming a role they
hold. Non-staff responses project each item's `audiences` to the tags the caller
holds. An
authenticated caller holding `SCHEDULE_READ` or `SCHEDULE_MANAGE`
("staff"; any other capability does not count, since attendee roles hold
self-service ones such as `queue:status`) bypasses both the audience filter *and* the visibility/publishAt
one — every item regardless of state, including drafts and items still
scheduled to reveal, each with its owners, contactNote, notes, and its own
`visibility` (staff-only field, lets a client tell a draft apart from a live
item) — previewing a draft on the run-of-show doesn't require publishing it
first. The `GET /api/schedule` listing (and `GET /api/schedule/:id/owners`),
gated by `SCHEDULE_READ` or `SCHEDULE_MANAGE` — `schedule:read` is view-only,
and `schedule:manage` implies it — is the same full
listing plus bulk-management concerns and is what the web "Manage Schedule"
table uses. A linked sponsor rep instead only sees *live* items explicitly
tagged `sponsor`, with owners/contactNote but never the (staff-internal)
notes/visibility. One feed, not three parallel endpoints.

Apps installed before role audiences are still served (`logistics/legacy-audiences.ts`): they
may send `participant` (stored as everyone), `sponsor` or `mentor` (the seeded roles), and a
mobile request without the `X-HackOS-Role-Audiences` header reads an empty list as
`participant` and those two roles under their old names.

**Sponsor slots (H68, H69).** Items marked `sponsorSlot` can be claimed by a
company, which places its activities in them; see
[`sponsor-planning.md`](./sponsor-planning.md). Staff can list eligible companies and activities with `GET /api/schedule/:id/assignment-options` and assign or release a slot with `PUT /api/schedule/:id/assignment`; the latter bypasses company claim limits and is audited and idempotency-key protected. Speakers without an account are
listed by name in `guestSpeakers`.

**Speakers and companies (H44, H48; no dedicated story).** `schedule_speakers`
(ordered by `position`, users) and `schedule_enterprises` (companies, no speaker
needed) hang off an item (migration `0709`). Every schedule item shape —
`GET /api/schedule`, `GET /api/public/activities` and the write responses —
carries `speakers: {userId, name, firstName, surname, avatarUrl, enterprises: {id, name}[]}[]`
and `enterprises: {id, name, logoUrl}[]`. `firstName`/`surname` are the account's separate name parts (initials on avatars without a photo); `avatarUrl` is set only while the
person shares their photo on their public profile; a speaker's `enterprises` lists every company they belong to (a person can have several `sponsors` rows), oldest membership first, once each; both it and the item's
`enterprises` leave out hidden companies for anyone who is not staff. `POST` and
`PATCH /api/schedule` accept `speakerUserIds` (order = position) and
`enterpriseIds` with replace-all semantics (omitted keeps the list on `PATCH`,
`[]` clears it); an unknown or inactive id answers 400 and nothing is saved. The
write is audited in the same transaction with the ids before and after.
`GET /api/enterprises/:id/profile` (any signed-in user; sponsors module) is the
company page: details (`description` is the fallback text, `descriptionTranslations` the per-language
versions edited through `descriptionI18n` on `POST`/`PATCH /api/enterprises`, which mirror the first non-empty
translation, en → es → gl, into `description`), `representatives` (the company's `sponsors` members, with `firstName`/`surname` like speakers),
revealed `challenges` (`summary` = start of the description) and `activities` —
the caller's own audience-filtered schedule feed narrowed to items linked to the
company or spoken at by one of its members, once each, by start time. A hidden
company answers 404 unless the caller is one of its own representatives (their own company only,
still with revealed challenges only; the end of a rep's onboarding hands off here, H59) or holds
`sponsors:manage` (hidden challenges also need
`challenges:manage`, draft schedule items `schedule:read`/`schedule:manage`; an unrelated
capability reveals nothing extra). The page is addressed by the company's own id, whichever
edition it belongs to; the by-id management routes (`/api/enterprises/:id` and its
members, judges, stand tags and stand-scannable sub-routes, bulk visibility and reorder)
act on the viewed edition only and answer 404 (batch visibility skips) for another one. A person's public profile card
(`/api/directory/:userId`, `/api/users/:id/public-profile` preview) lists the
participant-visible items they speak at and their visible company ([directory](./directory.md)).

The Manage Schedule table's optional "Live Activity" column reads the listing's
`liveActivityAudience` (#966), and its "Export CSV" action (any
`schedule:read`/`schedule:manage` holder) builds the file client-side from the
rows already on screen — search and filters applied, the chosen columns in the
table's current order, localized dates/audiences/yes-no, UTF-8 BOM for Excel,
`schedule-YYYY-MM-DD.csv`. There is no server export run (`EXPORTS_RUN`) or
audit entry: it adds no data beyond what the listing already returns (H53).
Times are the event's clock (the timezone in event settings), like the table itself, not the browser's.

### notifications (H50–H53)
The in-app inbox, scheduled announcements (with translations and a
publication window), per-user notification preferences, multi-channel
delivery (email, push, Discord, in-app) driven entirely by the durable
`notification_outbox` table, and the read-only audit-trail query surface
(H53). See [`background-workers.md`](./background-workers.md) for the
dispatcher's retry/backoff and dead-letter model. The notification outbox has
no BullMQ-native retry queue: its durable row state owns retry and parking;
other event-driven workers are listed separately in `background-workers.md`.

### sponsors (H43–H45, H58, H72, H74)

A person can represent several enterprises: `GET /api/enterprises/mine` returns `{ enterprises }`, every one the caller represents in the viewed edition (see [Sponsors](./sponsors.md#representatives-of-several-companies-h44-h68-h72)).

Enterprises (each with an optional public-logo `priority` — the only tier key, 1 first, e.g. 1 root / 2 admin / 3 user / 4 collaborators — and a `position` manual order inside one priority, set with `POST /api/enterprises/reorder`, which rejects ids of different priorities unless a target `priority` is sent, which moves them into that tier (drag and drop); ties keep that order, then creation order; `kind` (`sponsor`/`collaborator`) is only a label: `GET /api/public/sponsors` returns everything and `?kind=` filters; challenges are not tied to the kind), sponsor (rep) membership on an enterprise, and the
enterprise-invite-link flow that lets an org self-serve rep accounts without
staff creating each one by hand. Any invite (email-bound or reusable link) can also be
redeemed on a signed-in account with `POST /api/invites/link-account` instead of creating
one; an email-bound invite only links to the verified account holding that address, and the response's `enterpriseId` names the company a sponsor invite linked. Also owns the sponsor-only FAQ singleton
(`GET/PUT /api/sponsor-faq`, H58) — an ordered `items` array, each item either
a Q&A pair (`kind: 'qa'`) or a free-form text block (`kind: 'text'`), trilingual,
saved wholesale. The web editor can reorder items and preview the unsaved sponsor view; item bodies render Markdown and retain the authored order (same "admin-edited jsonb array" shape as
`challenges.prizes`/`judging_panel_criteria`). Readable by any linked sponsor
rep or a `sponsors:manage` admin, writable only by the latter; access is a
"sponsor-portal-access" contextual policy (any row in `sponsors`, deliberately
narrower than `challenges`' judge-inclusive `challenge-directory` policy).

**Representative invite links (H8, H43):** `GET/POST /api/enterprises/:enterpriseId/invite-links` lists active, finite role-free sponsor links or creates a new link with a seven-day expiry and ten redemptions. `POST /api/enterprises/:enterpriseId/invite-links/:linkId/withdraw` withdraws a role-free link belonging to that company. The enterprise-access contextual policy scopes all three routes; creation is idempotency-guarded and both mutations are audited in their transaction. Existing staff invite routes are unchanged. A sponsor manager's `PATCH /api/enterprises/:id` may set `representativeLimit` (null is unlimited). Links a representative creates record `created_by_representative`; while the company is at its limit, creating one and redeeming one (`/api/invites/accept`, `/api/invites/link-account`) fail with 409 `representative_limit_reached`, and `GET /api/invites/lookup` reports `representativeLimitReached`. Organisation links and staff additions are not bounded (`docs/sponsors.md` § Representative limit).

**Sponsor planning visibility (H71):** `GET/PUT /api/sponsor-pages/:page` reads or updates per-edition trilingual instructions for `challenges`, `merch` or `schedule`, each with an independent `shared` switch and an optional deadline (`dueDate`, a `YYYY-MM-DD` day, H73). With `schedule` shared, representatives read other companies' activities at `GET /api/sponsor-activities`. Sponsor managers alone can change these settings; writes preserve omitted fields and are audited transactionally. Both switches default off.

When the challenges page is shared, `GET /api/sponsor-challenges` lets sponsor representatives read the titles, descriptions, prizes and notes of other companies’ challenges, unrevealed ones included. The explicit projection excludes criteria, judging panels, evaluations and queue data. `observations` is a note to the organisation: written on challenge create and `PATCH` (at most 5000 characters, also after the reveal), versioned and audited, and never part of public reads. Challenge lists carry `enterprise_id` beside `enterprise_name`. The ordinary challenge routes retain their existing permissions. This portal view is authenticated and is never part of public feeds.

**Merchandising (H71, H72, H74):** `GET /api/sponsor-merch` returns the viewed edition’s companies available to the caller and their rows; sponsor representatives see their own companies, and, while merch is shared, other companies’ rows read-only. The `enterprises` response remains limited to companies the caller may write to, and row mutations still use the enterprise access policy. `sponsors:manage` sees all companies within fixture scope. An optional `location` filter accepts `totebag` or `stand`. Company-scoped `POST /api/enterprises/:enterpriseId/merch` and `PATCH/DELETE /api/enterprises/:enterpriseId/merch/:id` remain edition-guarded and audited transactionally; create uses `idempotencyGuard` so retries replay the original result. `PATCH` changes only the fields sent, so concurrent cell edits do not overwrite each other; `enterpriseId` moves a row and needs access to both companies. Companies are returned in sponsor order (priority, position, creation). `sponsor_merch_versions` retains the editor, action, and snapshot for every create, update and delete, including after the row is deleted. `GET /api/sponsor-merch/versions` lists the caller's company history, supports pagination and optional enterprise/item filters, and `POST /api/enterprises/:enterpriseId/merch/:id/versions/:versionId/restore` restores one record under the same id when it was deleted, adding a new version and transactional audit entry. Account erasure detaches the editor. Instructions use `/api/sponsor-pages/merch`.

Also owns **who judges** (`/api/enterprises/:id/judges`,
`/api/enterprises/:id/judge-candidates`). `GET /judges` returns every member plus
the outside judges (`external: true`); `POST` and `DELETE` act on outside judges
(`enterprise_judges`) only, managed by a `queue:admin`/`sponsors:manage`
administrator or the company's own representatives (the
`enterprise-judge-manage` contextual policy). The candidate pool is every account
(searchable with `q`; optional `limit`/`offset` return a page plus `total`) and
adding one is silent. Outside judges get **no** sponsor-portal/FAQ access.
Adding or removing a member applies the judge role rules, audit and realtime
events in the same way; removing one also drops any outside entry, so they stop
judging. The company page's Members section shows this single list: `sponsors:manage`
adds and removes members, representatives remove outside judges only (the web
offers no way to add one).
`GET /api/enterprises/:id/members` is also readable by the company's own
representatives.

### event (H45, H47)
The `event_config` singleton: event identity/tagline, the public countdown
windows (doors-open vs. hacking window vs. the read-only judging window
mirrored from `queue_settings`), venue name/GPS, Wi-Fi credentials
(staff-only — never on the public feed), and the Apple/Google Wallet pass's
configurable back-field list and per-field visibility. See
[`event-config-wallet.md`](./event-config-wallet.md).

### exports (H54, H56)
The export center brings together the operational CSVs, the configurable batch
application export, activity attendance, presence-register data and the
existing statistics/judging downloads. Operational CSV exports (attendance,
meals, applications, staff scan stats and activity attendance) remain gated by
`exports:run`; raw presence-register data remains gated by `logistics:stats`:

- `GET /api/exports/applications/catalog` returns profile fields, response
  metadata, and fields from current plus immutable historical form versions.
  Recorded field renames share a column under their latest key. If the latest
  key is absent from a response, the export reads the earlier answer from the
  response’s form snapshot. Historical fields without a recorded rename
  remain selectable.
- `POST /api/exports/applications.zip` accepts a multi-select `statuses` list,
  an ordered `fields` list (`profile`, `metadata`, or a form `answer`), and a
  document scope of `none`, `all`, or `shared`. `response_ids` narrows the
  export to specific responses (the review list's selection or filter), and
  `exclude_personal_data` refuses name, surname, email, DNI and note columns
  and names archived files by response ID; free-text answers are exported as
  written. Statuses include the sent `waitlist` state.
- `GET /api/exports/activities/catalog` lists all meal and `requires_scan`
  activities with their schedule and live attendance counts.
- `POST /api/exports/activities.csv` accepts `activity_ids`, `mode=people|scans`
  and a language. `people` returns one row per person and activity, including
  repeat count and first/last attendance; `scans` returns the raw activity
  register with operator, notes and source identifiers.
- `GET /api/exports/presence-log.csv` exports the raw in/out presence register
  with subject contact fields, operator and notes. The existing
  `/api/presence/hours/export.csv` remains the reduced/full hours export.

The ZIP always contains the selected CSV columns. Headers use field keys rather
than translated question text or application names; repeated keys receive
numeric suffixes in selection order (`key`, `key (2)`). The university is only
available as the university form answer, exported as its catalog name. `documents=all` includes
every saved file found in each response's immutable form snapshot;
`documents=shared` additionally requires the field's
`shareable_with_sponsors` policy and the applicant's explicit
`<fieldKey>__shared_with_sponsors` consent. Missing storage objects are
omitted, audited against their response, and reported in the
`x-export-file-failures` header. Batch exports exclude inactive, anonymized,
and synthetic test accounts, just like the other operational exports. The
GDPR-style data-subject request workflow (export or deletion, the latter also
requiring `ADMIN_ALL`) remains asynchronous and uses its existing proxied,
owner-or-staff download route.

The web exposes each export beside the data it belongs to: configurable
application exports in Applications, attendance and presence exports in their
Logistics workspaces, aggregate statistics in Statistics, judging exports in
the judging queue, and a role-filterable user roster in Users. Each opens in
the shared editor side panel so scope and output columns are chosen before the
download begins; there is no standalone export-center route. Application export
fields are grouped by profile, response metadata and individual form. Each group
can be selected or cleared at once and expanded to adjust individual fields;
search reveals matching fields and group selection affects only those matches.

### certificates (#1083)
Attendance certificates issued by the organization and verifiable by public
code. Full detail: [`certificates.md`](./certificates.md).

### form-libraries
Question-owned catalogs (universities, degrees, categories) with
participant proposals and `users:write` curation. Full detail: [`form-libraries.md`](./form-libraries.md).

### github
GitHub App repo linking for projects (private repos included), the webhook
that records commit/PR activity, and the TV ranking. Full detail:
[`github-activity.md`](./github-activity.md).

### realtime (#892)
The multiplexed `/api/realtime/stream` and its per-scope access checks. Full
detail: [`realtime-transport.md`](./realtime-transport.md).

### reports (H18)
Attendee reports of projects and public profiles, and the organizer inbox that
closes them. Full detail: [`content-reports.md`](./content-reports.md).

### rsvps
Per-activity RSVPs: organizer settings, attendee answers, staff corrections,
the read-only view company members have of each other's
answers (`GET /api/enterprises/:id/rsvps`, no dietary data), the same for every
company (`GET /api/logistics/rsvps/enterprises`, `logistics:stats`) and for everyone asked, whatever their role (`GET /api/logistics/rsvps/people`, `logistics:stats`), the dietary list (`meal-plans:export`) and logistics headcounts. The meal-plan routes under identity and logistics
are facades over this module. Full detail:
[`catering-rsvp.md`](./catering-rsvp.md).

### statistics (H27)
Generic dashboard scopes, server-side aggregation, panel ACLs and safe exports.
Full detail: [`statistics-dashboard.md`](./statistics-dashboard.md).

### telemetry (#544)
Accepts browser refetch-storm observations and exposes them as Prometheus
counters (H38, H41-H42). No database state.

## Cross-cutting conventions

These apply uniformly across every module above; a route or PR that doesn't
follow one of them is the exception to flag, not the norm.

### Capability-based authorization (H8)
Every capability is one string in [`packages/shared/src/capabilities.ts`](../packages/shared/src/capabilities.ts)
(`<domain>:<action>`, e.g. `queue:operate`, `applications:decide`); `*`
(`ADMIN_ALL`) is the wildcard that passes every check. Routes never check a
role — they guard with `requireCapability(CAPABILITIES.X)` /
`requireAnyCapability(...)` from `lib/capabilities.ts`. A "role" (participant,
judge, sponsor, staff…) is always *derived* from capabilities and
relationships for display purposes only; it is never the permission source
(`plan/07` invariant 10). This is also why the mobile app's tabs and the web
app's workspaces can change for a user the instant their capabilities change,
with no reinstall or redeploy (H55).

The web names a capability by what it lets a person do, under the menu section
where that work happens (`apps/web/src/lib/capability-presentation.ts`); keys
never reach the screen. A new capability needs its `capabilityDescription*`
title in es/gl/en and its menu section there.

Every request receives one explicit authorization context after identity
resolution (H8, #714). The context owns the caller id, the database handle,
and one lazily started effective-capability snapshot, so stacked route guards
and contextual checks share one read and never silently fall back to the pool.
Authorization inside a mutation transaction creates a separate context with
that transaction's `PoolClient`; this keeps the capability decision in the
same database snapshot as the state transition. The snapshot query still
requires an active, non-anonymized account, and the `user_effective_capabilities`
view remains the source of the position-ordered ALLOW/DENY/INHERIT result.

### Route access policy
Every application route declares a machine-readable `RouteAccessPolicy` in
its `config` (`lib/route-policy.ts`), built with the shared
`routeAccessConfig`/`routeAccessOption` helpers so every module wires it up
the same way:

| Kind | Meaning |
|---|---|
| `public` | Anonymous, tagged with an `AnonymousAccessCategory` (health / public-content / public-announcement / public-tv / public-invalidation) for the audit script to bucket by risk. |
| `token` | A single-purpose token proves the caller, not a session (invite accept, spot confirmation, scoped wallet access, Apple PassKit). |
| `authenticated` | Any signed-in user; the handler scopes further by `req.userId`. |
| `capability` | `capability` / `allOf` / `anyOf` against the catalog above — exactly one of the three. |
| `contextual` | A named resolver loads and cross-checks the actual target resource (never trusts a parent id supplied by the caller) before deciding access — used for anything scoped to "my own X" or "X I have a relationship to" (e.g. a sponsor's own enterprise, an upload's owner). |

`registerRoutePolicyInfrastructure` validates every declared policy at route
registration and can enforce that *every* application route has one; the full
current inventory is generated by `pnpm --filter @hackos/api route-policy:audit`
into [`access-control-route-ledger.md`](./access-control-route-ledger.md).

Two invariants a new route must not violate: hiding a control in the UI is
never the access check — the server-side policy is; and `public` is an
explicit, audited allowlist entry, never a default a route falls into by
omission.

### Edition scope (multi-edition)

One installation hosts several editions ([plan](./multi-edition-plan.md)).
People, profiles, preferences, roles' definitions and catalogs are global;
event data carries `event_key` (directly, or through its parent row).

- **Viewed edition.** Clients send `X-Edition: <event_key>`; without it the
  API acts on the current edition (`event_config.event_key`). The auth hook
  (`lib/edition.ts`) validates the header: the current edition is always
  allowed (a person without a role there is an applicant); another edition
  requires participation in it (`edition_participation`) or the global
  superadmin; drafts are superadmin-only; anonymous callers may read published
  editions' public content. `db/pool.ts` then scopes that request's statements
  with the `hackos.edition` setting, which the SQL function
  `current_edition()` reads. Edition columns default to it; list and
  by-person queries filter on it; resource-by-id routes derive the edition from
  the row. `sharedCache` keys include the viewed edition.
- **Capabilities** come from the viewed edition's `user_roles` plus protected
  global roles (`event_key IS NULL`, `system:superadmin`). In a closed edition
  only capabilities classified `read` in `CAPABILITY_ACCESS`
  (`packages/shared/src/capabilities.ts`) survive.
- **Closed editions are read-only.** One shared pre-handler rejects every
  mutation of a closed viewed edition with `409 edition_closed`, unless the
  route policy declares `edition: "global"` (account, profile, preferences,
  devices, catalogs, the edition lifecycle) or the caller is the global
  superadmin. Routes writing the current edition's singleton settings declare
  `edition: "current"` and are rejected while another edition is viewed; so are
  mutations of the global role catalog (role create/update/position/
  capabilities/delete/restore/reset and grant rules), whose authority must come
  from the current edition. Application, response and decision routes resolve
  rows only in the viewed edition (another edition's id is a 404). A
  participant's own after-event record (self-issued attendance certificates)
  declares `edition: "self-service"` and still writes a closed edition. A
  trigger on every edition table (SQLSTATE `HKE01`) is the in-transaction
  backstop; erasure and the closing transaction itself use
  `withClosedEditionWrites`.

### Primary-email verification boundary (H1–H3)

The Better Auth sign-in policy intentionally allows an unverified account to
log in. A central pre-handler then protects authenticated, capability, and
contextual mutation routes by default. The policy can mark a route as an
explicit preparation/account exception (`emailVerification: "none"`), while
token routes use `emailVerification: "target"` so the transition service
checks the target account in its locking transaction. In either case, the
policy and service checks use the user's primary `email_verified` field and
return `403` with `email_not_verified` before event state advances.

### Errors
Route handlers throw `AppError` subclasses from `lib/errors.ts` — never
return silent success or swallow a failure. The global error handler
(`lib/error-handler.ts`) maps them to one stable shape. Form-answer validation
(`validateResponses`, `details.fields`/`details.fieldReasons`) lives in
`lib/form-validation.ts` and is shared by applications and projects:

```json
{ "error": { "code": "conflict", "message": "...", "details": {} } }
```

| Class | Status | `code` |
|---|---|---|
| `BadRequestError` | 400 | `bad_request` |
| `UnauthorizedError` | 401 | `unauthorized` |
| `ForbiddenError` | 403 | `forbidden` |
| `NotFoundError` | 404 | `not_found` |
| `ConflictError` | 409 | `conflict` — capacity full, a double transition, a stale badge, an already-used token |
| `EditionClosedError` | 409 | `edition_closed` — a write into a closed (read-only) edition |
| `TooManyRequestsError` | 429 | `too_many_requests` — carries `retryAfterSeconds` |
| `ServiceUnavailableError` | 503 | `service_unavailable` — a dependent provider/credential isn't configured (e.g. unset Wallet signing keys) |

A request Fastify itself rejects before the handler (a malformed JSON body, an
unsupported media type, an oversized payload) keeps its 4xx status with
`code: "bad_request"`; it is never a 500. An empty body declared as
`application/json` is read as no body (`app.ts`), so body-less actions such as
`POST /api/helpdesk/requests/:id/cancel` work either way; a route that requires
a body still answers 400 `validation`.

#### Machine-readable reasons (#996)

`error.code` stays the generic class code above. When a client has to tell
two failures of the same class apart (retry vs. delete a scan, which form
message to show), the error carries a stable reason in **`details.code`**.
Clients branch on `details.code` — never on `message`, which is English copy
and may be reworded. Reason names live in `packages/shared/src/error-reasons.ts`
(`ERROR_REASONS`), imported by API, web and mobile; add new ones there. Web and
mobile read it with `apiErrorReason(err)`, which falls back to the top-level
code when there is no reason.

| Reason (`details.code`) | Status | Meaning |
|---|---|---|
| `idempotency_in_flight` | 409 | Same `Idempotency-Key` still being processed; retry shortly |
| `idempotency_payload_mismatch` | 409 | `Idempotency-Key` reused with a different request |
| `scan_timestamp_in_future` | 400 | Offline scan `scannedAt` is ahead of the server clock |
| `badge_revoked` / `ticket_revoked` | 409 | Also the top-level `code`, kept for installed clients |
| `team_member_busy` | 409 | A team member is busy in another judging room (H30) |
| `schedule_ends_before_starts` | 400 | Schedule item ends at or before it starts |
| `schedule_scan_needs_participants` | 400 | A scan-required item must be participant-visible |
| `schedule_item_not_found` | 404 | Schedule item does not exist |
| `file_too_large` | 413 | An upload is over its limit; `details.maxMb` is the limit that applied, which the copy shows. Every upload is capped at 5 MB; a form file field's `max_file_size_mb` can only lower it (blank or above 5 counts as 5) |
| `helper_not_eligible`, `helpdesk_closed`, `help_request_*`, `topic_*`, `availability_*` | 400/403/409 | Help desk reasons (H61-H66); full table in [`help-desk-contract.md`](./help-desk-contract.md) |

Application response validation (`400`, "Response fails template validation")
returns `details.fieldReasons` (field key → `FIELD_ERROR_REASONS` value such as
`required`, `must_be_number`, `too_short`) next to the legacy `details.fields`
message map, which is kept unchanged for installed clients.

**Clients never show `message` (#1013).** Each reason a user can trigger has
copy in all three locales under `apiError_<reason>` in
`packages/shared/locales/*/common.json`. Web resolves it with
`apiErrorText(err, t, fallback)` (`apps/web/src/lib/api-error-text.ts`) and
mobile with the same helper in `apps/mobile/lib/api-error-reason.ts`: reason
copy first, then localized generic copy by status (401/403/429/5xx), then the
caller's own localized fallback. `showErrorToast` does the same for
`ApiError`s. `pnpm check:api-error-messages` (part of `pnpm lint`) rejects
`instanceof ApiError ? x.message` in UI code. When adding a reason a user can
trigger, add the `apiError_<reason>` entry in es/gl/en; the web test
`api-error-text.test.ts` fails if a shared reason lacks copy. The offline
scanner queue stores a failure code (`<reason>` or `http_<status>`/`network`)
rather than text and localizes it on display.

Existing English messages are intentionally unchanged until the minimum
supported mobile build reads reasons.

### Audit (H53)
Any sensitive mutation calls `audit(client, { actorId, entityType, entityId,
action, before?, after? })` from `lib/audit.ts` **inside the same transaction**
as the domain write it's recording — never as a fire-and-forget side effect
after commit, so the audit row and the mutation it describes can never
diverge. Read access to the resulting trail is itself capability-gated
(`audit:read`) via `GET /api/audit`. Each row is left-joined to `users` so the
response carries `actor_name`/`actor_surname`/`actor_email` alongside the raw
`actor_id` (null for system-originated rows); the query surface also accepts
an `actorQuery` filter that matches actor name/email instead of requiring the
numeric id.

### Concurrency & idempotency (`plan/07` §2)
State transitions (queue actions, confirmations, badge/ticket mutations,
permission-group edits) run inside `withTransaction` with `SELECT ... FOR
UPDATE` on the row(s) being transitioned, so exactly one concurrent request
wins and the others see the post-transition state, not a race. Critical
mutations additionally carry `preHandler: idempotencyGuard` (`lib/idempotency.ts`):
the same `Idempotency-Key` + same body replays the stored response instead of
re-executing; the same key with a *different* body is a 409; a concurrent
in-flight duplicate is a 409 with a retry hint. A 5xx, 408, 409, 425 or 429
response is not stored, so the same key runs again (account removal routes
store the 4xx ones). This is what lets a mobile
scanner replay its offline queue after reconnecting without double-scanning.
The complete route classification and durable-side-effect boundary are in
[`idempotency-matrix.md`](./idempotency-matrix.md).

### Realtime (SSE)
`broadcast(topic, EVENT, data)` from `lib/sse.ts` publishes to
`sse:<namespace>:<topic>` in Valkey; every API instance relays to its own locally
connected clients, so TVs and operator panels stay live across a
horizontally-scaled API tier. Event names live in
[`packages/shared/src/events.ts`](../packages/shared/src/events.ts), never as
inline strings. CRUD mutations emit payload-free `domain.changed` signals on
their owning authenticated domain topic (`applications`, `projects`,
`identity`, `sponsors`, `logistics`, or `audit`); there is no global refresh
topic and the API deliberately has no cross-write read cache. Consumers refetch
Postgres-backed read models after their own topic fires. Public/TV/content
streams receive only a narrow, payload-free "something changed" mirror of the
relevant domain event and refetch their own sanitized projection — they never
see the operational payload. A reconnect, detected per-topic event-id gap, or
account/foreground lifecycle change also triggers an authoritative refetch;
SSE is a freshness hint rather than a replay store. See `architecture.md` §5
for the fan-out diagram and `background-workers.md`'s "Queue and public-screen
streams" section for exactly which stream sees what.

The web client scopes its small, in-memory read deduplication cache by the
existing session identity. It aborts and drops that browser-only state on an
identity change; successful writes and matching SSE signals invalidate exact
resource keys before the next authoritative API read. This never changes the
API's Postgres-backed source of truth or creates a global SSE refresh topic.

`apiFetch` also coalesces identical GETs that are in flight at the same moment into
one network request (each caller gets its own copy and its own abort), and the shared
public event/challenge/sponsor feeds go through `lib/public-content.ts`, which reuses
the 30 s server-state cache (#1227).

A scope join or leave reopens the single multiplexed stream; when the reopen
finishes within 2 s it is treated as planned and does not fire `reconnect`
resyncs, so existing live queries are not refetched on every navigation (#1227).

The near-static public pickers (`/api/public/universities`, `/api/public/degrees`,
`/api/public/food-intolerances`) send `Cache-Control: public, max-age=60,
stale-while-revalidate=300` (#1227). Staff catalog managers read them with
`cache: "no-cache"` so an edit shows immediately.

### Background work
Background work uses two patterns. Repeatable BullMQ ticks drain durable
Postgres tables such as `notification_outbox`, due confirmations, scheduled
reveals, room queues, and schedule reminders. Event-driven BullMQ jobs carry
explicit payloads for account-removal retries, data-subject requests, meal-scan
batches, wallet sync, and queue participant invalidations. Each processor
defines its own idempotency/retry behavior; see
[`background-workers.md`](./background-workers.md) for the complete map.

### Trilingual copy (i18n)
Anything a user reads — UI strings and outbound notification templates alike
— ships with `es`/`gl`/`en` at minimum; `pnpm check:copy` enforces that no
i18n entry is missing a language and that no story id or capability key
leaks into user-facing text.

### Application statistics

The generic dashboard boundary is `GET /api/statistics/scopes` followed by
`POST /api/statistics/query`. Scopes are explicit `application:<id>` and
`role:<id>` resources; the response exposes only scopes and panel ids the
caller is authorized to query. A query may select compatible scopes together,
and aggregation happens in Postgres/service code before the response is sent
to the browser. `GET /api/exports/statistics.csv` reuses that same query
boundary and never exports raw application answers or derived source fields.

The general audience is selected in the role capability editor with
`logistics:stats`. Those readers inherit reportable application panels and
generic role dimensions; the winning per-panel `allow`/`inherit`/`deny`
exception from the caller's assigned roles applies at query time. A direct
panel `allow` can share a limited statistic with someone who has no general
statistics capability, while `deny` overrides the general fallback. Statistics
managers can manage every scope's overrides through
`GET`/`PUT /api/statistics/access`, using the same role-position tri-state
semantics as H8. The corresponding role-specific `DELETE` resource clears all
statistics overrides for that role and scope without changing its general
Logistics capability.

Application-question panels are opt-in via the field's `statistics.enabled`
configuration. Retained form templates use the normalized statistics shape,
and the API has no application-specific routes or `reporting` alias; newly
added questions do not become statistics automatically. Configured enum options are retained
when their response count is zero. Sensitive derived dimensions such as age
and study level are calculated server-side against the event reference date;
the raw source value is never included in a statistics response.

Application-scope form and logistics distributions accept a
`participant_filters` object on the dashboard query and CSV export. Keys are
selected `application:<id>` scopes. Each value is an array containing any of
`confirmed`, `accepted_internal`, and `accepted`; an empty array includes every
non-draft response. Drafts are always excluded. Applications without an entry
use the confirmed-only default. The legacy
`participant_filter=confirmed|submitted` parameter remains supported and sets
the fallback for all selected applications.

These filters do not change application lifecycle counts, confirmation panels,
time series, or role-scope distributions. The dashboard presents scope and
participant filters on the Before phase; During and After are event-wide
operational views.

Personal panel visibility, order, size, chart type, and layout preferences are
stored through `/api/me/ui-prefs` and therefore follow the account across
devices. The server treats those preferences as presentation only; scope and
panel authorization is never delegated to them.

### Shared read cache (H18, H45, H47)

`src/lib/shared-cache.ts` is a Valkey read-through cache with single-flight:
concurrent misses for the same key compute once (in-process promise plus a
Valkey lock) and the rest read the stored result; Valkey being down only skips
the cache. `invalidateSharedCache(namespace)` bumps a version so the whole
namespace becomes unreachable; every key also has a short TTL as a backstop for
clock boundaries that emit no event. `broadcast()` invalidates namespaces by
topic (`CACHE_NAMESPACES_BY_TOPIC` in `lib/sse.ts`), so an SSE signal that makes
clients refetch finds the cache already empty and the first refetch repopulates it.

| Namespace | Endpoints | Invalidated by topics | TTL |
|---|---|---|---|
| `gallery` | `GET /api/public/projects` (the viewer's own projects are read live) | `projects`, `directory`, `public-content` | 30 s |
| `content` | `GET /api/public/activities` (keyed by audience set), `/api/announcements/public`, `/api/public/event` | `content` | 15 s |
| `public-content` | `GET /api/public/sponsors`, `/api/public/challenges`, `/api/tv/winners` (published winners, after the per-viewer gallery check) | `sponsors`, `public-content`, `public-tv` | 15 s |
| `tv` | `GET /api/tv/rooms`, `/api/tv/mode` (2 s), `/api/tv/config` (15 s), `/api/tv/connections` (15 s, connections graph, #934/#935; person names only where the wall can draw them; company nodes carry the public sponsor `logoUrl`/`logoNegativeUrl`) | `queue`, `tv`, `public-tv`, `content` | 2–15 s |

The live queue is never delayed by the cache: every queue event invalidates `tv`
immediately (the TTL is only a backstop), per-user queue reads (`/api/queue/me`)
are not cached, and queue-driven refetches have no jitter (wall displays spread by at most 250 ms).

Only cache responses that are identical for every viewer in the key. Tests that
change these tables with direct SQL call `invalidateSharedCache`; `truncateAll`
already does.

## Exploring the live API

- `/documentation` — Swagger UI generated from every route's Zod schema; this
  is the authoritative request/response reference, always in sync with the
  code because there's nothing to hand-write or go stale.
- `pnpm --filter @hackos/api route-policy:audit` — regenerates
  [`access-control-route-ledger.md`](./access-control-route-ledger.md), the
  full sorted inventory of every route's access policy.
- `apps/api/test/helpers.ts` — `useTestApp()` (registers the per-test
  database/Valkey reset and suite teardown, returns a lazy `getApp`),
  `truncateAll()`, `createUser()`, `createUserWithCapabilities([...])`,
  `asUser(id)` for `app.inject()`; API tests are integration-first against
  real Postgres/Valkey, no mocks.

See root [`README.md`](../README.md) for the full local dev command
reference (`pnpm infra:up`, migrations, seeding, running the API/web/mobile
apps together).

## Multiplexed realtime transport (#892)

Authenticated web/native readers share `/api/realtime/stream` with independently
authorized logical scopes, per-topic cursors and scoped authoritative recovery.
TV retains one public payload-free stream for all rendered domains. Legacy
endpoints remain available for installed clients. Physical connection budgets
and gauges count the shared response once; logical attachments and access-check
load remain separate. See [realtime transport](./realtime-transport.md) for the
scope/authorization table, lifecycle, revocation, metrics and 600-client results.

### Private edit traceability (H13/H53)

Application answer corrections record the changed question keys, never the answer
values. Shared staff-note changes record only that notes changed. Review edits
record changed field names and before/final scores; note text and content hashes
are never copied to `audit_log`. Identical review and staff-note saves do not
create audit events.

The web review composer sends a random `edit_session_id` with each autosave. For
the same actor, response and session, saves update one audit entry for at most
30 minutes from its creation. Its original score and start timestamp remain,
while its final score, changed-field union and last-edit timestamp advance in
the same transaction as the review. A different actor/session or a later window
creates a new entry. Clients omitting the session ID retain one entry per actual
change. This grouping applies only to review editing, never decisions or other
sensitive state transitions. Existing entries are not backfilled with private
content or inferred changes.

Audit detail shows changed fields separately from safe before/after values and
labels entries with no captured details explicitly. Response links resolve the
form into a permitted review/decision workspace and retain the selected response
in the URL, independent of table filters.

The global writer/read policy, actor selection, request correlation, action catalog and autosave boundaries are defined in [Audit trail](./audit-trail.md).
