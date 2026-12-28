# API: applications and form libraries

Part of the [API reference](README.md).

## applications (H11–H15, H27)

Configurable application forms (`applications` table), an applicant's
draft/submit flow with a verified-email gate (a draft is created on entry and
autosaved from the applicant form; a late autosave/read response never
replaces newer local answers), staff review + scoring, batch
and per-response accept/reject decisions, the three confirm/decline paths
(email link, authenticated web, admin override — H15), file uploads for
template `file` fields proxied through an owner-or-staff check (never a
presigned URL). Staff response correction can upload a replacement file under
the applicant's identity with `APPLICATIONS_EDIT_RESPONSE`; the uploaded key
is saved with the corrected answers. Form field key renames explicitly map
old and new keys during the form update, copying existing answers (and sponsor
sharing consent) only when the field kind matches. Old keys remain for
responses' immutable historical form versions. Draft preparation and
uploads remain available before verification; submitting or confirming a
place does not. Owners can permanently delete a never-submitted draft from
**My applications**, including after close and before email verification. This audited, idempotent
operation never deletes submitted responses or drafts returned by staff.
The list, response read and draft-save endpoints expose `can_delete_draft` from the status and
audit history (returning a response clears its submission timestamp).
The page has two columns, one below the other under 1280 px: the person's responses, each
row a link with its status and discarding in its `⋯` menu, and the open forms, each with its
Apply button. Closed forms go in their own group below.
The open form also offers discard beside its title on desktop and mobile;
the global email-verification banner is the only verification notice, and
submission stays disabled until verification. Discarding stops new autosaves, waits
for pending writes, deletes the draft and returns to **My applications** without
creating a replacement draft. Failed deletion keeps the form and permits retry.
Decision-makers can return a response to its owner as a draft.
A response owner can retrieve that immutable form snapshot with their answers
even after the form closes; the applicant page renders it read-only unless the
form is open or that returned draft is allowed to resubmit after close.
A confirmed response keeps its application-granted role and live ticket access
only when auto-accept is enabled; otherwise those are revoked until a later
review and confirmation. Reverting a decision takes back a role kept that way too. The decision-maker can optionally allow that one
response to resubmit after the form window closes and auto-accept that next
submission with a fresh confirmation email.
A rejection can instead be decided as **reject and allow resubmission**
(`return_to_draft` on decide/revert/batch decide; `return_on_send`). Like any
internal decision it stays in the outbox, its reason is editable and the
applicant sees nothing until it is sent (individually or in a batch). Sending
returns the response as a draft that can be resubmitted after close, emails the
reason (`application.returned`) and shows it on the draft until resubmission.
Every rejection a response went through before coming back as a draft (this
one, or a rejection later returned with **Return to draft**) is kept in
`application_response_rejections` and listed as `previous_rejections` on staff
reads, so the re-review shows when, by whom and why it was rejected.

Decision waves (H14) group unsent internal decisions per form. Existing pending
decisions start in wave 1. Starting a new wave makes it active for decisions
recorded from then on. `decide`, `waitlist` and their batch variants accept an optional `wave` to file the decision directly in an earlier wave that still has pending decisions. Staff can also make an existing wave with pending
decisions active again. The empty active wave can be deleted, which re-activates the latest earlier wave with pending decisions and frees its number. Changing an already pending decision keeps its wave.
Staff with `applications:decide` can move pending responses between existing
waves. Sending a wave processes only its selected outcomes, and rechecks the
wave on each locked response before sending. Outbox readers can switch between
waves with pending decisions. Communicating the last decision in the active
wave re-activates the latest wave that still has pending decisions, and starts a new wave only when none is left. The form-wide send endpoint defaults
to the active wave if none is given. Until a form has had a second wave the web
hides wave numbers and offers **New wave** in the application settings menu. Single-form statistics include pending acceptances,
rejections and waitlist decisions by wave in the overview, alongside the full status totals.

**Paged response list (H13, H14).** `GET /api/applications/:id/responses` returns every
matching response unless `limit` (1-200) is sent; then it returns that page by `offset`
plus `total` for the same filters. Optional filters: `ids`, `status`/`statuses`, `search`
(`include_review_notes`), `wave`, `dietary`, `my_review`, `answers`, `score_op`/`score`; optional
`sort`/`dir` with an id tiebreaker. `GET .../responses/counts` returns totals per status, answer
facet and outbox wave for the same filters, and `GET .../responses/ids` the ids of the whole
filtered set in sort order (select-all, export, prev/next). The web review tab reads pages of
50 and never loads the full list. Decision pool, late-grant, candidate, per-user and form lists
stay unpaged: they are bounded by waves, manual permits, a 20-row cap, one user's forms
and the edition's forms.

**Late submission permits (H10, H12).** Staff with `applications:decide` let an
existing account with no response, or only a draft, submit one form outside its
window (`GET/PUT/DELETE /api/applications/:id/late-grants[/:userId]`, plus
`/late-grants/candidates?q=`; web: the form's gear menu). A permit has an optional
`expires_at` and an `auto_accept` flag (acceptance and confirmation link instead
of review). Repeating the `PUT` for the same account keeps whichever of the two it
leaves out. It skips the window and the waitlist, applies to that form only, is
consumed on submit and is audited as `application_late_grant`. The public form
endpoints return `late_grant: true` to its holder. No notification is sent.
A reusable `participant` invite link (`applicationId` required on create and
edit; options from `GET /api/invites/application-options`) grants the same
permit, without expiry and with review, to every account that redeems it. It
does not open other forms, unlike a participant email invite.

**Waitlist (H11–H14).** Staff switch a form's `waitlist_enabled` by hand to
turn applying into joining a waitlist; a closed window still closes the form
completely. Submitting while `waitlist_enabled` requires `waitlist_ack: true` (the applicant
was told there is no place), else `409 waitlist_required`, and stores the
response as `waitlist`; invited participants and responses staff returned for
a fix are not affected. A waitlisted response holds no place and is not
counted against `capacity`. `POST /api/responses/:id/waitlist` and
`/batch/waitlist` (`applications:decide`) move reviewed or unsent-decision
responses to `waitlist_internal`, an unsent decision like accept/reject: the
applicant still sees `review`. `POST /api/applications/:id/send-decisions`
(`include_accepted` default on, `include_rejected` and `include_waitlisted`
default off) and `send-decision` turn it into `waitlist` and notify the
applicant (`application.waitlisted`). The staff response list identifies whether each waitlisted response joined directly or was communicated by staff, using the recorded transition; missing history leaves the origin unknown. Staff decide a waitlisted response with the
normal `decide` once a place frees up. `POST /api/applications/:id/response/withdraw`
lets the applicant leave the waitlist; it ends as `declined` (audit action
`waitlist_withdrawn`), so staff can still re-accept it. The exit also stamps
`waitlist_withdrawn_at` (equal to `declined_at` until a later decline moves it), which
the statistics overview uses to report `left_waitlist` apart from `declined` (a
place the applicant had been offered) and to keep waitlist exits out of the
confirmation-rate `sent` count. Form deletion removes its responses, reviews,
versions, grants and confirmation tokens transactionally; anonymous-retention
records remain a deliberate deletion boundary. The roles the form granted stay
with the people who hold them, so confirmed people keep their access: take a role
away by hand if they should lose it. `GET /api/applications/:id` returns
`roles_kept_on_delete` (role and number of people), which the delete dialog shows
when it is not empty. The confirmation-window expirer worker is registered in `applications/expirer.ts`;
its transition implementation lives in `applications/expirations.ts`, not a
request path. The public `applications/service.ts` entry point re-exports the
split form, submission, review, decision, confirmation, response-read and
expirer services; shared transition locks live in `applications/internal.ts`.
Reviewers can find one person's two applications (same DNI, similar names or
emails), dismiss the pair or propose a merge the applicant answers from an
emailed link, keeping one account and deleting the other (or, when one is
already accepted, confirms deleting the other account); see
[`duplicate-applications.md`](../features/duplicate-applications.md).

Acceptance email links carry their bearer token in a URL fragment so the web
server, referrer and request logs do not receive it. Landing pages do not act on
load. The confirmation button requires a signed-in applicant, and the API checks
that the session belongs to the response owner. Signed-out visitors press
**Sign in to confirm**; after sign-in the landing page checks the link and
confirms without a second click. The decline
route still accepts the email token directly. Each route checks purpose, unused
state, expiry, association with the response, owner and current email while
holding user, response and
token locks. Successful use consumes the token. A repeated request with the same
idempotency key replays its response; another use reports `confirmation_used`
without issuing another Wallet credential. Expired and invalid links have
separate errors. An authenticated owner may still decline through their own
response route after confirming.

The review modal opens on a standard view: `applications.review_hidden_fields` lists the answer keys
hidden by default (set with `PATCH /api/applications/:id`, `applications:manage`, no form-version
bump). Reviewers can reveal everything with **View all details** (editing also shows everything) and
keep their own hidden set in the browser; birth years read as ages in the standard view (H13).
Its header shows **Decide**; the response link, visible answers, editing and export sit in the
**…** menu.

Form fields can belong to a named section via `section_key`, or remain ungrouped
and appear immediately after a section via `after_section_key` (H11). These
properties are mutually exclusive and must reference an existing section.
Ungrouped fields without an anchor appear before the named sections; within each
section or anchored group, template array order applies. Create and partial
update validate the complete resulting template against the sections, and the
anchor is preserved in the immutable form-version JSON alongside the other
field definitions. No database migration is needed for this layout metadata.

The shirt size and dietary questions the platform adds carry `section_key`
`__logistics__`. A form's `sections` may list that key to place them before another
section; without it, clients show them last. `LOGISTICS_SECTION_KEY` lives in
`packages/shared/src/applications.ts`.

The form catalog also supports curated university-degree IDs and city
suggestions. The city picker (`apps/web/src/lib/city-search.ts`) answers from a
bundled offline index of Spanish places first (~1,600, GeoNames, CC BY 4.0; rebuild with
`apps/web/scripts/build-city-data.mjs`), and only when that has no match asks
Photon/OpenStreetMap (`en` for English, `default` for Spanish/Galician, since
the public server rejects `es`/`gl`), then Open-Meteo geocoding if Photon fails
or is empty. Each live service gets five seconds; stale requests are canceled.
It exposes loading, empty and failure states and supports keyboard selection.
Leaving the field never discards the text: a pending search is awaited, an
exact city match is selected, and otherwise the text is kept in the manual
city/province/country fields (H12). City labels are stored as text in one
canonical spelling: `@hackos/shared/places` names a country in Spanish whatever
language it arrived in, including the country's own ("Spain" → "España",
"Polska" → "Polonia"), and each Spanish autonomous
community and province once ("Catalonia"/"Catalunya" → "Cataluña", "La Coruña"
→ "A Coruña"). The picker suggests that form, the API applies
`canonicalCityAnswers` to every stored application and project answer. Degree
answers retain the catalog ID. The degree catalog follows the university
catalogue's authenticated-proposal and staff-curation boundary.
Universities and degrees referenced by application answers cannot be deleted,
including drafts and answers tied to older immutable form versions. The routes
return 409 with `details.reason` and `details.code` set to
`university_in_use` or `degree_in_use`. Clients show localized guidance
to merge into another catalog value first. Creation and rename
trim surrounding whitespace and collapse internal whitespace. Account
removal detaches degree/university proposal authorship while preserving
catalog entries used by other applicants.

Staff can merge duplicate catalog rows transactionally. Every matching
field in a stored response moves to the retained ID before the duplicate
is deleted. The audited result counts affected responses, including
responses with multiple matching fields (#846).

## Private edit traceability (H13/H53)

Application answer corrections record the changed question keys, never the answer
values. Shared staff-note changes record only that notes changed. Review edits
record changed field names and before/final scores; note text and content hashes
are never copied to `audit_log`. Identical review and staff-note saves do not
create audit events.

The web review composer sends a random `edit_session_id` with each autosave. For
the same actor, response and session, saves update one audit entry for at most
30 minutes from its creation. Its original score and start timestamp remain,
while its final score, changed-field union and last-edit timestamp advance in
the same transaction as the review. A different actor/session or a later window
creates a new entry. Clients omitting the session ID retain one entry per actual
change. This grouping applies only to review editing, never decisions or other
sensitive state transitions. 

Audit detail shows changed fields separately from safe before/after values and
labels entries with no captured details explicitly. Response links resolve the
form into a permitted review/decision workspace and retain the selected response
in the URL, independent of table filters.

The global writer/read policy, actor selection, request correlation, action catalog and autosave boundaries are defined in [Audit trail](audit-trail.md).

## form-libraries

Question-owned catalogs (universities, degrees, categories) with
participant proposals and `users:write` curation. Full detail: [`form-libraries.md`](../features/form-libraries.md).
