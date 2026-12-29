# Projects (H16-H21, H46, H60)

How a project goes from draft to gallery: its form, team, submission, who may read it, and how its
winners are published. Screens: [web](../web/screens.md#projects-gallery-and-challenges-h16-h21-h60) and [mobile](../mobile/projects.md).
Judging: [judging queues](./queue-groups.md). Repositories: [GitHub activity](../api/github-activity.md).

## Data

A project is one `repos` row from draft to submitted. `repo_id` is its id everywhere, also in the
queue and judging.

| Table | Holds |
|---|---|
| `submissions` | The team: one row for each invited, active or declined member |
| `project_challenges` | The challenges the team wants, before there is a queue |
| `project_form_versions` | Every version of the form |
| `project_submission_versions` | Each submission, never rewritten: answers, team, challenges and form version |

The gallery and the readers outside the team see the last submission, so changes that have not been
submitted stay private.

## Phases

| Setting (edition) | Means | Empty |
|---|---|---|
| `project_drafts_open_at` | Projects can be created and edited | the start of the hacking |
| `project_submissions_close_at` | Editing and submitting end together | the end of the hacking |
| `project_draft_visibility` | Who sees drafts: the team, attendees or everyone | |
| `project_gallery_opens_at` | The gallery opens | closed |
| `project_gallery_audience` | Staff, attendees or everyone | |

PostgreSQL compares them with `now()`; the clock of the API never authorises anything.
`projects/policy.ts` holds every decision about phases, readers and the gallery.

The rules of participation (team size, GitHub required) and the form are in `/projects/settings`, the gear
of Manage projects.

## Form and answers

Applications and projects share the definition of a form (`packages/shared/src/forms.ts`) and its
validation. Only the questions the organisers create are required; the platform adds none.

A project question can also be marked as:

| Mark | Effect |
|---|---|
| `project_description` | It is the description of the project. Saving copies the answer into `repos.description`, which lists, cards and the gallery read. Without a mark, a text question with the key `description` |
| `project_video` | A YouTube link, checked on submission and shown as a player |
| `judging_link` | Its answer is a button on the judging desk |

- URLs are limited to 2048 characters and emails to 320, whatever the question says.
- `images` questions hold up to 10 photos. PNG, JPEG, WebP and PDF are recognised by their bytes, not by their
  name.
- Answers with a file hold its storage key. A key alone gives no access: the submission checks that it belongs
  to this project and question, and every read of the file checks the reader again.
- `library` questions use [catalogues of their own](./form-libraries.md).
- Deleting a project deletes its files, and removing an account deletes those the person uploaded (H54).

### Saving, submitting and withdrawing

`PUT /api/me/projects/:id/draft` sends `{responses, revision}`. The row is locked and an old revision answers
409, so nobody overwrites the newer answers of a teammate. Required questions are not checked when saving, only
when submitting.

| Action | Who | Rule |
|---|---|---|
| Submit | A member | Inside the window. Checks required answers, videos, files, team size and, with `project_github_required`, the repository (400 `project_github_required`) |
| Change a submitted project | Nobody | 409 `project_frozen`: it is the one the judges see. Leaving, deleting and withdrawing from a challenge still work |
| Withdraw the submission | A member | Inside the window. It becomes a draft and `submitted_at` is cleared, so the deadline still applies |
| Return it to the team (`POST /api/projects/:id/unlock`, with a reason) | `projects:edit` | Keeps `submitted_at`, so the team may submit after the deadline |
| Correct the answers (`PUT /api/repos/:id/draft`) | `projects:edit` | At any time. Adds an administrative version and is audited (H21, H53) |

## Team and challenges

- Members invite by email or by a contact of their event diary. The invitee needs an account and a place in the
  event. The limit is 10 invitations for each inviter every 10 minutes, and one a minute for each recipient.
- Accepting locks the project and checks the maximum size of the team.
- Mandatory challenges are added automatically and cannot be withdrawn (H17).
- A team does not see its hidden challenges, mandatory ones included, until they are revealed or it is told to come
  to present (H45). `revealedToTeamSql` (`queue/revealed.ts`) is the rule for projects, queues and the data export.
  Staff see all of them, and companies those they judge.
- Creating a project needs access to the event and an open window. `canCreate` in `GET /api/me/projects` says so,
  and clients only give a reason when the public dates prove it (`projectCreationHold`).
- Staff create projects for other people and are never added to the team. They may leave answers empty.

### Into the queue

A draft never enters the queue by itself. Submitted projects enter when the queue is generated, and a later
correction by staff goes to the end. When staff enrol a draft in a challenge whose queue exists, it takes a place
but is not called until it is submitted. `project_eligibility` decides who can be called: submitted, not excluded
and with a valid team size.

### When the team would like to present

The wish (H20) is `repos.presentation_timing_preference`: `no_preference`, `early`, `middle` or `late`. It is a
wish: [the draw](./queue-groups.md#the-draw) decides, and no text may say when a team **will** present before it.

People see hours. `queue/wish-hours.ts` works them out on every read, and the draw aims at the same ones:

| Question | Answer |
|---|---|
| Hours of a queue | From the start of the judging, the shared estimate for its teams and rooms (H39), split in three and rounded to five minutes |
| Which teams count | Every project in the challenge, drafts too while they can be submitted, because most teams submit at the end. Afterwards, only the submitted ones. A shared queue counts each once |
| In several challenges | The hours are those of the first presentation, in thirds of the challenge that ends first, so they are true however long the others are |
| Few teams | Under an hour (`SHORT_QUEUE_MINUTES`) there are only names. The wish can still be chosen |
| More teams than fit | The hours go past the configured end |
| No start time or no challenge | Only names |

| Who | When it can change |
|---|---|
| Any member | From `queue_settings.wish_opens_at` (Event settings, Dates and times), or from the creation when empty, until the project has a place in a queue. Also after submitting and after the editing closes |
| Staff | Until it has a place (H21) |

`wish_opens_at` must be before the start of the judging. Before it opens the API answers 409 `judging_wish_not_open`, and with a place 409 `judging_wish_closed`. Clearing the
queue opens it again. Only the team and staff receive it, never the gallery.

## Who can read a project

| Reader | Gallery | A project | Edits |
|---|---|---|---|
| Visitor | Once open, with public audience | Public ones, last submission | |
| Attendee | Once open, for attendees or everyone | Their own always, the others by visibility | Members, inside the window or when staff returned it |
| `projects:read` | At any time | All of them | |
| `projects:edit` | At any time | All of them | At any time, audited |
| Company representative or judge | As any attendee | Those entered in the challenges of their company, last submission | |

- `judge:panel` alone does not give access to every project.
- `canInspect` in a public answer is worked out from the real scope, so nobody gets a link to a record they cannot
  open.
- Public answers and files are `no-store`, so a closed gallery or a withdrawn consent takes effect at once.
- Test accounts and real ones never see each other's projects.

### Names and photos

A member's name and photo in the gallery follow their public profile (#934): the name when the profile is shared, the
surname with `show_surname` and the photo with `show_photo`. There is no separate consent for the gallery. The rule is in
`apps/api/src/lib/shared-identity.ts`. A member without a public profile has a null name for every reader without work
on the project. The team, its judges and staff see every name.

Hidden challenges are left out of the gallery, also for the team.

## Unified inspection and administration (H18–H21)

Manage projects reads `GET /api/repos` one page at a time, with search, filters, sort and counts on the server. Without
`limit` it returns every project: published mobile builds expect that.

Whoever can read evaluations (`queue:admin`, and representatives for their company) also gets `evaluation` for each
project: how many there are, the best score, who judged and the entry to open. The filter and the sorts by evaluation
answer 403 to the rest. `/queue/reviews` redirects to this list.

Deleting a project removes its answers, files, team, places in the queue and evaluations. Staff with `projects:edit` can do
it, or a member who is alone in the team while the window allows editing or withdrawing.

`GET /api/exports/projects.csv` (`exports:run`) has a column for each question and for each member. Submitted answers use the
version of the form they were written with, so a deleted question keeps its column. It leaves out test and anonymised
accounts, is audited, and spreadsheet formulas are neutralised (H54).

## Winners (H46, #1010)

A winner is private until it is published. Any project of the same queue can win a challenge.

| Action | Who |
|---|---|
| Choose winners, read the schedule | Whoever manages the challenge, its company included |
| Schedule or publish (`/api/challenges/:id/winners/publication`, `/publish`) | `sponsors:manage`, `queue:admin` or `challenges:manage` |

- A scheduled publication runs within 15 seconds of its time.
- **The place is only for whoever chooses the winners.** No public screen says it, on web or mobile, not even by the
  order. The TV screens never show winners.
- Editing a private winner never tells the public screens anything. Publishing sends one notice without data.

## Editions

- Companies, challenges and projects belong to one edition. Lists use the edition being viewed; a project opened by its id
  uses its own, so shared links always work.
- A closed edition is read-only (409 `edition_closed`). Once it is not the current one, its submitted projects are public
  whatever its gallery said, and its drafts never are.

More in [editions](./editions.md).

Projects are only created in hackOS. `pnpm check:retired-auth` fails if the names of the old project import come back to the code (#1005).
