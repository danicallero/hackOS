# Account removal: assumptions (H54)

The decisions that [account deletion](./account-deletion.md) takes for granted, each with
its owner. They are not legal conclusions. Changing one needs its owner's agreement. Other
documents cite the ids, so keep them.

## Outcomes and the event boundary

| ID | Assumption | Owner |
| --- | --- | --- |
| A01 | `check_in_logs` is the canonical physical accreditation boundary. Badge, door or activity references without accreditation are integrity signals to reconcile safely; on their own they do not create a permanent anonymous-audit case. | Product + event-operations owner |
| A02 | A participant may request anonymization whether or not they are at the venue. If they are recorded inside, the request waits for the exit, because the identity is needed to end the participation safely and record it. A valid exit completes the irreversible anonymization. | Product + event-operations owner |
| A03 | The current edition's `starts_at` and `ends_at` define the live-event warning. Missing dates mean no warning, not permission to bypass the boundary. | Product owner |
| A25 | A pending exit may complete after a valid staff exit, the exact system-generated `out` at `editions.ends_at`, or the end of the latest H24 certainty window, which invalidates the last provisional presence. Missing event dates remove only the warning. | Event-operations owner |
| A27 | A pending exit ends new participation. Profile, authentication and dietary data stay only for the reversible window. Wallet rows are voided and the providers told at preparation; canceling does not restore the old pass, and a later issuance creates a new one. Dietary data is cleared at finalization and never copied to anonymous audit data. | Event-operations + privacy owner |
| A32 | The API distinguishes an accepted, cancellable `pending_exit` from `processing`. `pending_exit` lasts until a valid staff exit, the exact event-end system `out` or the fixed recovery deadline; only then may finalization report completion. | Privacy + operations owners |
| A35 | The participant cannot record their own exit. The recovery screen tells them to ask staff to scan their badge. The backend accepts only the staff `out`, the exact event-end `out` or an expired H24 certainty window. | Event-operations + security owners |
| A36 | The recovery deadline is set once, from the session that made the request, or from a bounded fallback when an admin or no session did. Signing in again does not extend it. When it expires the worker may finalize even if a door session is open, because the latest presence window no longer proves presence. | Security + event-operations owners |
| A37 | During a pending exit, ordinary participant, meal, judging, badge and notification writes are blocked. Only recovery, status, cancel and the operational exit may use the temporary identity. After finalization, offline synchronization must be rejected or tombstoned. | Operations + mobile/security owners |

## Proof of identity and requests

| ID | Assumption | Owner |
| --- | --- | --- |
| A13 | Self-service removal requires the current authenticated session. A verified primary email also requires a short-lived one-time PIN sent through the in-app flow. A real account that cannot receive it must enter its current password, which is checked only in the request and never stored or queued. Synthetic fixtures may use the fixture PIN. Any further re-authentication would be optional hardening and does not exist. | Security/product owner |
| A14 | Supported clients send a non-empty `Idempotency-Key`, and the destructive self-service routes reject requests without one. No legacy client justifies a weaker path. | API/client owners |
| A29 | The idempotency rows of an admin removal are deleted with the person. An admin retry after finalization gets the normal not-found answer, which avoids keeping a record that names them. | Security + operations owner |
| A33 | The PIN has six digits and is one-time, short-lived, limited in attempts and stored only as an HMAC digest and nonce. If the primary email is not verified, the current password replaces it. Synthetic fixtures use only their PIN path. | Security/product owner |

## What is retained

| ID | Assumption | Owner |
| --- | --- | --- |
| A04 | Verified venue time is system-generated retained audit data. Application values vary by application and form version: only fields configured as `ANONYMOUS_AUDIT` survive, and missing answers stay missing. The current configuration starts with age, gender, university, degree, graduation year and origin city. | Grant/audit owner |
| A05 | The H24 certainty-window algorithm is the approved definition of verified presence, including activity signals and rounding down to the minute. | Event/audit owner |
| A06 | The permanent presence evidence is the total of guaranteed minutes. Raw timestamps, kinds, methods, notes and who scanned are not kept after anonymization. | Audit/data-minimization owner |
| A07 | Rare combinations of demographics can identify someone. Reports are expected to suppress or aggregate small groups; that layer is outside this implementation and must not publish raw unusual combinations. | Privacy/product owner |
| A15 | Retention depends on the form schema and its version. Authorized form administrators set `retention_mode = ANONYMOUS_AUDIT` and an optional open semantic dimension in the Form Builder's Advanced settings. Unmarked fields default to `NONE`. Labels and translations do not control retention. | Applications/data owner |
| A16 | Meal, activity, judging and project records are operational or shared content, not permanent personal audit requirements, unless [the table](./account-deletion-data.md#what-stays) lists them as kept. | Domain owners |
| A17 | "Irreversible" means that the hackOS database has no identity mapping after the transaction. It does not claim deletion in external systems or prevent statistical inference. | Privacy/security owner |
| A19 | Certificates (#1083) are deleted, so no named proof can be issued or verified after anonymization. No named proof may use a hidden map from the anonymous subject to the person. | Product/academic-services owner |
| A21 | The anonymizer uses the retention settings of the submitted form version, not of the later form. New dimensions and custom fields need no code changes. Changing `NONE` to `ANONYMOUS_AUDIT` is not retroactive; doing it retroactively needs its own explicit product and privacy decision. | Applications + grant/audit owners |
| A23 | Changing `ANONYMOUS_AUDIT` to `NONE` affects only later submissions and form versions. Existing anonymous rows stay until a separately approved minimization migration says whether and how to remove them. | Product/privacy + grant/audit owners |
| A24 | Form administrators may mark any field, sensitive ones included; the builder's warning is the current safeguard. A later policy may prohibit categories or limit publishing small groups without changing the anonymous subject. | Product/privacy + applications owners |
| A26 | The baseline creates each application's first form version from its configuration at that time. Edits from before versioning cannot be rebuilt; the initial retention choices are explicit input and must be reviewed with the data owner. | Applications + data owner |
| A31 | Only responses that are not drafts and point to a form version of the same application can be retained. A response without a version is excluded and the normal flow stops, instead of judging it by the later form; recovering it needs an explicit data decision. | Applications/data owner |
| A34 | Verified venue time comes from `time_logs` and `activity_logs`; application retention is chosen separately by each submitted form version. A missing answer stays missing and is never inferred. | Grant/audit + applications owners |

## Credentials and presence data

| ID | Assumption | Owner |
| --- | --- | --- |
| A30 | Badges and tickets retired with an account go to an unlinked denylist of stable HMAC digests, never raw values. It is security metadata, not anonymous audit data. An ordinary badge change may give the old badge to someone else, because each assignment has a server timestamp and earlier offline events are rejected. Permanently retired credentials stay unusable, so that a late offline scan cannot resolve to another participant. | Security + privacy + operations owners |
| A45 | The denylist has no expiry. Reuse of a badge after an ordinary change is governed by the assignment timestamp instead. | Security + event-operations owners |
| A47 | Only `time_logs.kind IN ('in', 'out')` is valid. The database check rejects other values instead of reinterpreting them. | Event-operations + release/DB owners |
| A48 | `users.badge_assigned_at` is the authoritative boundary against replaying offline badge events. Presence, activity and meal paths reject earlier timestamps, both when they receive them and under the owner's row lock. Clients never see it. | Logistics + security owners |

## External copies and devices

| ID | Assumption | Owner |
| --- | --- | --- |
| A08 | Shared public GitHub content and other sites linked from a form or project are outside the anonymous dataset. The app removes the direct link to the participant where it controls one and does not rewrite third-party content. Those sites have their own policies and are not affiliated with GPUL. | Product/privacy owner |
| A09 | Production S3 versions, reverse-proxy logs, analytics, error telemetry, PostgreSQL backups and WAL, and provider logs have their own retention and purge controls. | Operations/security owner |
| A10 | `hackos*` and `queue-ops-*` are all the browser storage the app owns. A feature that uses other keys must register them in `clearWebAccountData()`. | Web owner |
| A11 | Offline scanner data must survive an ordinary change of staff account: sign-out erases the shared roster, each owner's encrypted pending queue can be recovered only by them, and closing the account erases that queue. The old database without owners cannot be migrated safely and is discarded instead of being given to the first account. | Mobile/logistics owner |
| A12 | Invalidating and expiring passes at the provider is best effort. The copy installed on a device cannot be deleted from here. | Mobile/release + operations owner |
| A22 | The old scanner implementation was the only user of `hackos-scanner.db`, and no production device or database held data from it. Any scan left there is discarded on purpose, never migrated or replayed; staff can record it again. | Mobile/logistics + release owners |
| A28 | The restart marker on the device is best effort. It holds only the action and the status (`pending_exit`, `processing` or `device_cleanup_pending`). It does not look up accounts or guarantee that an offline device was erased. | Mobile/web + release owners |

## Database and releases

| ID | Assumption | Owner |
| --- | --- | --- |
| A18 | The H54 schema is in the consolidated baseline. The migration runner rejects changed checksums and ledgers of a retired lineage: keep the applied checksums and correct with a new migration. | Release/DB owner |
| A44 | The baseline plus later numbered migrations upgrade a database with data in place. Applied checksums never change; corrections use a new migration. | Release/DB owner |
| A49 | The baseline defines the H54 state of a new install. The code does not support malformed presence kinds, expired scanner tombstones or judging old responses by the current form. The runner rejects ledgers of a retired lineage instead of applying a compatibility chain. | Release/DB + domain owners |

## Reviewers, fixtures and legal text

| ID | Assumption | Owner |
| --- | --- | --- |
| A20 | App Review can use a seeded accepted participant or staff account and reach the account deletion screen without registering elsewhere. | iOS release owner |
| A38 | GPUL is the responsible organization and data controller of the hackOS instance it operates. "HackUDC" names the event, not the operator. The Privacy Policy and Terms identify GPUL and link to its event policies. | GPUL/privacy owner |
| A39 | Synthetic reviewer accounts, their projects, challenges and queues, and their anonymous rows are isolated fixtures in the same API and database. Stored markers and pointers keep them out of ordinary staff reads, scanner rosters, statistics, exports, grant data and the permanent anonymous dataset. A separate fixture database is not part of this. | Release + operations owners |
| A40 | There are six scenarios: deletion before accreditation, anonymization outside the venue, anonymization with a pending exit, an exit operator, a non-destructive explorer and a queue and judging operator. The outside one owns a judging queue and the explorer several projects with rooms and a shared queue. A new scenario must create and clean its own marked data. | Release + product owners |
| A41 | A synthetic operator has the ordinary capability checks plus a boundary to synthetic accounts. Real administrators and staff cannot find or change those accounts by altering an id. | Security + operations owners |
| A42 | The static deletion PIN works only for marked synthetic accounts. Verified real accounts need the emailed one-time PIN; there is no universal bypass. | Security/product owner |
| A43 | The fixture status shows only the generation, the synthetic email, availability and the time and address of the last successful sign-in, from the API's trusted request context. It does not prove that a scenario was completed and keeps no secrets, failed attempts, user agents, history or answers. | Security + release owners |
| A46 | Legal text may describe synthetic accounts as authorized testing fixtures, but must not name a specific review channel. The detailed procedure belongs in the private or operational runbook. | GPUL/privacy + release owners |
