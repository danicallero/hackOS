# Database schema

[`apps/api/db/schema.dbml`](../apps/api/db/schema.dbml) is the generated,
human-facing ERD for the current public PostgreSQL schema. Paste it into
[dbdiagram.io](https://dbdiagram.io/) to inspect tables and relationships.

[`apps/api/db/migrations/0001_hackos_baseline.sql`](../apps/api/db/migrations/0001_hackos_baseline.sql)
is the executable, consolidated starting database. It is organized into
product-domain sections and includes the final DDL, database functions,
triggers, indexes, constraints, extensions, and required default configuration
and role seeds. It does not contain staging or application data.

## Relational model

| Area | Core relationships and boundaries |
| --- | --- |
| Editions | `editions` (`event_key` PK, name, dates, `draft`/`active`/`closed`, settings snapshot) is the catalog; `event_config.event_key` is the current edition. Every edition-owned root table carries `event_key` (FK, default `current_edition()`), children inherit it through their FK, and a trigger keeps closed editions read-only. `edition_participation` derives the editions a person took part in ([`multi-edition-plan.md`](./multi-edition-plan.md)). |
| Identity and authorization | `users` have many `user_roles`, one per role and edition (`event_key`; `NULL` only for protected global roles such as `system:superadmin`); `roles` have tri-state `role_capabilities`, grants and seed defaults, and are global. Sessions/accounts/verifications belong to a user. |
| Applications | An `application` owns immutable `application_form_versions`; each `application_response` belongs to a user and version. Reviews and role grants derive from responses. `application_responses.return_on_send` marks an unsent rejection as reject-and-return; `application_response_rejections` keeps the rejections a response went through before it came back as a draft, so the re-review shows them (H13, H14). `application_duplicate_cases` records reviewer dismissals and merge or removal proposals for pairs of responses that look like one person ([`duplicate-applications.md`](./duplicate-applications.md)). |
| Sponsors and challenges | An `enterprise` has sponsors, challenges, judge rosters and queue groups. A queue group cannot cross enterprise boundaries. |
| Projects and judging | `repos` hold native projects (draft answers, submission status); `submissions` is the team roster, `project_challenges` the intended challenges, `project_form_versions`/`project_submission_versions` the form and submitted snapshots and `project_files` private uploads. Queue entries are unique per repo/challenge and connect to rooms, history, judging sessions and reviews. Rooms use their numeric primary key as the stable internal identifier; their editable human-facing fields are name and location, both per language. |
| Event operations | Tickets, badges, wallet passes, check-ins, time logs, meals and activities connect to the participant or the anonymous-retention boundary. Edition-scoped `activity_rsvps` distinguish yes, no, unsure and unanswered. `activity_rsvp_settings` retain each edition's offer and cutoff; `onboarding_step_states` retain each person's resumable decisions. `user_role_event_evidence` is a view over the per-edition `user_roles`, and `event_attendance_kinds` derives participant-first attendance classification for every edition. Tickets are one per person and edition; `users.badge_event_key` records the edition of the current badge assignment and `badge_id_history` the edition of each released badge; scanner revocations apply to the edition they were made in. Mentor publication and expertise use `mentor_profiles` and `mentor_profile_expertise`, independently of networking consent. |
| Content and communication | Schedule, announcements, recipients, notification preferences (with the evidence of consent to promotional email and when its address failed, H51), push tokens and durable outbox rows are isolated from operational writes. |
| Campaigns | `campaigns` are edition-scoped roots with a name, objective, status (`active`/`archived`) and nullable author. `campaign_pieces` hang from them with one template and the number of the latest version; `campaign_piece_versions` hold the content per language and are immutable except for the nullable author; `campaign_assets` hold the type, size, checksum and private storage key of each image and video, with its origin (`uploaded`/`generated`), status and nullable author; `campaign_renders` are the files asked for from a version, one per language, format and output, and the job table their worker leases, with the generated asset; `campaign_deliveries` have a kind (`email`/`social`), a status (`draft`/`approved`/`canceled`), a revision and nullable author and approver, and `campaign_delivery_items` pin their files in order, each with the version it was rendered from and, in a post, its alternative text; `campaign_delivery_posts` hold the channel, placement, language and text of a social delivery; `campaign_delivery_emails` hold the subject, preheader, format and body of an email delivery, one row per language, and `campaign_delivery_audiences` its audience as filters; `campaign_sends` is the only send a delivery can have, with the revision and why it was stopped, and `campaign_send_recipients` one row per person with the state of their message, its id in the mail service and what that service reported, without name or address and with a nullable account; `campaign_scheduled_sends` has one row per time an email was scheduled, with the instant, the zone, the confirmed number of people, how it ended and a nullable scheduler, and at most one per delivery waiting or started; `campaign_publications` are the attempts to publish one, with the approved revision, the time and its zone, a status, the key and the exact content sent to the social provider, its references, a nullable author and the lease of the worker, and at most one per delivery is neither `failed` nor `canceled` (#1420, [`campaigns.md`](./campaigns.md)). |
| Public profile | `user_public_profiles` is 1:1 with `users`: opt-in visibility to people who scan the person, display preferences and short free text (#934, [`directory.md`](./directory.md)). |
| Help desk | `help_topics` is the shared knowledge catalog (unique `name_key`). `helper_profiles` (one per person and edition) records publication; `helper_topics`, `helper_profile_challenges` (challenges the helper is alerted about; none = all) and `helper_availability` hold knowledge, challenge limits and dated intervals. `help_requests` (individual or team via `repo_id`, one active per team/person) carry topics, `other`, optional `challenge_id`, `prefer_sponsor`, routing outcome and the single claim; `helpdesk_open_windows` holds the opening hours for new requests (no rows = always open); `help_request_recipients` records each routed helper once (H61-H67, [`help-desk.md`](./help-desk.md)). |
| Event diary | `diary_entries` belong to one owner and point at exactly one person (`target_user_id`) or enterprise, unique per (owner, target, edition), with the owner's favorite flag and private note. `sponsor_stand_tags` map unique NFC UIDs and `STAND-…` QR tokens to an enterprise, and `enterprises.kind` (`sponsor`/`collaborator`) is a filter label and `enterprises.position` orders enterprises inside one `priority`, and `enterprises.stand_scannable` is the staff decision that attendees can collect it (#935, [`diary.md`](./diary.md)). |
| Privacy, audit and reporting | Account-removal state, anonymous participants (with the editions they took part in, `anonymous_participant_editions`), revoked scanner credentials, `audit_log`, idempotency keys and statistics ACLs provide the durable control plane. |

The generated ERD contains tables, views, enums, primary/unique constraints and
foreign keys. The SQL baseline also contains check constraints, functions,
triggers and indexes that do not fit in DBML.

`challenges.mandatory` enrolls every project regardless of manual challenge
selection. Its database comment and generated ERD describe the native project
model; migration `0708_challenge_mandatory_comment.sql` updates the historical
comment without changing enrollment behavior (#1005).

## New database and future migrations

On an empty database, run:

```sh
pnpm migrate
pnpm schema:check
```

The resulting ledger contains the baseline plus any forward migrations in
`apps/api/db/migrations/` (for example, `0405_remove_room_slug.sql`). The
runner validates every applied filename and SHA-256 checksum before later work
runs. The baseline is immutable once deployed; all later schema changes are
new, forward-only `NNNN_name.sql` files in `apps/api/db/migrations/`.

`pnpm --filter @hackos/api test` rebuilds an empty database from the active
migration directory and compares its generated DBML byte-for-byte with the
checked-in ERD. The root-level `test/migrations.test.ts` suite is assigned to
the fourth integration shard and uses its own temporary database for the
concurrent migration and checksum checks. `pnpm schema:check` performs the same comparison against the
configured database.

## Staging reset and deployment

This repository intentionally has a new migration lineage. Do not deploy it
against a database with the retired `_migrations` ledger. For each staging
database, drop and recreate the database, deploy this revision, then run
`pnpm migrate` followed by `pnpm schema:check`.

The retired pre-production SQL files remain under
[`apps/api/db/migration-history/`](../apps/api/db/migration-history/) for
traceability only; the runner never reads that directory.
