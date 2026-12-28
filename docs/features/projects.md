# Native projects (H16–H21, #1005–#1009)

Projects use one `repos` row throughout draft and submitted states. The SQL name
and `repo_id` queue/judging foreign keys remain internal; no external import or
reconciliation endpoint exists. `submissions` is the single invited/active/declined
membership table. `project_challenges` owns challenge intent before queue generation.
Submission snapshots retain the same project ID, accepted roster, answers,
challenge selections and immutable form version.

## Forms and autosave

Applications and projects share `packages/shared/src/forms.ts`: trilingual
`TemplateField` definitions, sections and validation. URL questions are text
fields with `validation.text_condition="url"`; the API and web share its
`isSimpleUrl` shape check (and `isSimpleEmail` for `"email"`), which rejects
answers over 2048 (URL) or 320 (email) characters regardless of `max_length`. A project text question can also
opt into YouTube validation and presentation with `project_video: true`. A single image is a file field
with image MIME types; a photo list is an `images` field (project form only,
up to `MAX_IMAGES_PER_FIELD` keys). One text field is the project description
(`project_description: true`, else a text field keyed `description`; see
`projectDescriptionField`): saving a draft copies its answer into
`repos.description`, and a project whose answer is empty shows its existing
description in that field, so lists, the gallery and cards all read one value.
Imported descriptions with flattened `## Heading` sections are normalized for
display and summarized as plain clamped text in lists
(`apps/web/src/lib/project-text.ts`). `GET/PUT /api/projects/form` reads or versions the definition;
writes require project editing and record a transactional audit.

`PUT /api/me/projects/:id/draft` accepts `{responses,revision}`. The project row
is locked and revision must match before saving. A stale save receives 409 and
never replaces a newer draft. Submission validates required fields and verifies
that uploaded file keys belong to this project and field. Required fields are
not enforced during autosave. A submitted project is frozen for participants
(H20, H21): edits, invitations, challenge enrollment and the GitHub link answer
409 `project_frozen`. Inside the submission window a member calls
`POST /api/me/projects/:id/withdraw-submission` (`canWithdraw`), which returns the
project to a plain draft (`submitted_at` cleared, so the deadline still binds),
then edits and submits again. The web runs the withdrawal at once and offers Undo
in its toast, which submits the project again; the deadline window that allows the
withdrawal also allows that resubmission. Leaving, deleting and withdrawing from a challenge
stay available. Staff with `projects:edit` return a submitted project with
`POST /api/projects/:id/unlock` (`decision: "unlock"`, reason required), which
keeps `submitted_at` so the team may resubmit after the deadline; staff edits
never need it. Submission history remains immutable and gallery projections use the
last submitted snapshot and its form version. With `project_github_required`
(Event settings → Projects) submission needs a linked repository or one entered
by staff, else 400 `project_github_required`.
Staff answer corrections use `PUT /api/repos/:id/draft` with the same revision
contract, audited independently of participant windows (H21/H53).

## Phases and reads

Staff project lists use the same batched projection as personal and gallery lists, so roster, challenge and file reads do not multiply with the number of projects.

Event settings use the existing `GET/PUT /api/event` transaction and save scope.
Fields are `projectDraftsOpenAt`, `projectSubmissionsCloseAt`,
`projectDraftVisibility`, `projectGalleryOpensAt`, `projectGalleryAudience`
and `projectMaxTeamSize`. Editing and submission close together at `projectSubmissionsCloseAt`. Missing draft/submission bounds
inherit the hacking window. A missing gallery opening means closed. PostgreSQL
compares boundaries to `now()`; API host time does not authorize operations.

`projects/policy.ts` owns phase, viewer, gallery and project decisions. Members
retain their team view; public/nonmember content obeys draft visibility and
gallery audience. Public responses and authorized file streams use no-store
so a time or consent change cannot retain a privileged cached projection.
The web gallery refreshes its server projection on public invalidations and
every 15 seconds for SQL-clock phase boundaries. Consent changes emit only a
payload-free public invalidation. The configured web origin may make credentialed
public reads for attendee-only galleries and winners; external catalog origins
retain anonymous wildcard CORS.

`GET /api/repos` (staff and scoped project list) is ordered by id and accepts an
optional name search `q` (case- and accent-insensitive). Without `limit` it returns every
project as `{repos}`; with `limit` (1..200) and `offset` it returns one page plus
`total`. The web reads it whole in pages of 200.

## Gallery and files

`GET /api/public/projects` accepts page/pageSize, challengeId, search and winnersOnly=true and
returns `{items,total,page,pageSize}`. Project-name search ignores case and accents using
parameterized `unaccent(r.name) ILIKE unaccent($n)`. The winner filter applies before pagination
and includes only published, visible winners; combined with challengeId it
selects winners of that challenge. Unpublished selections never affect its count. Detail is `/api/public/projects/:id`.
The same paths accept optional authenticated sessions for attendee galleries.
Batch projections use a fixed number of queries across a page.

The public landing shows three projects while the gallery is public, published winners
first, and links to the rest. `/gallery` and its project
records retain the shared application shell and navigation when signed in;
anonymous visitors get the public brand, language/theme controls and sign-in
entry. Both contexts use the same server projection and audience rules. The
listing uses the shared list toolbar with search and challenge filters, resetting
pagination when either changes. Published winners show one gold label for
each prize, with the challenge it is for (`WinnerBadge`), on both the list and record, never their
place. Below them a card names the other challenges the project entered; the record has them under its
title, over both columns, and marks the won ones in its list of challenges (`projectPrizes`, `@hackos/shared/project-prizes`). Every card is one link to its project and all cards
have the same height: one line for the name, two for the summary, every prize
and challenge, and the team's photos with up to four whole first
names and a count for the rest (members without a public profile have no name and go last). When some project
on the page has a photo, the others keep its place. The project record has the rest. Records include challenges, all authorized
files for each field, choice labels and the visible team. Gallery navigation,
challenge links and external files/demos use shared Button variants with
Phosphor icons; record sections are open `PageSection`s.

A member's photo on project data follows their public profile (#934): it is
shown exactly when the profile is visible (`directory_visible` with consent)
and shares its photo (`show_photo`); there is no separate gallery photo
consent. The rule lives in `src/lib/shared-identity.ts`, shared with the
GitHub ranking on the TVs. The name and surname follow it too: a member without a public profile
has a null name in the gallery list and detail, whoever reads them, and in any
project read by someone with no work on it. The team itself, judges and sponsor
representatives in scope and staff keep every name on their own project screens
(`/api/me/projects`, `/api/repos`, the queue and reviews). The gallery card keeps
the avatar of an unnamed member and lists only the names there are; the record
lists only named members and has no team section when there is none. Team reads
retain private member names and invitation statuses; nonmembers receive only
active display information. Photo reads recheck the public profile and project
visibility on each request.

Multipart `POST /api/me/projects/:id/uploads?fieldKey=...` sniffs PNG/JPEG/WebP
or PDF bytes, enforces field type/size limits and writes an idempotent project
object key. Images receive WebP thumbnails. File answers are objectKey strings;
the DTO's `files` array provides authorized original/thumbnail URLs. The read
route's `thumbnail` query accepts only `true` or `false`; `false` serves the original.
Storage keys alone grant no access. Project deletion removes its storage prefix;
H54 inventories originals and thumbnails uploaded by the removed subject before
scrubbing database memberships and consent.

## Queue and judging

Draft creation never creates queue entries. Submitted project intent feeds queue
generation; H21 corrections enter a generated queue at its end and withdrawal
records one transition and compacts positions. H30 membership derives solely from
active native memberships, retaining ordered advisory locks across teams sharing
a member. `project_eligibility` evaluates submitted status, explicit exclusion
and configured team-size limits even when event settings have no singleton yet.
Migration `0705_native_projects.sql` introduces the native model. Applied files
in `apps/api/db/migrations/` are checksum-enforced and immutable, including the
retirement migration itself; `apps/api/db/migration-history/` preserves retired
development history and is never applied. Both directories may mention retired
integration vocabulary and must not be rewritten to erase that history (#1005).

The existing `pnpm check:retired-auth` lint guard also rejects retired project
integration names in API source/scripts/tests, web source, mobile source/tests,
shared source/locales and root scripts. It checks vocabulary case-insensitively
and includes a regression suite that introduces forbidden tokens. SQL history,
documentation retirement notes, generated output and the guard's own definition
and tests are outside this runtime check. Ordinary scanner or Live Activity
reconciliation remains supported.

No project import capability or compatibility export remains.

### When the team would like to present

`repos.presentation_timing_preference` holds the wish (H20): `no_preference`, `early`,
`middle` or `late`. People see hours, which the server works out on every read.
`queue/wish-hours.ts` is the only place that decides them, and the draw aims at the same
ones:

| Question | Answer |
|---|---|
| Hours of a queue | from the start of the judging, the shared estimate (`queue-estimate.ts`, H39) for its teams, rooms, presentation and preparation, split in three |
| Which teams count | every project in the challenge, drafts too while they can be submitted, because most teams submit at the end; afterwards only the submitted ones. A shared queue counts each once |
| In several challenges | the hours are those of the first presentation, in thirds of the challenge that ends first. The team must have presented there by then, so they are true however long the others are. The line under the choice says that the others may come later |
| Few teams | under an hour (`SHORT_QUEUE_MINUTES`) there are no hours, only the names, and nothing says why. The wish can still be chosen, since more teams may enter |
| More teams than fit | the hours go past the configured end, like the expected end of the queue |
| No start time, or no challenge yet | only the names |

They are rounded to five minutes and move as projects enter. What is stored does not.

Before the draw no text says when a team **will** present: the row asks "When would you rather
present?" and the one line under it says that a draw decides the order. With hours and several
challenges that line says instead that the hours are only for the first one (`judgingWishText`).

`queue_settings.wish_opens_at` is from when teams can choose (Event settings, Dates and
times). Empty, from the creation of the project. Before it the page says when, the server
answers 409 `judging_wish_not_open` and what was already chosen is kept. Staff are not
held by it (H21). It must be before the start of the judging, wherever either is changed.

Any member can change it until the project has a place in a queue, also after submitting
and after editing closes, because the draw comes later. From then on it is shown without
hours, since the team has its real position, or not at all when it is "any time"
(`showsJudgingWish`), and the server answers 409. Clearing the
queue opens it again. It is a wish: the [draw](./queue-groups.md#the-draw) decides.

Only the team and staff receive it (`judgingWish`), never the gallery.

## Teams, invitations and challenge intent

`POST /api/me/projects` creates a draft (H19; allowed while the draft phase is
open) and `GET /api/me/projects` returns `{projects,canCreate}`. `canCreate` is also false
without event access or with the dates unset, so the clients' empty list names a reason only
when the public event dates prove it (`projectCreationHold`). Members invite
by email or an event-diary contact ID with `POST /api/me/projects/:id/invites`;
each inviter has a limit of 10 attempts per 10 minutes and a one-minute
cooldown per recipient across projects (429 responses include `Retry-After`).
Successful idempotent replays do not consume the limit. The invitee answers with
`POST /api/me/projects/:id/invites/accept|decline` and sees pending invitations
at `GET /api/me/projects/invites`; invitation emails link to `/my-project` for the response. `invitedBy` is the active inviter’s display
name (or null), never an internal user ID. Accepting locks the project and enforces
`projectMaxTeamSize`. `PUT|DELETE /api/me/projects/:id/challenges/:challengeId`
edit intended challenges; mandatory challenges are added automatically and
cannot be withdrawn (H17). `GET /api/projects/estimates` gives staff and
sponsors per-challenge project counts from the same stores and scope.
Staff create/edit projects with `POST /api/repos` and `PUT /api/repos/:id/draft`
and enroll or withdraw all projects with
`POST /api/challenges/:challengeId/repos/bulk-add|bulk-remove` (H21), audited in
the same transaction.

## Staff project list (H18, H46)

**Manage projects** reads one page at a time from `GET /api/repos` (50 rows):
the server does the name search (case and accent insensitive), the `submission`
and `challengeId` filters, the sort (`id`, `name`, `commits`, `pullRequests`
plus `dir`; ties break by id) and the counts. A paged response returns `total`
and `counts` (`draft`/`submitted`, computed over every filter except
`submission`, shown on the status filter). Without `limit` the response is the
unpaged list published mobile builds expect. `memberIds` lists the projects of
the people chosen in Create project; sorting by GitHub activity needs
`projects:read`. The commits and pull-request columns read
`GET /api/projects/github-activity?repoIds=` for the rows on screen only. The
winner picker searches the challenge's projects on the server (`challengeId`).

**Evaluation (H46, H55).** The table is also the reviews screen. Callers with
review access (the scope of `GET /api/queue/reviews`: `queue:admin` sees every
review, a sponsor representative only their own enterprise's challenges) get an
`evaluation` per project, computed in one query for the rows on screen from the
same per-queue-group best reviews the reviews API uses: `reviews` (submitted +
draft, one per queue group the project is judged in), `submitted`, `draft`,
`nota` (the best submitted nota, null when none), `judges` (everyone who saved
a version) and `entryId` (the best review: submitted with the highest nota,
else the latest draft; null without reviews). Opening a project from the list leads to its record. Authorized review readers can open a review from its header and choose a challenge when several queues apply. Other callers get no `evaluation` key. The
`evaluation` filter (`evaluated` = some review submitted, `in_progress` = only
drafts, `none`) and the `evaluation`/`score` sorts apply before paging and
return 403 without review access. The web adds the Evaluation and Score
columns, the filter, the reviews CSV export (`/api/queue/reviews/export.csv`)
and honours `/projects?challenge=:id`; `/queue/reviews` redirects to
`/projects`.

## Winner publication (H46, #1010)

Challenge winners stay private until revealed. `GET|PUT
/api/challenges/:id/winners/publication` read or schedule `{publishAt,publishedAt}`
and `POST /api/challenges/:id/winners/publish` reveals them now (idempotent).
Sponsor representatives record winners and may read the schedule, but only staff
(`sponsors:manage`, `queue:admin` or `challenges:manage`) schedule or publish.
The scheduled reveal runs in the existing 15 s visibility tick
(`challenges/visibility-publisher.ts` calling `winner-publication.ts`) using the
SQL clock. Before reveal, public challenge feed/detail, and the native gallery
omit winners; after reveal gallery badges omit repo fields. The place is only for whoever chooses
the winners: no public web or mobile screen tells it, not even by the order. The TV screens
never show winners. Reveal emits one public `DATA_CHANGED` after commit;
private winner edits never trigger public invalidation (`lib/sse-routing.ts`).
A winner may be a project entered in any challenge of the same queue group.
Regression coverage: `test/challenges/winner-publication.test.ts`.

## Project form exports and video presentation (H16/H54)

The organizer creates all questions, choices, required flags and sections in the
existing dynamic form editor. Saving preserves that definition exactly; no
external reporting template, special answer keys or mandatory questions are
injected. Event-specific requirements belong in the event's form definition.

Organizers with `exports:run` download `/api/exports/projects.csv` from Projects.
The CSV includes project metadata, one column per configured question, challenge
selections and separate first/last/email columns for the active submitter and
additional members. Drafts use the current form. Submitted answers use their
immutable form version, and deleted historical questions retain a column so
submitted data is not lost. Choice answers use the form version's display labels.
Fixture projects and anonymized members are excluded. Downloads are audited,
private/no-store and neutralize spreadsheet formulas. Gallery audience settings
still control access to the exported post-event project URLs.

Any project text question can be marked **YouTube video** in the editor's options;
the persisted `project_video` property controls validation and presentation,
independently of the question key or label. Supported HTTPS links include watch,
shorts, embed and youtu.be with an eleven-character video ID. Drafts may remain
incomplete; submission validates only the questions and video fields configured
in the form. The web editor and gallery show a video preview, load a
privacy-enhanced embed on activation, and retain a direct YouTube link.
Gallery answers preserve authored section order, hide empty optional answers,
render descriptions as Markdown and display images in an adaptive media grid.

A project URL text question can also be marked **Judging panel link** (`judging_link: true`);
its answer appears beside the repository and demo links as an action in the judging panel.

## One participant project workspace

Participants open one record in reading mode and use **Edit project** to edit the
same questions. Empty new drafts start in editing
mode. **View project** saves pending answers before returning to the shared reading
presentation. Team and challenge actions are available while editing. The gallery
uses the same `ProjectAnswers` renderer, and an active member's edit action opens
this workspace directly. The judging presentation panel can expand the same answers,
media and files without leaving its timer or review. Project loading errors stay
visible with retry rather than silently replacing the project with empty content.

`library` questions use [question-owned catalogues](./form-libraries.md): proposal
and curation belong to the field, not to event-level Libraries. Their answers and
CSV exports are arrays of human-readable names, with no count limit.

Project editor fields validate on blur, including phone normalization, required
consent and configured text/number/selection constraints. Inline errors use the
same validator as applications and staff response editing
(`apps/api/src/lib/form-validation.ts`, which has no workflow or worker imports). Submission repeats
validation and focuses the first invalid field; incomplete drafts still autosave.

The management list (`/projects`) presents CSV export as a secondary header
action beside project creation. Export remains gated by `exports:run`,
independently of the ability to create projects.

## Unified inspection and administration (H18–H21)

Gallery, a participant's own record and staff inspection use `ProjectOverview`
for authored answers, team, challenges and queue state. Its header shows the first image as a mark (or an event-colored fallback) and uses the same ambient backdrop as company records. A record title is the page
heading; the shared navigation links My projects, Gallery and Manage projects
according to access. Staff records open in reading mode, including drafts; editing
is an explicit action. A new empty participant draft still starts in the editor.
Returning to reading waits for answer persistence. An incomplete staff record
shows its missing/invalid questions alongside the normal overview.

A project that staff returned to its team stays editable after the normal
deadline. A submitted team's working changes remain private until
resubmission; the workspace says when changes are not yet submitted and offers
Update submission. Staff corrections instead append a new authoritative admin
version. Previous participant and administrative snapshots are never rewritten.

Create project in management creates on behalf of selected people, never adds
the operator implicitly, and collects challenge choices and dynamic answers.
The interface requires at least one selected member and links their existing
projects so staff can inspect one before creating another; multiple projects
per person remain supported. Staff may leave questions
incomplete for later correction; uploads are added after the project exists.
The API validates provided answers and library values transactionally with the
roster, description, challenge enrollment and submission snapshot.

An explicit staff challenge enrollment appends even a draft to an existing queue,
including after participant editing closes. A draft remains ineligible to be
called until submitted. Repeat enrollment does not duplicate an active entry;
withdrawal still records history and compacts the queue.

### Access boundaries

| Viewer | Gallery list | Project inspection | Editing |
| --- | --- | --- | --- |
| Anonymous visitor | Opening time, public audience, configured draft visibility | Publicly visible records and submitted snapshot | Never |
| Admitted attendee | Opening time and attendee/public audience | Own team always; other records follow visibility | Active team within window, unlocked or explicitly reopened |
| Project reader | May preview gallery before opening | All records in their fixture boundary | Never without edit capability |
| Project editor | Same preview access | All records, independently of participant windows | Audited staff corrections |
| Assigned judge / sponsor | Normal gallery audience rules | Only projects entered in their enterprise's challenges, before or after queue generation | Never without edit capability |

`canInspect` is computed from the exact server-side project scope, so a public
record never links a judge to an unrelated enterprise's management record.
Scoped readers see the last submitted answers, not a teammate's unpublished
working changes. File authorization uses the same scope, including before the
public gallery opens. A judge-panel capability alone grants no global project
read access. Test fixtures remain isolated from real records.

Gallery records omit hidden challenges even for a team preview; personal and
authorized management inspection retain their intended challenge lineup. Public
readers see consented active members only. Team file access accepts both their
working-copy and submitted-gallery attachments, while nonmembers remain limited
to the submitted projection.

## Project surfaces

Editing is one column (`FormColumns`, shared with the application form): name, the
organizer's sections, team, then challenges. On desktop an index beside it marks
what each section still needs; `DraftSubmitBar` keeps save and submit in view.

Reading opens with the photos, then the answers by section: a list answer reads
as chips and a video as its player. The side column (first on a phone) holds the
project's state, team, challenges and links; an answer that
is only a link appears there and not among the answers. Authored sections keep their
configured order and descriptions; unanswered optional fields show nothing.

`ProjectStatus` shows the state to the team and staff: the mascot building for a
draft, with the required answers done, or sailing for a shipped project, with the
date. The drawing plays once on load and for as long as a mouse stays on it.

`MyQueue` (H38) shows the team its turns from `GET /api/queue/me`, live, with the same
steps and words as the app (`@hackos/shared/queue-ladder`). The most urgent turn takes
the place of the project's state, with a drawing per step (`queueWaiting` to `queueDone`
in `EmptyArt`, animated like the project's own) and what to do; once the team is called, the room is the headline.
Below it, "My queue" lists each queue with its position, estimated wait and possible
rooms. Home lists the same waiting queues under "For you". Staff and judges read the
queue place next to each challenge instead (`PresentationStatus`), without an estimate.

Staff creation groups fields and team in two columns in an expanded side panel.
Both creation panels have an explicit cancel action and keep closing disabled
during creation. The management table keeps the content canvas and
shows the same draft/submitted states as project records. Gallery cards link
the project name, show actual cover images and team names, and disclose the
complete challenge list only when it exceeds the visible preview.

The project record's top is the T2 record header (`ProjectRecordHeader` in
`components/projects/project-overview.tsx`, H18): the way back and the name
on the title row, over `HeroBackdrop`: the first gallery image blurred,
else the blue wash. Person and company pages use the same anatomy with the
photo or logo (`components/common/hero-backdrop.tsx`). The header stays on
screen while the page scrolls, except on company pages, whose header also holds
the company's data.

Deletion is available from the record to staff with `projects:edit`, or to a sole
active participant member while the API permits editing or submission withdrawal.
It uses the existing audited DELETE endpoints; the server retains its phase,
lock and membership checks. A destructive confirmation names the project and
explains removal of answers, files, roster, queues and judging data. A rejected
deletion keeps the dialog open with its error. Team removal and leaving likewise
identify the affected person/project in their confirmations; a sole member sees
deletion instead of an impossible leave action.

## Editions (multi-edition)

- Enterprises, challenges and repos belong to one edition (`event_key`); lists, "my projects", the gallery, sponsor lists, stand tags and judges are scoped to the viewed edition (`X-Edition`, default current). Enterprise names are unique per edition (`enterprises_edition_name_key`); enterprises are never recurrent or cloned.
- By-id reads (`/api/public/projects/:id`, a project, a challenge) derive the edition from the row and return `edition: { eventKey, name }`, so shared links keep working from any viewed edition.
- Gallery opening, audience and draft visibility in event settings govern the current edition only. Submitted, non-hidden projects of a closed, non-current edition are public.
- Projects of a closed edition are read-only: member/staff edits answer 409 `edition_closed`; `canEdit`/`canSubmit`/`canWithdraw` are false.
- Project limits (team size, GitHub required) read event settings, which apply to the current edition.
- GitHub: webhook and `/api/me/github*` are global; activity and the TV ranking follow the repos of the viewed edition. Content reports follow their repo or the reporter's diary entry of the viewed edition.
- Stand tags: `code` stays globally unique. A tag whose company belongs to a previous edition can be re-added to a company of the current edition (audited as `stand_tag.reassigned`); a tag held by a company of an edition that is not closed is a 409. Scanning a code of a closed edition answers 409 `edition_closed` and writes nothing.
