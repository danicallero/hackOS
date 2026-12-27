# API: projects, judging queue and help desk

Part of the [API reference](../api-reference.md).

## projects (H16–H21, H60)

A "project" is a `repos` row; "team" is the set of `submissions (repo_id,
user_id)` rows (`invited`/`active`/`declined`) — there is no `teams` table.
Challenge intent is stored in `project_challenges`; submitted answers are
immutable snapshots tied to a `project_form_versions` row. `GET /api/repos` accepts optional paging, `q`, `submission`, `challengeId`, `memberIds`, `evaluation` and `sort`/`dir`, and returns a per-project `evaluation` to callers with review access; see `docs/projects.md`. Public gallery,
uploads and winner publication are under `/api/public/projects` and
`/api/challenges/:id/winners/*`. Full
detail: [`projects.md`](../projects.md).

## github

GitHub App repo linking for projects (private repos included), the webhook
that records commit/PR activity, and the TV ranking. Full detail:
[`github-activity.md`](../github-activity.md).

## reports (H18)

Attendee reports of projects and public profiles, and the organizer inbox that
closes them. Full detail: [`content-reports.md`](../content-reports.md).

## queue (H29–H42)

The judging queue state machine's common path is `waiting → called → in_room →
presenting → completed/disqualified`. It also supports `returned_to_queue`,
`no_show`, `skipped`, and `cancelled`, plus re-entry branches. There is one queue
entry per repo per challenge and a hard
guarantee that a team is never called into two rooms while a member is
occupied elsewhere. Rooms, the auto-call pump tick, judge evaluation (1:1
with a queue entry), and the data behind the venue TV screens (manual mode
selection → default rooms) all
live here. Every queue action writes exactly one history row and emits
exactly one broadcast (`plan/07` invariant 5).

Judges are **enterprise-scoped**, not room-scoped. Every member of a company
judges it (H46); `enterprise_judges` only holds outside judges. The view
`enterprise_judge_links` (`enterprise_id`, `user_id`, `member`) is the union of
both and the only thing that decides who judges: a judge reaches every
challenge that enterprise authored and every room currently serving one.
Contextual queue guards resolve the chain `rooms.queue_group_id →
queue_groups.enterprise_id → enterprise_judge_links`. People are managed on the
enterprise (sponsors module); the queue module has no room-scoped judge routes.

### Evaluation sheets (H36, H44)

A team has one evaluation (`attempt_review`), made of the sheets in
`judging_sheets`. `scoring` says who fills them in; it is on the challenge, or on
the queue group when several challenges share a queue.

| `scoring` | Sheets |
|---|---|
| `each_judge` (default) | One per judge. The others' answers are returned only once your own sheet is complete |
| `room_scorer` | One per team, written by the room's scorer (`rooms.scorer_id`). The rest read it as it is saved and keep private notes. `POST /api/queue/rooms/:roomId/scorer` takes over |
| `none` | None: saving answers `409 judged_without_form` |

- **One writer per sheet**, so there are no field locks. `PATCH
  /api/queue/entries/:id/review` saves only the answers it carries and `null`
  clears one. Writing in the shared sheet without being its scorer answers
  `409 not_the_scorer`.
- **There is no submit.** A sheet is complete once every required and weighted
  question has an answer; a form with neither needs one answer or a note.
  Completing a sheet never ends the presentation.
- **Changing `scoring` only affects teams nobody has scored.** A team keeps the
  kind of sheet it already has.
- **Result.** `attempt_review` is recalculated from the complete sheets in the
  same transaction as every save: numbers are averaged, different choices are all
  kept, texts are joined. `status` is `submitted` when at least one sheet is
  complete.
- **Total.** Each weighted answer gives the share of its range times its weight;
  the total is out of 100. A sheet with a blank weighted answer has no total: a
  blank is never a zero. The rules are in `@hackos/shared/judging-scores`.
- **After judging starts** only the weights of a form can change. Every total is
  recalculated in the same transaction.
- An evaluation written by a release without sheets becomes a shared sheet the
  first time it is saved or recalculated.

The web panel (`apps/web/src/app/(app)/judging/review-form.tsx`) mounts one form per queue entry.
Leaving an entry — switching teams or navigating elsewhere in the app — makes one save
attempt for edits still in the 800 ms autosave window or held after a failed
save, and an error toast says when it could not be saved. Responses requested for a previous entry are dropped. A failed
autosave stays visible with a retry action and pauses autosave until a save
succeeds; while edits cannot be saved (failed save, conflict, offline),
switching teams asks for confirmation, and leaving with any unsaved edits
triggers the shared unsaved-changes guard (#1014).

`/queue/reviews/:entryId` shows every sheet beside the result. An organiser can correct
one sheet, or add their own if they have none.

## helpdesk (H61–H67)

Help desk: helper profiles (`/api/me/helper-profile`, projected from the
public profile so the bio is shared), the self-service category catalog,
planned availability, browsing helpers, help requests with H65 routing to
available present helpers (with admin-set opening hours for new requests), single-winner claims and organizer coverage under
`/api/helpdesk`. Full detail: [`help-desk.md`](../help-desk.md); client
contract: [`help-desk-contract.md`](../help-desk-contract.md).
