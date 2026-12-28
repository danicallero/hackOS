# API: logistics, schedule, RSVPs and event

Part of the [API reference](README.md).

## logistics (H22–H28, H59)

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
never double-apply. An activity scan can also carry `deviceId` and `clientScanId`,
which identify it across operators, and `takenOffline`, which records a repeat
that could not be confirmed and marks it in the audit log. The web screens over this module are read and repair only
([web/logistics.md](../web/logistics.md)).

`GET /api/activities/scannable` lists what records scans with its scans, people and
repeats (H25, H26), and a `summary` that counts each person once across the list, beside
how many are accredited. Schedule, Attendance draws its figures from it.

### Schedule (H48)

Schedule items carry an optional `audiences` set made only of publicly
visible roles as `role:<id>` (`GET /api/schedule/audience-roles` lists the roles
that can be named; naming any other fails with `schedule_audience_role_invalid`). An empty `audiences` means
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
table uses. A holder of the Sponsor role also gets owners and `contactNote` on items tagged with that role, never notes or visibility. One feed serves all audiences, not parallel endpoints.

Apps installed before role audiences are still served (`logistics/legacy-audiences.ts`): they
may send `participant` (stored as everyone), `sponsor` or `mentor` (the seeded roles), and a
mobile request without the `X-HackOS-Role-Audiences` header reads an empty list as
`participant` and those two roles under their old names.

### Sponsor slots (H68, H69)

 Items marked `sponsorSlot` can be claimed by a
company, which places its activities in them; see
[`sponsor-planning.md`](../features/sponsor-planning.md). Staff can list eligible companies and activities with `GET /api/schedule/:id/assignment-options` and assign or release a slot with `PUT /api/schedule/:id/assignment`; the latter bypasses company claim limits and is audited and idempotency-key protected. Speakers without an account are
listed by name in `guestSpeakers`.

### Speakers and companies (H44, H48; no dedicated story)

 `schedule_speakers`
(ordered by `position`, users) and `schedule_enterprises` (companies, no speaker
needed) hang off an item. Every schedule item shape —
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
participant-visible items they speak at and their visible company ([directory](../features/public-profile.md)).

### Schedule table and CSV

The Manage Schedule table's optional "Live Activity" column reads the listing's
`liveActivityAudience` (#966), and its "Export CSV" action (any
`schedule:read`/`schedule:manage` holder) builds the file client-side from the
rows already on screen — search and filters applied, the chosen columns in the
table's current order, localized dates/audiences/yes-no, UTF-8 BOM for Excel,
`schedule-YYYY-MM-DD.csv`. There is no server export run (`EXPORTS_RUN`) or
audit entry: it adds no data beyond what the listing already returns (H53).
Times are the event's clock (the timezone in event settings), like the table itself, not the browser's.

## rsvps

Per-activity RSVPs: organizer settings, attendee answers, staff corrections,
the read-only view company members have of each other's
answers (`GET /api/enterprises/:id/rsvps`, no dietary data), the same for every
company (`GET /api/logistics/rsvps/enterprises`, `logistics:stats`) and for everyone asked, whatever their role (`GET /api/logistics/rsvps/people`, `logistics:stats`), the dietary list (`meal-plans:export`) and logistics headcounts. The meal-plan routes under identity and logistics
are facades over this module. Full detail:
[`catering-rsvp.md`](../features/catering-rsvp.md).

## event (H45, H47)

The current edition's settings: event identity/tagline, the public countdown
windows (doors-open vs. hacking window vs. the read-only judging window
mirrored from `queue_settings`), venue name/GPS, Wi-Fi credentials
(staff-only — never on the public feed), and the Apple/Google Wallet pass's
configurable back-field list and per-field visibility. See
[`event-config-wallet.md`](../features/event-config-wallet.md).
