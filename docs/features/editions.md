# Editions

One installation hosts one edition per year. Data of different years never mixes,
people keep their account, and each participant applies again every year. This
document covers the model, who can read and write each edition, and what closing or
changing edition does. Code cites its section numbers.

## 1. Decisions

| Topic | Rule |
|---|---|
| Users, profile, preferences | Global, kept across editions |
| Companies | One row per company and edition, created from scratch each year, with no link between years |
| Roles | `roles` and `role_capabilities` are one global catalog; the assignment (`user_roles`) is per edition. Only protected roles (`system:superadmin`, granted by the command line) are global |
| Mentor profiles | Per edition; hidden while the person lacks the capability, never deleted for that |
| Catalogs (universities, degrees, form libraries, help topics) | Global |
| No role in the current edition | The person has not applied yet: they see that edition's application flow with their profile prefilled |
| Projects of past editions | Public and linkable forever |
| Closed edition | Read-only. Whoever had a role there browses it with the same screens and read permissions. Writing needs a reopen or a superadmin |

## 2. Data model

- `editions` has one row per edition with its status (`draft`, `active` or `closed`),
  name, dates and settings. `event_key` matches `^[a-z0-9][a-z0-9-]{0,39}$`, so it
  reads well in URLs and exports.
- `editions.is_current` marks the current edition. An index allows only one.
- Every root table that belongs to an edition has `event_key` (foreign key to
  `editions`, `ON UPDATE CASCADE`, default `current_edition()`) and the
  closed-edition guard trigger. Children take the edition from their parent; the ones
  with their own column copy it by trigger. A new table follows the same pattern.
- `current_edition()` returns the edition the request asked for in `X-Edition` (the API
  sets it on the connection as `hackos.edition`), or the current one.
- `user_roles` is unique on `(user_id, role_id, event_key)` with `NULLS NOT DISTINCT`.
  The trigger `user_roles_edition_scope` clears the edition of protected roles and
  rejects `NULL` for the rest.
- The view `edition_participation` lists the editions a person took part in: a role, an
  application or a company membership.

| Unique per edition | Unique everywhere |
|---|---|
| Company name, diary pair, ticket per person, certificate approval, helper profile, scanner revocation, live wallet pass, live certificate | `users.badge_id`, `sponsor_stand_tags.code`, `tickets.token`, certificate `code` |

- Global tables: accounts and sessions, public profiles, notification preferences, push
  tokens, catalogs, `notification_outbox`, `audit_log` and `idempotency_keys`.
- `queue_settings`, `wallet_settings`, `certificate_settings`,
  `live_activity_settings`, `notification_automation_settings` and `sponsor_faq` keep
  one row per edition. Filter them by `event_key = current_edition()`, or by the pass's
  own `event_key`. Their `id` column (`1` on the current edition's row, empty on the
  others) only exists so that the previous release keeps working during a deploy.
- The reserved key `default` can be renamed once, by the first `eventKey` change in
  `PUT /api/event`. The rename reaches every table, and `default` cannot be used
  again. Any later key change creates or activates another edition.

## 3. Authorization and closed editions

- Capabilities come from the person's roles in the viewed edition plus the global ones.
- Every mutation passes one shared `preHandler`, and the database trigger backs it
  (SQLSTATE `HKE01` becomes `EditionClosedError`, 409 `edition_closed`). Each route
  declares its write scope in the access policy:

| Scope | For |
|---|---|
| `scoped` (default) | Data of the viewed edition |
| `current` | Settings of the current edition; also rejected while viewing another one |
| `global` | Account, catalogs, edition lifecycle |
| `self-service` | A participant's own record after the event |

- In a closed edition only the capabilities marked `read` in `CAPABILITY_ACCESS`
  survive; `*` expands to all of them.
- Workers and scheduled notifications skip closed editions. Scanners and QR codes of
  one write nothing.
- Closing freezes what organizers administer. A participant can still issue their own
  attendance certificate (`self-service`) under the usual eligibility; staff cannot
  issue, revoke or configure certificates.

### Effects of closing

It runs in one audited, idempotent transaction. A draft edition cannot be closed.

- Draft projects become `not_submitted`.
- Pending queue entries become `cancelled`, each with a `queue_history` row
  `edition_close`. Exports show them as `not_evaluated`, so nobody is penalized.
  Judging sessions end and rooms pause.
- `open` and `claimed` help requests become `cancelled`. Current help windows and
  helper availability end now, and future ones are removed.
- Pending announcement notifications and the pre-event reminder are dropped.
- Campaigns, their pieces and their deliveries keep their status. Their pending renders are canceled by the
  worker (#1420).
- **Nobody is notified**, by push, email or in the app: the event is over.

Reopening only gives back the ability to edit. It revives no notification, request,
queue entry or submission.

## 4. Viewed edition and lifecycle

- Clients send `X-Edition: <event_key>` on each request; without it the API uses the
  current edition. Web and mobile go back to the current edition on sign-in and
  sign-out, mobile also on launch and web at the end of the browser session.
- Anyone, signed in or not, can `GET` a published (not draft) edition. Without a role
  there are no permissions in it. Writing there needs participation or a superadmin.
  Only a superadmin sees drafts.
- A resource read by id (`/gallery/:id`, a company, a project, a challenge) takes the
  edition from its own row, so a shared link works whatever edition the reader has
  selected. Cached lists vary by edition.
- `GET /api/me/editions` returns the current edition, the published ones the person took
  part in and, for a superadmin, all. The selector shows when there is more than one.
- `event:manage` creates (`draft`), activates, closes, reopens and deletes editions.
  Only an unused edition that is not the current one can be deleted. A closed edition
  must be reopened before it can be activated.

| A new edition | Settings |
|---|---|
| Copies from the current one | Time zone, TV language, pass labels and visible fields, presence window, what sponsors and staff must fill in, shirt sizes, meal answers deadline, who may ask for help, project rules (team size, GitHub, who sees drafts and the gallery), the queue timings (door buffer, call notice, "called too long"), certificate, Live Activity and notification automation settings |
| Starts empty | Dates (judging and `wish_opens_at` included), venue, Wi-Fi, tagline, texts on the pass, onboarding, Wallet overrides and artwork, `sponsor_faq` |
| Never gets | Companies, stands, challenges or personal data |

Activating an edition moves `is_current`, so its own settings come with it and the
previous edition finds its own when it comes back. Leaving an edition also:

- erases its Wi-Fi password, because it is a credential; it has to be typed again;
- cancels its pending pre-event email.

## 5. Public data of past editions

Projects of closed editions stay public and linkable forever, whatever the gallery
rules were; drafts never show. An anonymized author stops being credited.
`anonymous_participants` is global.

## 6. Reassigning tags, wristbands and badges

The physical code (NFC serial number, `STAND-…`, `users.badge_id`) is reusable. What
belongs to an edition is its assignment. History (diary, check-ins, logs) points at the
person or company, so reassigning a code erases nothing. A code has one holder at a
time.

- **Company tags:** a tag held by a company of a closed edition can move to a company of
  the viewed edition, and the move is audited. Otherwise it is rejected.
- **Badges:** giving someone a badge whose holder got it in another edition releases it
  from that holder, audited and recorded in `badge_id_history` with its edition. A
  holder in the same edition is rejected.
- **Revocations** count only in their edition, so a badge revoked one year works the
  next.

## 7. Anonymization across editions

Account removal reaches every edition, closed ones included. The table by table policy is
in [account deletion](./account-deletion-data.md). Rules that depend on editions:

- A shared project stays public for its other members, without the person's name or
  profile link. A project of one is deleted. Project names are never rewritten, even if
  one identifies the person.
- `anonymous_participant_editions` keeps the editions and guaranteed presence of each
  anonymous participant, linked to nobody.
- Certificates of past editions can be verified after closing. An anonymized person's
  certificates and approvals are deleted in every edition and verify as nonexistent.
