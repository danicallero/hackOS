# Account deletion and anonymization (H54)

How a person's account and data are removed: which of the two outcomes applies, what each
step does, what stays behind and why. It describes the system and is not legal advice.

| Also read | For |
|---|---|
| [Data by table](./account-deletion-data.md) | What happens to each table and field. Update it when a table gains a reference to a person |
| [Assumptions](./account-deletion-assumptions.md) | A01 to A49: the decisions behind this and who owns each one |

## The two outcomes

| | Full deletion | Irreversible anonymization |
|---|---|---|
| When | The person was never accredited at the event (no `check_in_logs`) | There is an accreditation |
| Route | `DELETE /api/me`, `DELETE /api/users/:id` | `POST /api/me/anonymize` with `{ "confirm": true }`, `POST /api/users/:id/anonymize` |
| What stays | Nothing about the person | A random subject with their verified venue minutes and the answers that the form marked for anonymous audit |

The server decides with `getAccountRemovalEligibility()`
(`apps/api/src/modules/account-removal/eligibility.ts`), and checks again under a lock before
it commits. Clients ask `GET /api/me/removal-eligibility` and never infer the outcome from a
badge, a cached profile or a flag.

- Being accepted, having applied, a ticket, a pass, permissions or notifications do not force
  anonymization.
- Door, activity or badge records **without** an accreditation are treated as an
  inconsistency. The account is fully deleted, and staff see the warning
  `inconsistent_operational_reference` on the person's page. The person does not, because
  they cannot act on it.

## Steps

```text
active ──▶ removal_pending ──▶ outside the venue ──────────────────▶ finalized
                          └──▶ inside: pending_exit ──▶ safe exit ──▶ finalized
                                         └──▶ cancelled by the person ──▶ active
```

1. **Proof.** With a verified primary email, the person asks for a six-digit PIN
   (`POST /api/me/removal-pin`) and sends it with the request. If that email is not
   verified they enter their current password instead. Synthetic review accounts use the PIN
   of the fixtures. Wrong PINs and passwords are limited to 10 an hour.
2. **Preparation.** Locks the permission graph and the user, checks the outcome again and
   commits `account_state = 'removal_pending'`. From here the account cannot act as a
   participant. Wallet passes are voided and the providers are told at once.
   If the person is outside the venue, sessions, accounts, push tokens, dietary data and RSVPs
   are deleted too.
3. **Files and providers.** Uploads, exports and wallet objects are removed outside the
   database transaction. A failure answers 503 (`removal_storage_pending` or
   `removal_provider_pending`), keeps the account closed and queues a retry: up to eight
   attempts, waiting longer each time from one minute.
4. **Finalization.** A new transaction calculates the verified minutes, creates the
   anonymous subject if it applies, clears every reference and deletes the `users` row.

Code in `apps/api/src/modules/account-removal/`: `preparation.ts`, `artifacts.ts`,
`scrub.ts`, `finalization.ts`, `orchestrator.ts` and `worker.ts`. `removal.ts` is the entry
point.

### Inside the venue: pending exit

If the last door record is an entry whose presence window is still running, the request is
accepted as `202 pending_exit`. The identity is kept only so that staff can record the exit.

- It ends with the first of these: a valid exit recorded by staff, the automatic exit at the
  end of the event (`editions.ends_at`), the end of the presence window (H24), or the
  recovery deadline.
- The recovery deadline is the expiry of the session that made the request, or one hour if
  there was none. Signing in again does not extend it.
- Meanwhile the person can only see the status (`GET /api/me/removal-status`), cancel
  (`POST /api/me/anonymize/cancel`) or sign out. Any other write answers 409
  `account_removal_pending`, and a sign-in or session that is refused answers 403 with the
  same code.
- They cannot record their own exit, nor cancel a removal started by an admin.
- Canceling gives the account back, but not the old wallet passes: new ones are issued.
- Dietary data stays until finalization, in case a meal is already being served.

### Admins

They need `*`, and cannot remove themselves here. The rules are the same, without the PIN. A
retry after finalization answers 404, because the record of the request is deleted with the
person (A29).

## The anonymous record

`anonymous_participants` has a random UUID, the guaranteed minutes and the creation date.
`anonymous_participant_fields` has the retained answers, and `anonymous_participant_editions`
the minutes of each edition the person took part in.

- The UUID comes from `randomUUID()` at finalization. It is not derived from anything about
  the person, and there is no table, key or stored response that links it to them.
- Only the answers whose field says `retention_mode = anonymous_audit` are kept, as
  configured in **the version of the form the person submitted**. A later change of the form
  does not count, nor do labels or translations. A missing answer stays missing.
- The current form retains age, gender, university, degree, graduation year and origin city.
  Another form can retain others without code changes.
- The raw door and activity records are used to calculate the minutes and then deleted.
- The guarantee is that the hackOS database cannot link the record to the person. It does not
  cover backups, logs, copies at providers, or guessing who is behind a rare combination
  ([A07 to A09, A17](./account-deletion-assumptions.md)).

### Verified minutes

`guaranteedMinutesAtRemoval()` uses the H24 rules and the database clock. It counts door
records, activity records and help requests opened or solved by the person (H66).

- Time only counts when something secures it: an exit, or an activity or solved request
  inside the window (`editions.presence_certainty_window_minutes`, 720 by default).
- An entry without an exit that expired, and conflicting records such as two entries in a
  row, count zero. Manual corrections follow the same rules.
- An accreditation without door records adds nothing.
- The total is rounded down to whole minutes.

## What the person must be told

Web and mobile show the same action in the account's danger zone, also while the person is
inside, in the three languages:

| State | Action | It must say |
|---|---|---|
| Never accredited | "Delete account" | The account, files and data are deleted for good, and the spot at the event is lost |
| Accredited | "Anonymize my data and close account" | The identity is destroyed; the verified time and some answers stay without a link to the person |
| Inside the venue | The same | Participation ends now, and the closure completes after the exit |
| Any anonymization | | No certificate, ECTS proof or named proof of participation can be issued later. Link to the Privacy Policy |

Clients send an `Idempotency-Key`, then erase their local data and sign out. They do this even
if the answer is lost, because the server may have finished. Email is for support only: it
never starts a removal.

Apple requires account deletion inside the app
([guideline 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/),
[guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/)).
A review can fail if:

- the only way is an email or a support request;
- a button says "delete" and identity is kept, or the app says "all data deleted" while
  anonymous data or external copies remain;
- the reviewer cannot reach the screen. The accounts for that are the
  [reviewer fixtures](./reviewer-fixtures.md);
- the Privacy Policy, the App Store answers and the app disagree.

## Where identity hides

Following the foreign keys to `users` is not enough. Identity is also in the application
answers and their file names, project files and thumbnails, invitation records, the audit log,
notification payloads, export files, meal scan items, storage paths, wallet device ids and the
queues of offline scanners.

`erasure-walk.test.ts` reads every foreign key to `users` from the database and fails if a row
still points at a removed person. The other places have to be added by hand to `scrub.ts` and
to the [table](./account-deletion-data.md).

- **Audit log.** Rows about the person are deleted. What they did to others stays without
  actor, reason, request, address or device, and with nothing that joins those rows together
  ([audit trail](../api/audit-trail.md#what-is-kept-and-for-how-long)). The final event keeps
  the names of their visible roles and of the retained fields.
- **Shared projects** stay for the rest of the team. Shared catalogs keep the values the
  person proposed, without the proposer.
- **Every edition** is covered, closed ones included (`withClosedEditionWrites`).

## Copies outside the database

- **Staff scanners** (mobile). The roster is encrypted and erased on sign-out. Each owner's
  pending queue is encrypted too, survives an ordinary sign-out and is erased when the account
  is closed. An item answered as `not_found`, `badge_unknown` or `badge_revoked` is deleted. A
  device that never reconnects cannot be erased remotely: that needs device management or
  reinstalling the app.
- **Retired codes.** The badge and the ticket of a removed person go to a denylist, as a keyed
  digest without a link to them. Otherwise, a scan that arrives late from an offline device
  could be assigned to whoever has that badge next. An ordinary change of badge does not retire
  it: it can be given to someone else, and scans from before the change are rejected by their
  time (A30, A48).
- **Old scanner database.** `hackos-scanner.db` had scans without an owner. The app deletes it,
  with its sidecar files, and never imports it. If the system refuses, the scan queue does not
  open until it can.
- **Web.** `clearWebAccountData()` erases the `hackos*` and `queue-ops-*` keys. A feature that
  stores anything under another name must add it there (A10).
- **Wallet.** Google objects are expired and Apple devices are notified. A pass already on a
  phone is outside our control.

## Concurrency

Every write that names a person locks or filters the active user, and the trigger
`h54_require_active_user_reference` rejects new references to an account being removed.

| Race | Result |
|---|---|
| Check-in and removal | Whoever locks the user first wins: the check-in becomes part of the history, or it is rejected |
| Door scan and removal | Only the valid exit of a pending person is accepted |
| Late meal scan | Rejected by the active-account check and the retired codes |
| Notification and removal | The message is claimed under the user's lock, so a removal that commits first stops it. One already sent to the provider cannot be recalled |
| Automatic exit at the event's end | People are locked and checked again |
| Repeated request | It cannot change from delete to anonymize. The answer to a repeated self-service request holds no identity |
| The exit scan's answer and a late `202` | The stored scan answer has no identity, and the late answer cannot replace a finished result |

## Open risks

They cannot be closed from this repository:

- Logs, analytics, database backups, storage versions and provider logs need their own
  retention and purge. Until operations confirms it, do not claim they are erased.
- A rare combination of age, gender, university, degree, graduation year and city can identify
  someone. Nothing hides small groups: the audit owner decides before publishing.
- Public repositories and external documents can identify a person on their own.
- Old records with door, activity or badge history and no accreditation are fully deleted. The
  procedure needs product and legal confirmation.
- The Privacy Policy and the App Store answers must match what is really kept.
- Provider deletion, storage failures, lost answers, load, retired offline devices, backup
  purge and rare groups need a real deployment to be tested. They block a release.

## Before changing this flow

- Confirm again A01 to A05, A09, A12, A18 and A20, and the retention of providers, caches, logs
  and backups.
- Never keep identity to preserve certificates or because it is easier to build.
- Change the server rule and its tests together (`apps/api/test/identity/`).
