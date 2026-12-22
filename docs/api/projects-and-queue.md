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
Contextual queue guards resolve the chain `room → room_queue_groups →
queue_groups.enterprise_id → enterprise_judge_links`. People are managed on the
enterprise (sponsors module); the queue module has no room-scoped judge routes.

Text answers and private judging notes use short-lived, database-clock editing
leases (`judging_field_leases`) scoped to the queue entry and field. The live
panel acquires a lease on focus, refreshes it while that field remains active,
and releases it on blur, an explicit save, or session exit; PostgreSQL expires
abandoned leases after inactivity. The review save transaction verifies the
lease owner before changing a text field, so the browser's read-only state is
not the concurrency boundary. Numeric and choice answers retain the existing
field-level merge behavior.

The web panel (`apps/web/src/app/(app)/judging/review-form.tsx`) mounts one form per queue entry.
Leaving an entry — switching teams or navigating elsewhere in the app — makes one save
attempt for edits still in the 800 ms autosave window or held after a failed
save; a field leased by another judge rejects it with an error toast rather
than retrying. Responses requested for a previous entry are dropped. A failed
autosave stays visible with a retry action and pauses autosave until a save
succeeds; while edits cannot be saved (failed save, conflict, offline),
switching teams asks for confirmation, and leaving with any unsaved edits
triggers the shared unsaved-changes guard (#1014).

## helpdesk (H61–H67)

Help desk: helper profiles (`/api/me/helper-profile`, projected from the
public profile so the bio is shared), the self-service category catalog,
planned availability, browsing helpers, help requests with H65 routing to
available present helpers (with admin-set opening hours for new requests), single-winner claims and organizer coverage under
`/api/helpdesk`. Full detail: [`help-desk.md`](../help-desk.md); client
contract: [`help-desk-contract.md`](../help-desk-contract.md).
