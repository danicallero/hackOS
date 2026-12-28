# API: identity, editions, onboarding, directory, diary

Part of the [API reference](README.md).

## identity (H1–H10)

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
`status`, `q`, `sort`/`dir` and per-status `counts`). Every invitation list leaves out the
claim token and link of an invitation whose roles the reader could not have assigned
(`rolesOutsideInviteAuthority`); only its creator's create, edit or regenerate answer carries it. The
hierarchical role model is a global reorderable role hierarchy with a tri-state
(ALLOW/DENY/INHERIT) per capability, resolved over each user's own assigned
roles, plus the `ADMIN_ALL` wildcard's "at least one active holder" invariant
(`role-authority.ts`). Default roles carry a `seed_key`; code finds them by it,
never by name, because an admin can rename them
(`check:retired-auth` rejects it, and `GET /api/roles` returns it as `seedKey`). Their split is one role per area
on top of Organizer, and a lead holds everything its team holds (migration
`1025_role_separation`; `capability-presentation.ts` groups the permissions the
same way). Role catalog reads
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
only for an active user when any assigned, non-deleted role has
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
the device's; see [Event time](../design/README.md#event-time).

`/api/me` also returns `pendingProfileTasks` (#933): `dietary` until an
event-access account gives an explicit dietary answer (its own `PATCH /api/me`
with `foodIntolerances`/`foodIntoleranceNotes`, an empty list included; an
invite claim that explicitly supplies dietary fields (the web form sends them only when shown); or an application form that
asks for dietary data — staff edits through `PATCH /api/users/:id` do not
count; never once dietary data is locked, H7: after an accepted application
it takes one first answer, then only staff change it, and `/api/me` reports
`dietaryLocked`), and
`meal_plan` while a sponsor representative has an open offered
meal without an answer. The meal plan is a facade over per-activity RSVPs ([`catering-rsvp.md`](../features/catering-rsvp.md)): eligible attendees (never registered participants) read and replace it through `GET`/`PUT
/api/me/meal-plan`; a meal is offered when its activity kind has meal semantics,
its RSVP settings are enabled for the current event key and ask the caller's attendance kind, and it locks `editions.meal_plan_cutoff_hours`
(24 by default, set through `PUT /api/event` `mealPlanCutoffHours`) before it
starts; responses carry it as `cutoffHours`. `PUT` ignores meals that ended or stopped being offered since the list
was loaded, and locked meals that were never answered. Staff read a person's plan through `GET
/api/users/:id/meal-plan` (`users:read`) and correct it through `PUT
/api/users/:id/meal-plan` (`meal-plans:manage`, same rules but partial: meals left out stay
unanswered and the sponsor's `confirmedAt` is not set; always audited as
`meal_plan.updated`); logistics reads aggregate headcounts and the catering
CSV under `/api/logistics/meal-plans` (see `docs/features/statistics-dashboard.md`). The
staff profile response includes `isSponsorRep`, whether the person represents a
company. The web person record shows every RSVP under one section
([`catering-rsvp.md`](../features/catering-rsvp.md#on-the-person-record)).

On the web, the `(app)` layout shows a dismissable dialog with one step per
pending task ("Later" hides it for the browser session via `sessionStorage`),
and My profile shows an RSVP view plus an explicit "No
restrictions" box; the profile form only sends dietary fields when they were
edited, so saving a name never records an empty dietary answer, and both
refuse a ticked box with nothing chosen (unticked means none); the invite claim uses the
same `DietaryFields` component. Both surfaces share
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

## editions (multi-edition · H8, H53)

The edition catalog and lifecycle: `GET /api/me/editions` (editions the caller may view; clients show a selector only when there is more than one), `GET/POST /api/editions`, `PATCH /api/editions/:eventKey` and `POST /api/editions/:eventKey/activate|close|reopen` (event:manage, audited, idempotent). `DELETE /api/editions/:eventKey` removes a non-current edition with no data, along with its settings and role removals; `GET /api/editions` marks those `deletable`. Closing stops submissions (drafts become `not_submitted`), cancels pending queue entries and open/claimed help requests, ends judging sessions and help windows, and notifies nobody. See [multi-edition plan](../features/editions.md) and [Edition scope](access.md#edition-scope-multi-edition).

## onboarding (HackUDC 2027 onboarding)

Resolves current-edition participant steps from attendance and profile facts, and persists idempotent decisions. See [onboarding](../features/onboarding.md).

## directory (#934)

Opt-in public profile: the caller's profile (bio, links and a shareable CV)
under `/api/me/public-profile`, the profile and shared-CV reads of people the
caller saved in their diary (there is no listing), and `users:write`
moderation. The account photo (`/api/me/photo`, staff edits through
`POST`/`DELETE /api/users/:id/photo`, read through `GET /api/users/:id/photo`)
lives in identity but follows the profile's photo switch. Full detail:
[`directory.md`](../features/public-profile.md).

## diary (#935)

The caller's private event diary under `/api/me/diary`: people saved by
scanning a badge/ticket (the only way to add a person), and companies collected by
scanning one of their company tags (NFC tag or wristband, QR, or the tag link
`/s/<code>`). Cards are projected live from `directory` and the
public sponsor profile. Full detail: [`diary.md`](../features/diary.md).
