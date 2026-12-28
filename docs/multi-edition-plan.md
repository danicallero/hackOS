# Multi-edition support

One installation hosts one edition per year without mixing their data and
without people losing their identity; each participant applies again every year.
Implemented (migrations `1001_multi_edition.sql`,
`1002_content_reports_edition.sql`). Section numbers are cited from code; keep
them stable (gaps are retired sections).

## 1. Decisions

| Topic | Rule |
|---|---|
| Users, profile, preferences | Global, persist across editions |
| Companies | Per edition, one row per company and edition, created from scratch each year with no link between years |
| Roles | `roles` and `role_capabilities` are one global catalog; assignment (`user_roles`) is per edition. Only protected roles (`system:superadmin`, provisioned by CLI) are global |
| Mentor profiles and the like | Stored per edition; hidden where the person lacks the role, never deleted for that |
| Catalogs (universities, degrees, form libraries, help topics) | Global |
| No role in the current edition | Someone who has not applied yet: sees that edition's application flow with global profile prefilled |
| Projects of past editions | Public and linkable forever |
| Closed edition | Read-only. Whoever had a role there browses it with the same screens and read permissions. Writing needs a reopen or a superadmin |

## 2. Data model

- `editions` has one row per edition, with its status, name, dates and settings
  (venue, project rules, pass, TV, onboarding…). `status` is one of `draft | active | closed`. `event_key` is text matching
  `^[a-z0-9][a-z0-9-]{0,39}$` (readable in URLs and exports).
- `editions.is_current` marks the **current** edition; an index allows only one.
- Every edition-owned root table has `event_key` (FK to `editions`, `ON UPDATE
  CASCADE`, default `current_edition()`) and the closed-edition guard trigger.
  Children inherit the edition through their FK; children with their own column
  copy it from the parent by trigger. A new edition-owned table follows the same
  pattern.
- `current_edition()` returns the request's `X-Edition` (set by the API as
  `hackos.edition` on the connection), else the current edition.
- `user_roles` is unique on `(user_id, role_id, event_key)` with `NULLS NOT
  DISTINCT`; the `user_roles_edition_scope` trigger nulls the edition of
  protected roles and rejects `NULL` for the rest.
- `edition_participation` (view) lists the editions a person took part in: a
  role, an application or a company membership.
- Unique per edition: company name, diary pair, ticket (`(user_id, event_key)`),
  certificate approval, helper profile, scanner revocations, live wallet pass
  and live certificate. Globally unique: `users.badge_id`,
  `sponsor_stand_tags.code`, `tickets.token`, certificate `code`.
- Global: accounts and sessions, public profiles, notification preferences and
  push tokens, catalogs, `notification_outbox`, `audit_log`,
  `idempotency_keys`.
- `queue_settings`, `wallet_settings`, `certificate_settings`,
  `live_activity_settings`, `notification_automation_settings` and
  `sponsor_faq` keep one row per edition, keyed by `event_key` (with `ON UPDATE
  CASCADE ON DELETE CASCADE`). `id` stays nullable and `UNIQUE` with `id = 1`
  on the current edition's row only for rolling-deploy compatibility; new code
  filters by `event_key = current_edition()` (or the pass's own `event_key`).
- The legacy key `default` can be renamed once, by the first `eventKey` change
  in `PUT /api/event` (cascades everywhere). Any later key change creates or
  activates another edition.

## 3. Authorization and closed editions

- Capabilities come from the roles of the viewed edition plus global roles.
- Every mutation passes one shared `preHandler`, backed by the database trigger
  (SQLSTATE `HKE01` maps to `EditionClosedError`, 409 `edition_closed`). Routes
  declare their write scope in the access policy: `scoped` (default), `current`
  (settings singletons; also rejected while viewing another edition), `global`
  (account, catalogs, edition lifecycle) or `self-service`.
- In a closed edition only capabilities marked `read` in `CAPABILITY_ACCESS`
  survive; `*` expands to all read ones.
- Workers and scheduled notifications ignore closed editions; scanners and QR
  codes of one write nothing.
- Closing freezes what organizers administer, not a participant's own
  after-event record: a self-issued attendance certificate
  (`POST /api/me/certificates`, `.../issue`) is `self-service`, with the usual
  eligibility. Staff issuance, revocation and configuration stay blocked.

### Effects of closing

One transaction, audited, idempotent; a draft edition cannot be closed.

- Draft projects become `not_submitted`.
- Pending queue entries become `cancelled` (the same terminal state a queue
  clear uses, so nobody is penalized; exports show `not_evaluated`), each with a
  `queue_history` row `edition_close`. Judging sessions end and rooms pause.
- `open` and `claimed` help requests become `cancelled`; `resolved` ones stay.
  Ongoing help windows and helper availability end now, future ones are removed.
- Pending announcement notifications and the pre-event reminder are dropped.
- Campaigns, their pieces and their deliveries keep their status and become read-only. Their pending
  renders are canceled by the worker's next tick.
- **Nobody is notified** (no push, email or in-app): the event is over.

Reopening restores only the ability to edit. It revives no notification,
request, queue entry or submission.

## 4. Viewed edition and lifecycle

- Clients send `X-Edition: <event_key>` per request, not a session field; absent
  means the current edition. Web and mobile reset to the current edition on
  sign-in and sign-out (mobile also on launch, web at the end of the browser
  session).
- `GET`/`HEAD` of a published (non-draft) edition needs only the header, signed
  in or not: without a role there are no permissions. Writing there needs
  participation or superadmin. Draft editions are superadmin-only until
  published.
- By-id resources (`/gallery/:id`, a company, project or challenge) take the
  edition from their own row, so shared links work whatever the opener has
  selected. List reads vary their cache by edition.
- `GET /api/me/editions`: the current edition, published ones the user took part
  in, and all for a superadmin. The selector shows when there is more than one.
- Lifecycle (`event:manage`): create (`draft`), activate, close, reopen, delete
  (non-current and unused editions only). Creating copies no companies, stands,
  challenges or personal data.
- A new edition copies the rules of the current one: time zone, TV language, pass
  labels and visible fields, presence window, what sponsors and staff must fill
  in, shirt sizes, meal plan deadline, who may ask for help, project rules
  (team size, GitHub, who sees drafts and the gallery), queue operational
  settings (rest buffer, pre-call ETA, requeue prompt, called-too-long
  threshold), certificate settings, Live Activity settings, and notification
  automation settings. Dates (including judging dates and `wish_opens_at`),
  venue, Wi-Fi, tagline, texts on the pass, onboarding, Wallet overrides/artwork
  and `sponsor_faq` start empty.
- Activating another edition only moves `is_current` (and the compatibility
  `id = 1` marker on the six settings tables), so all its settings come with
  it, and the previous edition finds its own when it comes back. The one
  exception is the Wi-Fi password, a credential: it is erased when the edition
  is left and must be typed again. A closed edition must be reopened before
  activation.

Not built: continuing a project from an earlier year
(`repos.continues_repo_id`).

## 8. Retention and public data

- **8.1** Anonymous retention (`anonymous_participants`) stays global.
- **8.2** Projects of closed editions stay public and linkable forever; an
  anonymized author stops being credited.

## 9. Reassigning tags, wristbands and badges

The physical code (NFC UID, `STAND-…`, `users.badge_id`) is reusable; what
belongs to an edition is its **assignment**. History (diary, check-ins, logs)
points at the person or company, not the code, so reassigning erases nothing.
A code has one holder at a time.

- **Stand tags:** a tag held by a company of a **closed** edition can be moved
  to a company of the edition in scope (audited); otherwise it is rejected.
- **Badges:** assigning a code whose holder's assignment belongs to **another**
  edition releases it from them (audited, recorded in `badge_id_history` with
  its edition). A holder in the same edition is rejected with a business error.
- **Revocations** carry `event_key` and count only in their edition: a
  revocation from one year never blocks the same code the next.

## 10. Anonymization across editions

Full table-by-table policy: [account deletion](./account-deletion.md). It reaches
every edition, closed ones included, and `erasure-walk.test.ts` fails if any FK
to `users` still references a removed person. Edition-specific rules:

- A shared project stays public for its remaining members, without the person's
  name or profile link; if they created it or linked it to GitHub, the
  repository link goes too. Solo projects are deleted. Project names are never
  rewritten or hidden, even if one identifies the person.
- `anonymous_participant_editions` records the editions and guaranteed presence
  of each anonymous participant, mapped to nobody.
- Certificates of past editions stay verifiable after closing. An anonymized
  person's certificates and approvals are **deleted** in every edition and
  verify as nonexistent: a consequence accepted with anonymization.
