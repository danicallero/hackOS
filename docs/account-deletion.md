# Account deletion and irreversible anonymization (H54)

Data-lifecycle reference across API, clients, Postgres, object storage, offline
scanner paths, notification workers and audit/export paths. Not a legal opinion.

| Also read | For |
|---|---|
| [Data lifecycle by table](./account-deletion/data-lifecycle.md) | §14: what happens to every table and field. Update it when a table gains a user reference. |
| [Assumptions ledger](./account-deletion/assumptions.md) | A01-A49: standing decisions and their owners |

## State machine

Two server-selected outcomes plus one short operational transition:

```text
active --(no canonical accreditation)----------------> full deletion
active --(check_in_logs accreditation)--> removal_pending
                                      |\
                                      | +-- outside venue --> anonymous participant
                                      |\
                                      +---- inside venue --> pending exit
                                                          --> staff/system exit or
                                                              recovery expiry
                                                          --> anonymous participant
                                      pending exit keeps only transient
                                      recovery/exit identity; wallet rows are
                                      voided and provider invalidation starts
                                      immediately; finalization revokes
                                      sessions/accounts/push and removes the
                                      remaining profile data
                                      no anonymous-to-user mapping
```

The mobile and web clients call `GET /api/me/removal-eligibility` and do not
infer the mode from a badge, cached profile, or client boolean.  `DELETE
/api/me` is selected only when the server sees no canonical accreditation;
an inconsistent open door session may briefly use its pending-exit path while
it is reconciled.  `POST
/api/me/anonymize` is explicit and requires `{ "confirm": true }`.  Admin
equivalents are capability-gated under `/api/users/:id`.

The authoritative eligibility check is `getAccountRemovalEligibility()` in
`apps/api/src/modules/account-removal/eligibility.ts`; the locked preflight is in
`preparation.ts`, and the public `removal.ts` entry point re-exports the
removal workflow. Orchestration, relation scrubbing, finalization and retry
processing live in `orchestrator.ts`, `scrub.ts`, `finalization.ts` and
`worker.ts`. A row in
`check_in_logs` is the canonical accreditation boundary. Door/activity/badge
history is inspected as an integrity signal when accreditation is absent; it
does not, by itself, turn the account into a permanent anonymous-audit case.
Acceptance, applications, tickets, wallet passes, permissions, and
notifications alone do not force anonymous retention.

After anonymization the `users` row, credentials, identity-bearing service
relationships, personal files, direct identifiers, and raw operational scan
rows are deleted or detached as applicable.
Before those rows are destroyed, the verified attendance total is calculated
and stored on a new `anonymous_participants.id` generated with
`crypto.randomUUID()`; no deterministic input and no mapping table is used.
The anonymous row contains a random subject ID, verified venue minutes, and
dynamic application values explicitly marked `ANONYMOUS_AUDIT` in the immutable
form version used by each submitted response. The current HackUDC event
configuration starts with age, gender, university, degree, graduation year, and
origin city, but future configured dimensions do not require anonymization-
service changes. The `seed-mock` script's fallback form is intentionally a
minimal local-dev form (`major`, `location`, `motivation`, and `github`) and
does not define retention; it is used only when no event application exists.
The deployed application's immutable form version, not that fallback, is the
authority for retained fields.
Missing values are omitted. The guarantee is scoped precisely: the retained
record has no identity mapping in the hackOS Postgres database. Provider copies,
browser/device caches, infrastructure logs, backups, and inference from an
unusually small demographic cohort require the operational controls and
confirmations listed below.

## 1. Flows

### Identity and access

Registration is external to hackOS.  An accepted participant or authorized
staff member receives an app-capable account; acceptance itself is not a
mobile login grant.  Better Auth credentials live in `accounts`, server
sessions in `sessions`, and the identity/profile in `users`.  The illustrative
display role is derived from assigned roles and event relationships in
`apps/api/src/modules/access/role.ts`; there is no role column to preserve
or anonymize (the actual permission truth — `user_roles`/`role_capabilities` —
is a grant table, handled below like any other access relationship).

Degree proposals remain in the shared catalog after their proposer leaves.
Removal clears `university_degrees.proposed_by` and its `suggested_by` reference,
deletes the departing person's own responses (drafts included), and preserves
other applicants' answers. Staff cannot delete a degree still referenced by an
application response; consolidation is required instead (H12/H54).

### Removal request

1. The authenticated client reads the server preflight. If the primary email
   is verified, the client requests a short-lived one-time security PIN and
   submits it with the destructive request. A real account with no usable
   email code must instead re-enter its current credential password; synthetic
   fixture accounts use the fixture-only PIN path.
2. `prepareAccountRemoval()` locks the permission graph and target user,
   re-evaluates the boundary, and commits `account_state = 'removal_pending'`
   with the selected action. A live open session produces `pending_exit`, not
   a rejected privacy request.
3. For a finalizable request, sessions, Better Auth accounts, push tokens,
   dietary values, dietary/meal-plan confirmation timestamps and sponsor meal
   plans (`activity_rsvps`, #933) are removed in preparation. For `pending_exit`, those
   identity and catering rows remain only for the fixed recovery window so the
   participant can cancel or staff can record the exit; `account_state` blocks
   normal participant activity. Wallet rows are marked `voided` during removal
   preparation (including `pending_exit`) and provider invalidation is
   attempted immediately. Cancellation never reactivates that old pass; a
   later issuance creates a fresh row. Finalization deletes the voided rows.
4. S3/MinIO uploads, DSR exports, and provider wallet artifacts are cleaned
   outside the database transaction. A storage failure returns `503
   removal_storage_pending`; a provider failure returns `503
   removal_provider_pending`. Both keep the account inaccessible and queue a
   bounded retry.
5. Once a valid staff/system exit, H24 certainty-window expiry, or the fixed
   recovery deadline makes a pending request finalizable, `finalizeAccountRemoval()` takes a new
   transaction, computes the verified
   attendance total before destroying activity rows, creates the random
   anonymous subject where required, scrubs relationships, and deletes the
   `users` row. The final operation is idempotent through the pending state and
   self-service completion idempotency record.

### Client flows

- Web: `apps/web/src/app/(app)/settings/profile/danger-zone.tsx` renders the
  server-selected “Delete account” or “Anonymize my data and close account”
  action, keeps the action available while inside, explains the concise
  consequences, links the Privacy Policy, confirms with an accessible modal,
  requests a one-time PIN for verified primary email accounts, sends
  `Idempotency-Key`, clears app-owned browser storage, signs out, and redirects
  even when the response is ambiguous after the server has revoked access.
- Mobile: `apps/mobile/components/delete-account-screen.tsx` performs the
  same preflight, consequence review and inline verification flow, requests
  the same verified-email code, sends the authenticated API request, clears
  native app data and scanner cache, signs out, and explains that a
  storage/network error may still have completed server-side. The verification
  screen keeps the code field anchored in a fixed keyboard-aware layout and
  reserves safe space for the final destructive action. A pending-exit
  response leaves the authenticated recovery surface available: after sign-in
  it shows the expiry countdown, tells the participant to ask staff to record
  the exit, and offers cancellation or sign-out until a valid exit, H24
  certainty-window expiry, or the fixed recovery deadline wins.
- Email is a secondary support/privacy link only; the security PIN email is
  issued by the authenticated in-app flow. Email is not the mechanism that
  starts deletion or anonymization.

## 2. Where identity hides

Important indirect paths are `application_responses.responses` (including
file keys and demographic answers), `project_files` originals/thumbnails, invite
redemption snapshots, `audit_log.before/after/reason/entity_id`, notification
payloads, DSR `storage_key`, meal inbox `badge_id/result/error`, object-store
keys, wallet device identifiers, and offline scanner queues.  A foreign key
scan alone is therefore insufficient.

## 3. Open risks

Not provable or closable from this repository:

| ID | Risk |
|---|---|
| F04 | Legacy records with door, activity or badge history but no accreditation follow full deletion with a warning; the reconciliation procedure needs legal/product confirmation. |
| F06, F14 | A device that never reconnects keeps its encrypted queue and cannot be remotely wiped. Device management or reinstall is the control. |
| F07 | Installed Wallet passes and provider delivery logs are outside the database. |
| F08 | Application and web-server logs, analytics, database backups/WAL, object versioning and provider logs need confirmed lookup, retention and purge controls before claiming system-wide erasure. |
| F11 | Age, gender, university, degree, graduation year and origin city can identify a person in a rare cohort. Small-cell suppression is not implemented; the audit owner decides before publishing combinations. |
| F15 | Shared public repositories and external documents can identify a person independently of hackOS. A shared project is preserved for its remaining members. Confirm the Privacy Policy wording matches the external-content policy. |
| F18 | "Delete" means full deletion only and "anonymize" the irreversible alternative. Privacy Policy and App Store disclosures must match operational retention. |
| F19 | Provider deletion, object-storage fault, lost-response, concurrency-under-load, offline-device retirement, backup-purge and rare-cohort tests need deployment fixtures; they are release gates. |

## 4. Authoritative deletion boundary

`getAccountRemovalEligibility()` is authoritative and is called again under a
`SELECT ... FOR UPDATE` lock before pending is committed. It currently returns:

| Condition | Result |
| --- | --- |
| No `check_in_logs`, `time_logs`, or `activity_logs`; no current badge; empty badge history | Full deletion (`DELETE /api/me`) |
| A `check_in_logs` accreditation exists | Irreversible anonymization (`POST /api/me/anonymize`) |
| No accreditation, but a door/activity/badge reference exists | Full deletion with `inconsistent_operational_reference` warning; reconcile the legacy artifact safely |
| The selected action has a latest valid `time_logs.kind = 'in'` at the current DB time | Request is accepted as `202 pending_exit`; access is revoked, only an exit scan is allowed, and that valid exit triggers finalization |
| A ticket, wallet pass, acceptance, application, permission, notification or preference exists without operational history | Still full deletion eligible |

This is intentionally a backend fact, not a client-side `hasCheckedIn` flag.
`check_in_logs` is the canonical physical boundary. The other references are
integrity signals: they trigger safe cleanup and a warning shown only to staff
on the person's user page (the participant's own Danger zone, web and mobile,
does not show it: they cannot act on it), but do not silently become a
permanent retention requirement. A product decision may change the
reconciliation rule, but it must change the server function and tests together.

## 5. Anonymous-account design

`anonymous_participants` has these permanent fields:

```text
id (random UUID), guaranteed_presence_minutes, created_at
```

Application values are normalized in `anonymous_participant_fields` with the
anonymous subject UUID, non-identifying form/application context, field key,
optional semantic dimension, original field kind, and typed JSON value. This
keeps retained fields queryable without a new table column for every future
audit requirement.

The UUID is generated only at finalization with `randomUUID()` and is not
derived from the user ID, email, name, DNI, badge or a hash of any of them.
There is no bridge table, mapping column, reversible encryption key, or
idempotency response containing the original identity. The original `users.id`
is deleted. Raw check-in and time logs are used to calculate the aggregate,
then deleted; the schema has no anonymous foreign key for retaining them. A
final anonymous audit event contains the retained-field list but suppresses
request IP, user agent, and request-supplied reason text.

The demographic values are not assumed to live only on `users`: the extractor
reads each application response together with the immutable form snapshot
stored on that response and the current university directory value. It copies
only fields whose snapshot explicitly says `retention_mode =
anonymous_audit`; unmarked fields are destroyed with the response. The
optional semantic dimension is an open stable slug for reporting, not a
hardcoded whitelist. The current event configuration uses age, gender,
university, degree, graduation year, and origin city; the `seed-mock` fallback
form is deliberately smaller and has no retention flags. Another application
may retain a different explicitly configured field. A missing answer produces
no row and no fabricated value. Labels and translations have no retention
effect.

The guarantee is “not recoverable through normal hackOS database relationships”
and not “impossible for every external observer to infer.” Cohort-size risk,
provider copies, backups and logs are separate controls ([A07-A09, A17](./account-deletion/assumptions.md)).

The permanent audit trail keeps only the names of the person's visible roles;
every role assignment row is dropped (H8, H53).

## 6. Operational retention and dietary data

During the event, `users.food_intolerances`,
`users.food_intolerance_notes`, the derived `dietary_data_state`, and sponsor
meal plans (`activity_rsvps`, #933) are available to authorized
logistics paths. Meal plans are personal (not special-category) data; they are
deleted with the account and never copied to anonymous audit data. Native scanner snapshots include only
what a staff scanner needs at the point of service; meal inbox rows use the
badge only as a transient retry credential. Terminal meal results retain
counts/status and clear `badge_id`; they do not retain dietary fields.

An anonymization request while the participant is inside is accepted as a
pending-exit transition. Access and participant services are revoked, meal and
other new activity writes are blocked, and only an exit lookup/scan may use the
temporary operational identity. Staff must record the exit; the valid exit
then triggers finalization. Dietary values remain available only during this
reversible transition so staff can safely complete any already-in-flight
catering operation; they are cleared during irreversible finalization and are
never copied to the anonymous record. Cancellation restores the active account
before the exit, certainty-window expiry, or deadline race is won. Both clients state that the request ends
participation before confirmation.
Dietary data is not copied into `anonymous_participants`, audit snapshots,
exports, notification history, or the permanent anonymous dataset by the H54
code. The remaining check is operational: purge provider/email/server logs and
offline copies (§3).

## 7. Venue-presence calculation

`guaranteedMinutesAtRemoval()` reads:

- valid `time_logs` `in`/`out` events for the user;
- `activity_logs` events; and
- help requests the user opened or solved, at `resolved_at` (H66). Like
  activities, they can confirm or renew a presence window under the existing
  H24 policy.

It uses the PostgreSQL clock as cutoff and
`editions.presence_certainty_window_minutes` (default 720 minutes). An
interval receives permanent credit only when an exit, an in-window activity or a
help request solved in that window secures it. Expired provisional intervals and
conflicts receive zero credit; invalid `time_logs.kind` values cannot survive the
validated database constraint. The total is floored to complete minutes and stored in
`anonymous_participants.guaranteed_presence_minutes` before raw activity rows
are deleted.

Edge behavior:

| Case | Behavior |
| --- | --- |
| Missing door-out | Provisional interval expires and contributes zero unless an in-window activity secured it; an open current session leaves an accepted removal request pending until exit. |
| Duplicate rapid `in` | Live scanner rejects it; a manually corrected `in → in` sequence is marked conflicting and credits zero for the affected window. Invalid `kind` values cannot survive the validated database constraint. |
| Manual correction | Manual rows use the same calculator; invalid ordering is visible to staff and cannot manufacture guaranteed time. |
| Accreditation before first door scan | Check-in crosses the removal boundary, but it contributes no presence minutes until an interval is secured. |
| Participant still inside | The request returns `pending_exit`; no anonymous row is created yet. Only a valid exit path is allowed, and its completion triggers finalization. |
| Event still running | Client warning includes participation termination, access/service/proof loss; server accepts the request and waits for exit. |
| Event-end closer | It writes the exact system-generated `out` at `editions.ends_at`; that automatic event-closing exit is a valid pending-removal completion path. An already-expired H24 certainty window is also valid without fabricating an `out`. |

For a pending request, a normal current staff `out`, the exact event-end
system-generated `out`, or expiry of the latest H24 certainty window makes the
transition safe. The event-end path is matched to `editions.ends_at`;
missing event dates suppress only the live-event warning and never bypass the
accreditation boundary.

## 8. Mobile and web UX

Both clients use an Account/Data danger zone and server preflight:

| State | Primary action | Required explanation |
| --- | --- | --- |
| Fresh account | “Delete account” | Permanent deletion of the account, credentials, tokens, profile, files and related non-operational data; event spot/services end. |
| Operational history | “Anonymize my data and close account” | Identity is destroyed; verified attendance and explicitly configured anonymous application values remain under a random subject without a link to the person. |
| Live open venue session | Same action remains visible; request returns `pending_exit` | The request ends participation, permits only the recovery/exit process, and completes irreversible closure after staff records a valid exit, the H24 certainty window expires, or the fixed recovery deadline expires. |
| Any anonymization | Concise confirmation warning + Privacy Policy link | Identity is removed; explicitly retained anonymous audit data may remain without a link; named certificates, ECTS evidence and identity-linked participation proof cannot be issued later. |

The modal is keyboard and screen-reader reachable on web, mobile uses native
confirmation, and copy exists in es/gl/en. A normal business conflict leaves the
page in place so the person can correct it.

## 9. Backend and API

| Surface | Implementation |
| --- | --- |
| Preflight | `GET /api/me/removal-eligibility`; admin `GET /api/users/:id/removal-eligibility`. |
| Recovery status / cancel | `GET /api/me/removal-status` reports the server-authoritative pending-exit state; `POST /api/me/anonymize/cancel` cancels a self-service pending request before its exit, H24 certainty-window expiry, or fixed recovery deadline. |
| Full delete | Authenticated `DELETE /api/me`; admin `DELETE /api/users/:id`; both re-evaluate and select full deletion only without canonical accreditation. Verified-primary-email self-service calls include the one-time PIN. An inconsistent open session may return `pending_exit` before deletion. |
| Anonymize | Authenticated `POST /api/me/anonymize` with `{confirm:true}`; admin `POST /api/users/:id/anonymize`; admin requires `ADMIN_ALL` and cannot target self. Verified-primary-email self-service calls include the one-time PIN. An open session returns `202 pending_exit`, not an error. |
| Security PIN | Authenticated `POST /api/me/removal-pin`; the server locks the active account, invalidates older challenges, stores only an HMAC digest/nonce, and queues the six-digit code through `notification_outbox`. |
| Authentication | Active-user guard rejects `removal_pending`/deleted users from ordinary participant services; the profile guard allows only pending recovery/status/cancel. Verified-primary-email self-service requests also require a short-lived one-time PIN. Recovery sessions may be inserted or expiry-refreshed only for the same pending identity and only inside its fixed deadline; direct session ownership reassignment is rejected. A sign-in or session refresh that this guard refuses answers `403` with `account_removal_pending` (sign-in only after the password checks), and any other write it refuses answers `409` with the same code. Sessions, Better Auth accounts and push tokens are removed during preparation for finalizable paths and during pending-exit finalization. |
| Authorization | `/me` avoids caller-supplied target IDs; admin routes use capability guards and self-protection. |
| Idempotency | Clients send keys; self completion is moved to an identity-free scope before deleting `users`; pending-exit scanner responses omit target identity; completion writes cannot be regressed by a late `202`; stale in-flight records can be reclaimed. |
| Storage | Exact subject upload path, response-derived upload prefixes, the subject's `profiles/<id>/` prefix (account photo and directory CV, #934/#935), DSR export prefixes and known storage keys are deleted, and so is the `campaigns/<id>/` prefix of each campaign a review account created (#1420); S3 deletion errors are surfaced and retried. |
| External identity | Google Wallet objects are expired where configured; Apple Wallet push invalidation is attempted; unregistered passes are already gone. |
| Writers | The baseline installs active-user reference triggers for every direct FK to `users`; domain writers also use active filters and row locks. |
| Audit | Removal deletes the audit rows about the person. What they did to others stays without actor, reason, request, IP, device or any content that could identify them, and with nothing that joins those rows together ([Audit trail](./audit-trail.md#what-is-kept-and-for-how-long)). The final anonymous event has no IP/user-agent. |

## 10. Schema

The H54 lifecycle gate, anonymous subject and fields, nullable operational actor
references, immutable form versions, fixture markers, badge-assignment fence,
keyed scanner denylist, pending-exit rules, presence checks and active-user
reference triggers come from the `0001_hackos_baseline.sql` consolidated
baseline; later changes are new migrations. Migrations need no
`BETTER_AUTH_SECRET`.

## 11. Offline caches and external copies

### Native staff scanner

`apps/mobile/lib/scanner-db.native.ts` stores the roster encrypted with
AES-256-GCM and scopes queues/sync state by signed-in owner. A successful
snapshot is replace-all, no raw central tombstone values are returned, and
sign-out wipes the roster. Closure wipes the local account/cache. A queue item
rejected as `not_found`, `badge_unknown`, or `badge_revoked` is deleted rather
than retained indefinitely. An offline device that never reconnects cannot
receive a tombstone or a remote wipe; it must be covered by device management
and the release/reinstall procedure.

The current permanent denylist is deliberately unlinked and stores only a
stable HMAC digest of the raw badge/ticket credential. That is not an anonymous
audit record. Ordinary badge rotation may assign the old physical badge to a
different participant; the server records the new assignment boundary and
rejects offline events timestamped before that replacement. A credential
retired with an account remains globally tombstoned, because an arbitrarily
late offline scan must not resolve to a replacement participant. The server
also rejects a retired ticket token when it is presented as a badge.
The retired pre-H54 `hackos-scanner.db` is not migratable: its plaintext
pending rows had no trustworthy owner, and its roster also contained personal
data. On the first authenticated queue access, current code closes and
deletes that app-owned database plus `-wal`, `-shm`, and `-journal` sidecars;
it never imports or replays those rows. A device upgrade therefore requires
staff to re-record any scan that existed only in the old queue. If the OS
refuses deletion, queue initialization fails closed and retries later, so the
old identity-bearing file is not used while it remains present.

### Web staff storage

The web has no scanner or offline queue; scanning is done in the mobile app.
`clearWebAccountData()` clears the app-owned local/session-storage namespace
during closure, including ciphertext left by the retired web meal queue, and
deletes that queue's IndexedDB key store.

### Wallets, logs, backups

Database wallet rows are voided during removal preparation and deleted at
finalization, along with access tokens, device registrations and credentials.
Google objects are expired and Apple update pushes are attempted during
preparation, including for `pending_exit`; a canceled request leaves the old
row/pass revoked and a subsequent issuance creates a new active row. Installed
passes and provider delivery logs are not controlled by Postgres.
The same distinction applies to reverse proxies, analytics,
exception telemetry, PostgreSQL WAL/backups and S3 versioning. The codebase
does not expose those retention systems, so “irreversible” must not be used to
claim those systems have been purged without an operations runbook.

## 12. Concurrency and races

The safe ordering is:

```text
lock permission graph + user
        |
        +--> state = removal_pending; revoke auth/delivery
        |          |
        |          +--> if open: pending_exit; only valid `out` is accepted
        |          +--> direct-FK triggers reject other identity references
        |
        +--> external cleanup (retryable)
        |
        +--> lock user; re-check exit; compute/migrate audit evidence;
                    scrub; delete user
```

The following races are covered:

- check-in vs removal: the first transaction holding the user row wins; the
  other either becomes part of history before pending or receives an active
  state conflict;
- door scan vs removal: presence writers lock/filter active users, and the
  baseline trigger rejects late identity references except the pending
  participant's valid `out`; exit completion rechecks the same row lock;
- meal scan vs removal: active badge/ticket lookup and permanent tombstones
  reject stale scans; terminal inbox data is minimized;
- judging/teams/notifications: readers exclude closed users; direct FK writes
  are guarded; notification dispatch claims a row under the user lock and only for
  active accounts, so a removal that commits first stops the send. One that commits
  during a send does not recall the message already going to the provider;
- event-end closer vs removal: candidate user rows are locked and rechecked;
- push and export jobs: active checks, request-owned export prefixes and
  finalization cleanup prevent post-closure delivery/resurrection;
- repeated request: locked pending action cannot change from delete to
  anonymize or vice versa; self completion replay is identity-free;
- pending-exit response race: the scanner's durable response is sanitized
  before idempotency persistence, and a late request response cannot overwrite
  a completed result;
- partial failure: pending state prevents access restoration, storage deletion
  is idempotent, and retry jobs are bounded.

Remaining non-transactional limits are offline devices and external providers.

## 13. Apple App Store review

Apple’s current [App Review Guidelines, section
5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/) says that
apps supporting account creation must offer account deletion within the app.
Apple’s [account-deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
also says the control should be easy to find, should cover the account and
associated personal data, and should explain when completion takes additional
time or when data is retained under an applicable requirement.

The unusual hackOS model does not remove the review risk: registration is
external and access is restricted, but the app still presents authenticated
account-based functionality and must give a reviewer a reachable account/data
control. The release checklist must provide a seeded accepted participant (and
staff account where relevant), credentials through App Store Connect review
notes, and the exact path to Settings → Account & Data.

Likely review failures if regressed:

- only a `mailto:` link or support ticket starts the operation;
- the button says “delete” while the backend retains identity;
- the app says “all data deleted” while anonymous audit, wallet/provider,
  offline or backup copies remain;
- the reviewer cannot reach the danger zone because the account is not
  accepted/authorized;
- privacy policy, App Store privacy answers and implementation disagree.

There are no purchases or subscriptions. Certificates are deleted with the
account, so product must not promise a later named proof after anonymization
unless it deliberately changes the retention model.

The repeatable accepted accounts and the synthetic participant judging queue
used to exercise these states are documented separately in
[Synthetic reviewer fixtures](./reviewer-fixtures.md). That fixture system is
isolated by persisted markers from real participant operations, statistics,
exports and the permanent anonymous audit dataset while running in the same
deployed API/database; its admin-only usage signal records only the current
generation's most recent successful sign-in timestamp and trusted IP origin.

## 15. Tests

Under `apps/api/test/identity/`: `profile.test.ts`, `anonymization.test.ts`,
`anonymous-audit-extraction.test.ts`, `scrub-atomicity.test.ts`,
`review-fixtures.test.ts`, `wallet-provider-cleanup.test.ts` and
`erasure-walk.test.ts`. Presence calculation:
`apps/api/test/logistics/estimate.test.ts`. Fixture isolation in exports:
`apps/api/test/applications/files-export.test.ts` and
`apps/api/test/exports/bundle-leakage.test.ts`.

## 16. Code map

- `apps/api/src/modules/account-removal/`: `removal.ts` (public entry),
  `eligibility.ts`, `preparation.ts` and `artifacts.ts` (external cleanup),
  `sanitize.ts` (retained values), `scrub.ts`, `finalization.ts`,
  `orchestrator.ts`, `worker.ts` (retries); fixture queues in
  `review-fixture-queues.ts` and fixture roles in `../access/review-fixture-roles.ts`.
- `apps/api/src/modules/account/routes/profile.ts`: the person's own routes.
- Schema: `0001_hackos_baseline.sql` plus later migrations.
- Clients: `apps/mobile/components/delete-account-screen.tsx`,
  `apps/web/src/app/(app)/settings/profile/danger-zone.tsx`,
  `apps/web/src/lib/privacy-removal.ts`; legal copy in
  `apps/web/src/components/legal/`.

## Standing review gate

Any change to this flow needs A01-A05, A09, A12, A18 and A20 re-confirmed, and
operations' provider, cache, log and backup retention re-checked. Never retain
identity to preserve certificates or implementation convenience.

## Multiple editions

Deletion and anonymization reach every edition, closed ones included: the
erasure transactions run with closed-edition writes allowed
(`withClosedEditionWrites`). Anonymization also records
`anonymous_participant_editions` (anonymous id, edition, guaranteed presence
minutes in that edition, computed with that edition's presence only), one row
per edition the person took part in; `anonymous_participants` keeps the global
total. Neither table maps to a person. `erasure-walk.test.ts` discovers every
foreign key to `users(id)` from the catalog and fails if a row still references
a removed person.

H53 traceability also clears a departing user from `initiated_by`. Request correlation is detached from surviving rows related to deleted audit entries. Device actions retain internal subject pointers for erasure, never raw device identifiers in the audit entity ID. See [Audit trail](./audit-trail.md).
