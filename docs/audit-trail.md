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

## Who an entry is about

`subject_user_id` names the person an entry concerns, whatever entity it is
stored under: their account, public/mentor/helper profile, badge,
accreditation, presence, application response, late grant, Wallet pass,
certificate, help request, data-subject request, or a role or project
membership whose payload names them. `audit_subject_user_id()` (migration
`0004`) derives it on insert, and the same function backfilled history.
Intentionally identity-free events have none, and account erasure removes
every entry about the person along with the ones they performed.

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

Actor search includes initiating users and ignores case and accents when matching
account names and email addresses. Relationships needed for subject erasure remain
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
revision, the ids of the files and the channel, placement and language of a post,
never the name or the text; an edit of an email names the
languages it changed, never their text, and a test send keeps how many people and
messages, never the addresses. Starting and stopping a campaign send, and opening the
list of who would receive it (`send_started`, `send_stopped`, `recipients_viewed`), keep
only numbers and, for a stop, the reason. Scheduling an email (`send_scheduled`,
`send_rescheduled`, `send_schedule_canceled`, `send_schedule_failed`) keeps the time, the zone, the
number of recipients and why it was canceled or failed.
The publications of a post keep their id, the schedule and the reason they ended, never what the
social provider said.

## Related actions and editing noise

Each request receives a server-generated UUID. Audit entries share that
`request_id`, including batched writes, so the detail page can open related
actions. URLs, query strings, tokens and submitted bodies are not copied into
request metadata. Historical entries have no invented request ID.

Application reviews carry a random edit-session ID. Within one reviewer,
response and session, autosaves update one entry for at most 30 minutes: the
original score stays, the final score/changed-field union/last-edit time advance.
Identical saves produce no event. A different session or reviewer stays separate.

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

## Reading and navigation

`GET /api/audit` and `GET /api/audit/:id` require `AUDIT_READ`. Responses include
minimized snapshots, changed fields, executor/initiator context and correlation.
`requestId` filters related events; actor filters match executor or initiator.
`subjectUserId` filters entries about one person and `userId` everything
about, by or initiated by them.
Rows also carry `entity_label`, the current name of catalog subjects
(university, degree, enterprise, challenge, role, room, application, activity,
active user) resolved at read time, so the list reads "University · UDC" rather
than "University #12"; deleted subjects fall back to their id.
The list page uses the shared dense-list toolbar: a search by actor and one
Filters menu (action, entity type, specific entity, date presets or a custom
range). Each active filter is a chip that removes only itself. An entry's detail
links to `/audit?entityType=…&entityId=…`, which seeds the entity filters and
then leaves `/audit`, so removing the chip never fights the link.
The desktop table constrains column widths and truncates long changed-field summaries with an ellipsis (the full list remains in the detail) so the subject, actor and source remain visible without horizontal scrolling.
The UI localizes the current action/entity catalog in English, Spanish and
Galician, shows recursive object differences and changed fields separately from
private values, and links supported subjects to their existing detail routes.
Application-response links choose a workspace the viewer can access and keep
the selected response through navigation/reload. The review dialog is not
modal on desktop (its file viewer and composer float beside it), so focus that
lands behind it never dismisses it; only Escape, Close or a click outside do.
Audit access alone never grants
access to the affected domain record.

A person's Logs tab (`/users/:id`) reads their whole trail (`userId`) in the
same table as `/audit`, with an actor search and one Relation filter (About this
person, Done by this person).

## Validation

API integration tests cover single/batched correlation, legacy minimization,
private-content exclusion, actor/session/token/device/system distinctions,
autosave grouping and account deletion. Browser checks cover desktop/narrow
audit detail, related actions and application links for review/decision capability
combinations. A new event should extend the action/entity catalog and preserve
this privacy boundary; private review/answer content remains excluded. Operational identifier histories
are covered by account erasure, including historical email addresses; identifiers
that were already replaced by a private-value marker are not guessed from current data.
