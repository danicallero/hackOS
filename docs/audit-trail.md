# Audit trail (H53)

All domain producers use `lib/audit.ts` (`audit` or `auditMany`) inside their
mutation transaction. This covers identity and permissions, applications,
projects, judging/queues, logistics/Wallet, sponsors/challenges, content,
certificates, exports and settings. Domain histories remain their operational
source of truth; this document describes the unified administrative trail.

## What is audited

The trail records actions someone takes on what is not theirs: decisions,
permission and role changes, check-ins and presence corrections, credentials
and passes, exports, deletions, configuration, and any staff edit of a
person's data. A person's own content is not an audit event: their bio,
links, CV, photo, helper topics and availability, project draft autosaves,
help requests they open, edit or cancel, onboarding step decisions, linking
their own GitHub account, and Wallet registering their devices. The current
data is the record of those.

A person's own decisions about their participation are audited: submitting
an application or a project, confirming or declining their spot, and
withdrawing from the waitlist. Those change what organizers act on.

Consent is the other exception. A person's own change is audited when it grants or
withdraws consent to share their data: directory visibility, sharing their CV,
publishing as a helper or mentor, allowing or stopping promotional email, and declining networking in onboarding
(recorded as the directory-consent change it makes). Taking a GitHub account
from the member who held it is audited on that member. A spam complaint and an address that
bounces for good are recorded on the person too, as done by the system: neither says which email it was.

### What stays out

An entry has to help settle a dispute: somebody decided, changed or saw something that matters to
another person or to the event. These do not, and would bury the ones that do:

| Not audited | Where it can still be seen |
| --- | --- |
| What the venue screens show: view, blocks and language | On the screens; another tap undoes it |
| Nudging a called team (`notify_enter`, `remind_waiting_room`) | `queue_history` |
| Each team of a draw, a redraw or a cleared queue | One `queue_draw` or `queue_group.clear` entry, and `queue_history` per team |
| The first judge to score for a room (taking over from another is audited) | The evaluation |
| Automatic exits when the event ends | `time_logs`, with their note |
| Adding a pass to a phone, replacing its Google object, refreshing passes | `wallet_passes`, `wallet_operations` |
| Files a team uploads to its project | `project_files`; submitting is audited |
| A value somebody types in a question library (curating it is audited) | The library |
| Saying two library values are not duplicates, naming a stand tag | The current data |
| Approving a translation whose text does not change (editing the text is audited) | `translation_memory` |
| Offering the fixed removal PIN to a test account | Nowhere: it is only for store reviewers |

A new action belongs here when nobody would ever ask who did it. Migration `1049` deleted the entries
that earlier releases had written of these. When an action stops being audited, move it to
`RETIRED_AUDIT_EVENTS`: the previous release can still write it during a deploy, and needs its
sentence.

`apps/api/test/audit-coverage.test.ts` follows the calls of every route that changes something and
fails when one neither reaches `audit()` nor is in its list of exceptions, each under a reason. It
sees that a route can audit, not that every branch does. An audited or removed route has to leave
the list.

## Who an entry is about

`subject_user_id` names the person an entry concerns, whatever entity it is
stored under: their account, public/mentor/helper profile, badge,
accreditation, presence, application response, late grant, Wallet pass,
certificate, help request, data-subject request, or a role or project
membership whose payload names them. `audit_subject_user_id()` (migration
`0004`) derives it on insert, and the same function backfilled history.
Intentionally identity-free events have none, and account erasure removes
every entry about the person.

## What an entry means

An entry identifies its action, affected entity, creation time, source and
executor. `changed_fields` records the affected field names before minimization.
Safe operational values (states, scores, flags, counts, timestamps and internal
relationship IDs) can show before/after differences. Badge IDs, email addresses and internal subject/reference IDs are retained as
operational evidence, including their previous and new values. Private subject
text, authentication secrets and attachments are replaced by a
private-value marker. No content hashes are retained. The same policy applies
to single/batched writes and API reads of historical rows.

Historical raw payloads are not rewritten by this migration. They are minimized
when read through the API. Existing account-removal/retention processes still
remove subject-bearing records; this change does not create a new permanent
content archive or infer missing historical values.

`changedFields` lets a producer name the submitted fields when its payload is a
full object or a partial configuration update. Otherwise fields are computed
from the original snapshots, ignoring object-key ordering and update timestamps.
Producers with neither snapshots nor field metadata remain explicitly without
change details: the UI must not invent what changed.

Public event content uses an entity-specific allowlist: Wallet broadcasts,
explicitly untargeted announcements, schedule descriptions/locations, challenge
content, company/form/role names, catalog labels and certificate templates are
readable. Targeted or unknown-audience announcements, personal reviews/answers,
stand-tag labels, internal notes and credentials remain minimized. Audience and content are captured under the same announcement row lock. Public content
never exempts nested private/credential fields. A queued alert is labeled queued,
not sent. Existing minimized Wallet alerts can recover their content from the
immutable broadcast operation with the same ID; mutable current content is never
substituted for a historical snapshot.

## Who acted

- A verified request session is authoritative for a manual user action. The
  target/beneficiary ID is not evidence that the target performed it.
- Explicit `system` actions have a system executor. A known initiating user is
  kept in `initiated_by`, separate from `actor_id`; background work can pass its
  persisted requester. A scheduled action with no initiator stays system-only.
- Email/link-token and Wallet device actions use a credential issued to one
  account, so the row names that account as actor while `actor_kind`
  (`token`/`device`) and the source keep the channel visible.
- Anonymous requests remain anonymous. Known automatic event/entity pairs (event-end exits, scheduled reveals, spot
  expiration, reminder dispatch and export/deletion completion) explicitly use
  System as executor and source, including legacy reads that recorded Web by
  default. Device lifecycle events remain device-originated.
- Legacy null actors with no reliable
  source are shown as unrecorded, not silently relabeled as the system.
- Intentionally identity-free events (`ip: null`, `userAgent: null`) acquire
  neither an initiator nor request correlation. Account removal scrubs subject
  references, initiator references and correlation on surviving related entries.

Relationships needed for subject erasure remain
internal IDs; private content is not needed to locate those relationships.

Merchandising changes use the localized merchandising and instructions subjects. Item text and observations remain private in audit snapshots; the separate version history stores the full company-scoped record for H74. Challenge restores use the challenge subject and record the actor, entity and before/after content in the same transaction as the restored snapshot.

Campaign changes (`campaign`, #1420) keep the status and the names of the changed
fields. The name and objective are never stored: they can announce something that
is not public yet. Piece changes (`campaign_piece`) keep the campaign, the status
and the version numbers; the content stays in the version history. File changes
(`campaign_asset`) keep the campaign, the status, the kind and the size, never the
file name. Render requests and cancels (`campaign_render`) keep the campaign, the
piece, the version, the language, the format and the output. Delivery changes and
approvals (`campaign_delivery`) keep the campaign, the kind, the status, the
revision, the ids of the files, whether the approver confirmed a result that was not
public, and the channel, placement and language of a post, never the name or the text; an edit of an email names the languages it changed, never their
text, and a test send keeps how many people and messages, never the addresses. Starting and stopping a campaign send, and opening the
list of who would receive it (`send_started`, `send_stopped`, `recipients_viewed`), keep
only numbers and, for a stop, the reason. Scheduling an email (`send_scheduled`,
`send_rescheduled`, `send_schedule_canceled`, `send_schedule_failed`) keeps the time, the zone, the
number of recipients and why it was canceled or failed.
The publications of a post keep their id, the schedule and the reason they ended, never what the
social provider said.

`source` says where it came from: `app` when the request comes from the mobile app, `web` or
`admin` from the website, `system`, `device`, or the kind of link.

## Entries cannot be rewritten

The database refuses to change what an entry says, who did it or when (migration `1035`). It only
lets the saves of one edit join within 35 minutes, and a person, an IP, a device or a request be
cleared. It refuses to delete entries, or to clean their content and reason (migration `1037`),
unless the scrub of an account is doing it (`hackos.audit_erasure`, set for its transaction). A migration that must rewrite entries has to
disable `h53_protect_audit_entry` for its own transaction and say why; one that must delete them sets
`hackos.audit_erasure`, as `1049` does.

## What is kept, and for how long

- **IP and device:** cleared 90 days after the entry was written (`AUDIT_ORIGIN_DAYS`, daily job in
  `modules/notifications/audit-retention.ts`). The rest of the entry stays.
- **What a removed account did to others or to the event:** stays, by "someone who is no longer in
  hackOS". `account-removal/audit-trace.ts` clears the person, the reason, the request, the IP and
  the device. The stored content is minimized again and dropped whole when it holds the person's
  id, email, DNI or any word of their name, so the sentence stays with less detail.
- **What is about a removed account:** deleted, whoever did it. So is what they did about their own
  place: accepting an invitation, answering a project's one or leaving a project.
- **Demo accounts:** nothing they did is kept.

An action that people do about themselves without a subject in its entry has to be added to
`OWN_ACTIONS`.

## Related actions and editing noise

Each request receives a server-generated UUID. Audit entries share that
`request_id`, including batched writes, so the detail page can open related
actions. URLs, query strings, tokens and submitted bodies are not copied into
request metadata. Historical entries have no invented request ID.

Application reviews carry a random edit-session ID. Within one reviewer,
response and session, autosaves update one entry for at most 30 minutes: the
original score stays, the final score/changed-field union/last-edit time advance.
Identical saves produce no event. A different session or reviewer stays separate. There is no such
rule for every module: equal `before` and `after` do not prove that nothing changed, because some
entries keep a summary (a replaced photo is `hasPhoto: true` on both sides).

Staff project draft saves, administrative judging-review updates, staff edits
of a helper's availability and Help desk opening-window edits coalesce for the
same actor, entity, action and source while pauses remain under two minutes,
with a hard 30-minute limit. State transitions, submissions, decisions, permission
changes and separate operational actions are never coalesced by this policy.
Availability resizing explicitly records `intervals` as changed even when the
number of intervals stays the same. Identical availability saves create no event.
Opening-window edits group only while event-access policy, configured state
and current open/closed state remain unchanged; those transitions stay separate.
`last_edited_at` records updates; legacy missing edit times stay missing.
Onboarding walkthroughs are no longer audited. Entries recorded before that
(`onboarding_step_state`, one per person and edition) still render on the
detail page, one row per step that changed (step name, then its status before
and after, "Later" for deferred, "Declined" for both skipped and declined).

Side effects of an audited action get no row of their own: the short-lived
Wallet view credential minted by an email-link confirmation is covered by the
confirmation entry.

Queue history now also produces a unified audit event for operations that used
to exist only in the queue history (calling, entering, completing, no-show,
reordering and reinjection after room pause). Callers that already write a richer
unified event explicitly opt out of the default mirror, keeping one unified
event per action and preserving the existing single history/broadcast invariant.

## One sentence per entry

An entry reads as one sentence written for a person: "Ana López quitó a Pau Ruiz del rol
Organizer". It is the title of the entry's page, the text of its row in the list and the text of
the entries listed beside it. Web and API share one catalogue in `packages/shared`:

- `src/audit-events.ts` lists every action by the kind of thing it happens to, grouped in areas.
  `lib/audit.ts` only accepts those pairs, so a new action does not compile until it is there.
- `locales/<language>/audit.json` has the sentence of each pair in Spanish, Galician and English,
  plus the names of the fields and of their values. A missing sentence does not compile either.
- `src/audit-about.ts` finds in an entry the person, role, room, project and other things its
  sentence names, and what changed.
- `src/audit-sentence.ts` puts them together. `src/audit-sentence.test.ts` builds the sentence of
  every action in the three languages and fails if an id or a code is left in it.

Retired actions stay in the catalogue, because their entries are still read. An action that is
in neither list reads "hizo un cambio que hackOS ya no registra", never as a code.

An action done to several things at once names them with `{things}`: "juntó ReactJS y React.js con el
tema de ayuda React". `auditThings()` takes the names the entry recorded or, in entries written
before, the ids it kept. An action that reads differently depending on what was done has its
sentences in `cases` (`AUDIT_CASES`). When nobody knows the names any more, the entry reads with
its `bare` sentence.

The test also fails when a sentence names nothing. The few that cannot are in its `NAMELESS` list,
each under its reason.

**To add an action:** add the pair to `audit-events.ts`, its sentence to the three `audit.json`
and, when it stores a new field, the field to `audit-fields.ts` with its type and its name.
Write a sentence that says all there is to say; if the payload lacks what it needs, fix the
producer.

### Names

`modules/notifications/audit-names.ts` turns the ids of a page of entries into names, with one
query per kind of thing whatever the number of entries. The response carries them once, in
`names`, keyed `kind:id`. A name is only ever the current one:

- Something deleted has `gone: true`, with the last name the log itself recorded if there is one.
- A person who left, or whose removal is in progress, is `gone` and has no name.
- Projects are `hidden` from readers without `projects:read`, and announcements with a restricted
  audience from everybody. A search does not match them either.

A queue turn and an application answer do not name their project or form, so the API adds them in
`about`. It also adds the applicants of a duplicate case in `things`, and in `about` the one whose
application was kept. A list of answers is named by its question, and a project file by the
question it answers, never by its file name.

Something merged into another left no deletion behind: its last name comes from the entries that
created or renamed it.

## Reading and navigation

`GET /api/audit` and `GET /api/audit/:id` require `AUDIT_READ`. Responses include minimized
snapshots, changed fields, executor and initiator, correlation, and `names`. Reading the log never
grants access to what an entry is about: a name is a link only when the reader may open its page.

Filters of the list: `search` matches the name of whoever did it and of any person or thing an
entry is about, ignoring case and accents; `area` and `events` (`entityType:action` pairs) narrow
it to a part of hackOS or to an action; the others are `requestId`, `entityType` with `entityId`,
`actorId`, `subjectUserId`, `userId` (about, by or initiated by a person), `about` (the history of
one thing, below) and the dates.
`sensitive` keeps what is worth a second look: permissions and roles, exports, deletions, privacy
requests and edition changes (`sensitiveAuditEvents()`).

`POST /api/audit/export` answers the newest 5,000 entries that match the same filters and leaves an
`audit_export` entry with how many went out, not what was searched. The page writes the CSV with the
sentences it shows, the date, the section, the reason and who started it; IP, device, codes, ids and
snapshots stay out. When there were more entries, the page says so and so does the file's last row.

The list shows when, the sentence and the area. Consecutive entries that differ only in the person
they are about are one row ("añadió a Pau, Marta y 3 más"); two different changes are never joined.

An entry's page shows, in this order and only when there is something to say:

1. The sentence, and when it happened.
2. The reason somebody gave, and who started an automatic action.
3. What changed: a before and after table; for a list, what came in and what went out; for a long
   text, the words that differ. Nothing when the sentence already says it. A creation or a deletion
   shows what was saved or what there was.
4. The other entries of the same request, up to 50.
5. The closest entries about the same thing, three on each side, with a link to all of them.
6. Technical details, folded: IP, device, action code, ids and the stored snapshots.

`/audit?entityType=…&entityId=…` seeds those filters and then leaves `/audit`, so removing the chip
never fights the link. A person's Logs tab (`/users/:id`) reads their whole trail (`userId`) in the
same table, with one Relation filter (about this person, done by this person).

### History on each page

A role, a room, a queue, a project, an application form, a person's application and the event
settings end with a folded "Historial" (`components/audit/audit-history.tsx`), which shows the
entries about that thing in the same table. It asks for them when it opens, ten at a time, and it is
only there for who has `AUDIT_READ`; the API answers 403 to everybody else.

`GET /api/audit?about=role:3` (or `about=settings`) reads it. `AUDIT_HISTORIES` in
`packages/shared/src/audit-about.ts` says which entries belong to each kind. They are found by the
id they are stored under, with the index on `entity_type` and `entity_id`: what a decision did to
one application is in that application's history, not in the form's.

## Validation

API integration tests cover single/batched correlation, legacy minimization,
private-content exclusion, actor/session/token/device/system distinctions,
autosave grouping and account deletion. Browser checks cover desktop/narrow
audit detail, related actions and application links for review/decision capability
combinations. A new event preserves this privacy boundary: private review/answer content remains excluded. Operational identifier histories
are covered by account erasure, including historical email addresses; identifiers
that were already replaced by a private-value marker are not guessed from current data.
