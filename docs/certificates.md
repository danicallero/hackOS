# Certificates and attendance awards

Certificates (#1083) are issued by the organization, not by a person. There is
no handwritten or personal digital signature and no electronic seal (the
association does not issue one). Trust comes from the issuer named on the PDF
plus an unguessable code that a public page resolves. Anything that needs a
real signature is requested and signed by email, outside hackOS; staff can
download the PDF of any certificate (`GET /api/certificates/:id/pdf`, the same stored copy).

Code: `apps/api/src/modules/certificates/` (`service.ts` policy and issue,
`pdf.ts` rendering, `routes.ts`). Migrations:
`0503_attendance_certificates.sql` (consolidated before the first staging/production deployment).

## Policy

Configure **Certificate settings → Policy**, behind the gear on People ›
Accreditation › Certificates (`/certificates/settings?tab=policy`):
set the automatic minimum and a lower review minimum and set the issuer. One Save applies the whole policy. No minimum or awarded-hour value is prefilled
unless it has been saved in settings. Changing `awardHours` revokes automatic
documents issued under the previous policy; individual reviewed awards remain
unchanged.

One row in `certificate_settings`, edited with `PUT /api/certificates/settings`
(`presence:manage`, audited). Concurrent policy edits lock the singleton row
before merging changes, so unrelated patches preserve each other:

| Setting | Meaning |
|---|---|
| `minHours` | Secured venue hours (H24 `guaranteedPresenceMs`; open provisional time does not count) needed for automatic issue. `null` turns automatic issue off. |
| `minReviewHours` | Lower secured-hours threshold that opens case-by-case review. `null` disables the review queue; cannot exceed `minHours` when both are set. |
| `awardHours` | Optional hours stated on automatic certificates and university exports, also suggested in the reviewer. No preset: `null` uses confirmed attendance and leaves review awards blank. A reviewer can enter a different value per person. |
| `issuerName` | The organization printed on the document. |
| `issuerTaxId` | Its NIF, printed after the name (default `G15659220`); `null` omits it. Frozen in each snapshot at issue. |

A person who does not meet the policy gets nothing, with a reason
(`certificate_hours_not_met`, `certificate_event_not_ended`, `certificate_demo_required`, `certificate_demo_jury_required`,
`certificate_not_available`). Reaching the lower threshold without qualifying
automatically returns `certificate_review_required`; no certificate is issued
until staff approve. Lowering the review threshold alone never awards hours.

## Per-type requirements

The hours policy above is shared. Each certificate type then adds its own requirements in
**Event settings → Certificates → Certificate types**:

| Field | Meaning |
|---|---|
| `requiresEventEnd` | Self-service and bulk issue wait until `event_config.event_ends_at` has passed (`certificate_event_not_ended`). On by default for **Attendance**, which states the event was completed; **Attendance hours** and **Activities** are available at any time. |
| `demoRequirement` | `none`; `any` (the team started or finished a presentation in the queue: `queue_entries.presentation_started_at` / `completed_at`, `certificate_demo_required`); `mandatory` (presented to a challenge marked mandatory); or `challenge` with `demoChallengeId` (presented to that challenge's jury). The last two answer `certificate_demo_jury_required`. A challenge cannot be deleted while a certificate requires it: 409 `challenge_required_by_certificate`, naming the certificates. A certificate whose challenge was deleted before that rule has no challenge, so nobody meets it until staff choose another. A manual award stands in for the presentation, not for the event-end wait. |
| `exemptRoleIds` | Holders of these roles (for example organizers) skip the hours policy, the event-end wait and the presentation. An exempt person's stated hours are their award, else the policy's `awardHours`, else measured hours; **Attendance hours** with none of them answers `certificate_hours_not_met`. |

Staff can skip the event-end and presentation requirements for one person by issuing from the
issue panel with an override reason (audited as usual). `availableCertificateTypes` returns each type's
`availability` (the reason, or `null`) so the profile shows why a type is not downloadable yet.
Accepted spot cannot take any of these (database check). Moving the presentation switch from the
global policy to the type is a delta from the first version: the migration turns it into
`demoRequirement = 'any'` on attendance-policy types.

## Case-by-case review

**Attendance → Certificates** (`/logistics/presence?tab=certificates`,
`presence:manage`) lists pending reviews, eligible/approved people, actual
attendees and the complete event-access roster. Filter by university, open a
person, and inspect the existing presence timeline: all door signals and all
scanned activities, including meals, late-night activities and invalid or
provisional windows. A missed meal is evidence to assess, not an automatic
rejection. The award controls and the
evidence timeline are both in the person's **Certificates** view
(`/users/:id?tab=certificates`), which only `presence:manage` sees.

`POST /api/users/:id/certificate-approval` requires explicit positive
`certifiedHours` and a review `reason`. It records the award, reviewer and time
in `certificate_approvals`, without changing any raw time/activity log. An award
can intentionally differ from measured time (for example 12 measured hours,
30 certified hours). The person can then self-serve every variant/language,
even while automatic issue is disabled. Staff can also award and issue in one
transaction with `POST /api/certificates` and both `certifiedHours` and
`overrideReason`; a reason alone is insufficient.

Approval, issuance and account removal serialize on the person. A changed
award revokes live attendance-policy documents carrying a different award (including earlier
automatic documents); the person obtains a new code on their next request.
Reapproving unchanged hours preserves documents already carrying that manual
award. Each approval and resulting revocation is audited.

The presence section (`/certificates/settings?tab=presence`) and Badges both expose the
**Presence and attendance register** (`logistics:stats`) and **Activity
attendance** (`exports:run`) panels. In Badges both open from the review
roster's **Export CSV** menu; on the other tabs the register is the page's
**Export** action, so each tab has one export button. The individual review also
provides a detailed attendance-evidence CSV for that person (`logistics:stats`).
These raw exports keep their original semantics; they do not substitute the
manual award for measured or provisional presence. Presence settings links
directly to the review queue.

## University exports

The review roster's **Export CSV** menu offers **Attendance CSV** and **UDC CSV**; exports require
`logistics:stats`, are audited and never cached. Both apply the selected
university server side (`universityId`) across all review states, independently
of the roster's status filter. They include people with secured attendance or
an explicit manual award; accounts with neither are omitted.
A person's university is the library answer from their newest application
response with a `university` field, falling back to the profile value (#1083).

`GET /api/certificates/participants/export.csv?format=general` includes identity,
university, `measured_hours`, `certified_hours` and status. Pending reviews have
no certified hours. The original presence reduced/full exports remain raw
attendance reports, so evidence never gets overwritten by an award.

`format=udc` includes only automatically eligible or manually approved people.
It follows the supplied `Modelo_Rexistro_Actividades.xlsx`: Nome Asociación,
Nome e apelidos, DNI, Nome da actividade, Data da actividade, Lugar de realización,
Nº de horas realizadas, Observacións. One row covers the complete event and its
dates, as in the template's Marzo example; hours are numeric and use the manual
award when present. Thus an approved 30-hour award is 30 on both the certificate
and university CSV, while the general CSV still exposes the measured time.

## Predefined certificates

Attendance, Hours and Accepted spot are predefined in the catalog; the original Activities variant is also retained. Organizers can edit their wording. The participant picks a type and language; each is a separate document.

Accepted spot is available to **everyone with event access**, including staff, sponsors, mentors and custom event-access roles. It requires no attendance hours, project presentation or accepted application record. Its audience cannot be restricted to selected roles, turned into an attendance policy or opened to unlinked guests; enabled recipients obtain it directly from their profile. It certifies the accepted place, not attendance or hours.
It follows event access over time too: when the person has none left (last event-access role removed, a role stops granting access or is deleted, or the account is suspended or anonymized), deferred database triggers on `user_roles`, `roles` and `users` revoke it at commit (`event_access_lost`, audited with source `system`, stored copy dropped). A role swap inside one transaction keeps it. If access returns, a new certificate can be requested; the revoked one stays revoked.

For HackUDC 2027, the Accepted spot type issues the trilingual invitation and
admission letter. New letters use the edition-specific wording in
`admission-letter.ts`, the same GPUL logo and verification footer, and a localized
issue date. The identification value, when included, is printed under the generic
identification-number label. Previously issued documents retain their original wording.

The original attendance PDF variants are:

- `participation` (Attendance): took part and completed the program from the event start to
  its end date. Never states hours, even when hours were awarded.
- `hours` (Attendance hours): the same plus the certified hours at issue time
  ("This certifies N hours of participation").
- `activities`: lists every non-meal activity with a scan record
  (`activity_logs`). The list is frozen when issued; with nothing to list the
  request answers 409 `certificate_no_activities` (bulk issue skips that person)
  instead of producing an empty document.

Only `hours` and custom-wording types with an award state hours, on the PDF and in
public verification alike (`statesHours` in `pdf.ts`).

Languages: es, gl and en. Requesting another language creates a separate
certificate and verification code; same-language retries return the existing one.
The three original types retain the default wording from `pdf.ts` until custom wording is saved. The
GPUL logo is `apps/api/assets/certificate/logo.png` (rasterized from the
organisation's `default.svg`); it is drawn top right (the Docker image already copies `assets/`). The PDF
embeds subsets of Arimo (`apps/api/assets/fonts`, read from `process.cwd()` like the logo), so accented and
non-Latin names print as written. Emoji are dropped; a letter or digit the font lacks (for example CJK) makes
issuing fail with 409 rather than altering the name. `embedDocumentFont` pads every subset glyph to an even
length, because `@pdf-lib/fontkit` writes the short `loca` format without padding and viewers then drop the
letters that follow an odd-length glyph while the text stays selectable. The logo is a 384 px palette PNG and the footer QR a 1-bit
PNG; with the embedded fonts a stored copy is about 28 KB.

`GET /api/certificates/participants` and `GET /api/certificates/issued` return
everything without `limit`; with `limit` (1-200) and `offset` they return one
page of the same ordering plus `total` (the university filter applies before
counting). The CSV exports are never paged.

## Configurable types and guest register

**Event settings → Certificates** also owns the certificate catalog and
persistent issued-document register, all guarded by `presence:manage`.
Create or edit a type's name, PDF title and wording in es/gl/en. Text supports
`{recipient}`, `{event}`, `{issuer}`, `{activity}`, `{hours}`,
`{dates}` and `{venue}`. The PDF prints the recipient in bold where
`{recipient}` appears, followed by their identity document in parentheses
(`DNI/NIE/passport`, or `passport` when staff chose it); wording without
`{recipient}` starts with that name. Issued text is frozen; later edits only affect new
documents. Disabling a type stops issuance without revoking existing documents.
Each definition is revision checked, locked and audited.

Select actual stored recipient roles (staff, participants, sponsors, mentors
or any event-defined role), or all accounts. These are recipient criteria;
management authorization still uses capabilities. A type may allow guests
without accounts, require a talk/activity name, and choose name-only, optional
identification or mandatory identification. Self-service types require event access and cannot require an activity.
Attendance-policy types additionally enforce the shared attendance requirements.
Other manually issued types have no attendance threshold; their optional hours
are entered explicitly. The predefined Accepted spot type always follows event
access, independently of the shared attendance policy.

Staff issue from settings, the attendance reviewer or an account's certificate
panel. `POST /api/certificates/issue` accepts exactly one account ID or guest
name, an optional DNI/NIE/passport, activity and hours. An attendance-policy
guest requires explicit hours and a review reason because there is no linked
attendance evidence. Guest request replays are idempotent; separate intentional
requests may issue distinct documents to people with identical names.
Accounts can hold separate certificates for different talks.

The settings register (`GET /api/certificates/issued`) defaults to guests.
Search by recipient name, certificate type, talk/activity or verification code,
filter valid/revoked documents, download the stored copy, and revoke
with a reason. Guest documents remain here after the issue panel closes;
they need no account to be found or downloaded again. Revoked records stay
searchable while all PDF access returns 409. Attendance-award changes affect
attendance-policy documents only, preserving unrelated speaker/staff documents.

## Updating after more attendance

An issued certificate states what was true when it was issued (hours, activity list) and its
stored copy never changes. When a person attends more, `listForUser` flags the current
Attendance hours / Activities document as `outdated` and the row offers **Update**
(`refresh: true` on `POST /api/me/certificates/issue` or `/api/certificates/issue`). If the stated
hours or activities still match, the current document is returned; otherwise a new document with a
new code replaces it and the old one is marked `superseded_at`. The old code is **not** revoked: it
keeps verifying and downloading as issued, and `/verify/{code}` adds "A newer version exists". Only
the newest is offered as current (`attendance_certificates_one_live` ignores superseded rows).
Revocation by an award change still applies to superseded documents too. Audited as
`certificate.supersede`.

## Document and verification

Each certificate has **one** PDF copy. The first download renders it from
`attendance_certificates.snapshot` (name, event, dates, venue, issuer, hours,
activities as issued), stamps the footer and stores the bytes with their SHA-256
(`pdf`, `pdf_sha256`, `pdf_generated_at`, migration `0504`). Every later download,
by the owner, staff or the public viewer, returns the same file (print date
included); concurrent first downloads converge under a row lock. A copy whose hash
no longer matches is never served (500 `certificate_copy_corrupt`). Revoking a
certificate, or removing the account, drops the stored copy (trigger), so an
identification printed on it does not outlive validity; to regenerate, revoke and
issue again. The DNI/NIE is therefore fixed at the first download rather than read
live afterwards: by default it comes from `users.dni` at that moment. Explicitly supplied DNI/NIE/passport values are stored in separate recipient columns, outside the public snapshot. The type can omit identification, allow it optionally, or require it. Optional identification can be excluded at issuance. The JSON verification and register never return identification numbers;
the official PDF does, on purpose: the owner shares the document (or its CSV) with
administrations, and `/verify/{code}` is the viewer they use to check it is the
real one.

The stored copy carries, on every page, the footer from `lib/pdf-copy-footer.ts` (QR, "Copy of the document - issuer", print date,
page n of N, `CSV: <code>` and how to validate), the way the Spanish
administration marks electronic copies. The QR and code point to
`{WEB_URL}/verify/{code}` (`https://os.hackudc.com` in deploy, derived from
`WEB_DOMAIN`); `GET /api/public/certificates/:code` (and `/pdf`, 60 requests a minute per address,
then 429) returns valid or revoked,
the name, event, dates and, for the hours variant or any manually awarded document, the certified hours. The body of
the PDF reserves `COPY_FOOTER_RESERVE` points at the bottom for it. Any new
participant-facing PDF should be stamped with `stampCopyFooter` the same way.
There is no "without footer" download any more.

## Web

`/verify/{code}` shows the official PDF and, under it, the SHA-256 of the stored copy with a
"Check a PDF" control that hashes a file in the browser (only the hash is sent to
`GET /api/public/certificates/by-hash/:sha256`, which matches live stored copies) and says whether it is
that certificate, another one or unknown; the bar is collapsed by default and has a Download button
(`/pdf?download=1`, an attachment, because iOS Safari cannot save an embedded PDF). `/verify` offers the same check
without a code, and verifying a valid certificate generates its stored copy; the same `sha256` and `generatedAt` are in the public JSON, null once revoked
(hackOS branding in the header) and is never indexed: `noindex` metadata and `X-Robots-Tag` on the page
(`next.config.ts`), `X-Robots-Tag` on every API response, no Referer.

Participants with event access get a Certificates section in My profile (Wallet
tab): choose a language and press **Download** on a type's row, which issues the
document the first time and always returns the same stored copy. Staff with
`presence:manage` get the same rows for a person, plus a row menu (verify, revoke),
their other documents (other languages, talks, revoked) and the certified-hours
review. The attendance review roster opens on pending reviews, or on attendees
when none are waiting; each row opens the person's record on its Certificates view,
where the evidence timeline sits above this panel (`presence:manage` alone reads
the timeline through `GET /api/users/:id/certificate-evidence`). The roster keeps
its search, filters, sort and page for the session, so returning continues the
review where it was left.
Issuing a certificate and editing a certificate type open as side panels.
Event settings → Certificates is split into Issued certificates (default), Certificate
types and Policy.
Mobile screens are not built yet.

## Editions

Certificates and approvals belong to the edition they were issued in
(`event_key`; approvals are keyed `(user_id, event_key)`). Issuance,
eligibility, hours, bulk issue, review roster, exports and the staff issued list
act on the viewed edition (`current_edition()`), and issuing in a closed edition
is rejected by the edition write guard. Verification by code or hash and the PDF
work for any edition, closed ones included, and return `edition: { eventKey, name }`;
closing never invalidates a certificate. Staff revoke and the staff PDF
(`POST /api/certificates/:id/revoke`, `GET /api/certificates/:id/pdf`) reach a
certificate through the viewed edition only and answer 404 for another one; the
owner download and public verification stay cross-edition. `GET /api/me/certificates` and
`GET /api/users/:id/certificates` list certificates of all editions, each with
its `edition` (eligibility and `types` describe the viewed edition). Policy and
type settings are global to the current edition (`edition: "current"`).

## Lifecycle

- One live certificate per account, configured type, activity and language: asking again returns it
  (concurrent requests converge on the unique index).
- Staff issue one (`POST /api/certificates`), issue to everyone eligible
  (`POST /api/certificates/bulk`, idempotent) or revoke with a reason
  (`POST /api/certificates/:id/revoke`). A revoked certificate verifies as
  revoked with no personal data and its PDF answers 409.
- Bulk issue reads hours, attended activities, presentations, roles and contact data for the whole
  batch in set-based queries, then issues each person in their own transaction. Each transaction
  still locks the settings, type and person and re-reads the person's award, so a concurrent review
  or type edit is honored (an edited type drops the preload for that person).
- Account removal or anonymization (H54) deletes the person's certificates and manual awards of every edition; their codes and hashes then answer 404 like unknown ones (`account-removal/scrub.ts`).
- Issue, revoke and settings changes are audited (H53):
  `certificate.issue`, `certificate.approve`, `certificate.revoke`, `certificate.supersede`,
  `certificate_settings.update`, `certificate_type.create`, `certificate_type.update` and university `export` actions.

## Closed editions

Closing an edition freezes what organizers administer: staff issue, bulk
issue, revocation and settings answer `edition_closed` until it is reopened.
A participant can still obtain their own certificate of that edition
(`POST /api/me/certificates`, `POST /api/me/certificates/issue`) with the same
eligibility rules, and every certificate stays verifiable
([multi-edition plan](./multi-edition-plan.md)).

