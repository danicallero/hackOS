# Queue groups (H46)

The grouping layer between an enterprise's challenges and the rooms/queues that
judge them. The current schema separates which enterprise a room belongs to
from which queue it serves.

> **Status: complete.** Rooms, queue reads, ordering, the room-assignment
> screen and the merge action all go through queue groups. An enterprise with
> more than one challenge can merge selected challenges into one or more shared
> queues from its judges tab; each challenge starts in a 1:1 group with its own
> editable queue name and behaves
> exactly as one-queue-per-challenge did until an explicit merge.
>
> **Room ownership is a separate decision from room serving.** A room's
> enterprise (`room_enterprises`) and a room's serving queue
> (`room_queue_groups`) used to be the same fact, read one way. They no longer
> are: an admin assigns a room to an enterprise once (Rooms admin page,
> `/queue/rooms`), and — only when that enterprise runs exactly one queue —
> the server wires the room to serve it automatically. An enterprise running
> several queues gets no automatic link; which of its pooled rooms serves
> which queue is decided per-queue from that queue's own page (Judging queues
> → a queue → Rooms), by admins and the enterprise's own reps alike. A room
> can be pooled into an enterprise while serving none of its queues — the
> enterprise may hold more rooms than it currently needs.

The Rooms admin page uses the room name and optional location as its human-facing
fields, both written per language (`name_i18n`, `location_i18n`; H29, H50). Every
read sends the plain text plus its translations and each surface shows its own
language with `resolveRoom`; "you're up" notifications name the room in each
recipient's language. The rules are in
[translations.md § Places](./translations.md#places). The numeric room id is only the stable internal identifier; rooms do not
carry a separate public slug. The room editor holds the
name, the location and the company, and one save sends them together:
`POST /api/queue/rooms` and `PATCH /api/queue/rooms/:roomId` take an optional
`enterpriseId` (`null` for none, left out to keep it) and write the room and its
company in one transaction, so neither is saved without the other. The editor
warns when changing the company stops the room serving its queue.

The room editor offers confirmed deletion. `DELETE /api/queue/rooms/:roomId`
is queue-admin-only, audited in the deletion transaction, and accepts an
idempotency key. It removes the room's enterprise/queue assignments and control
state, but returns a conflict if any queue entry or judging session references
the room; historical judging records are preserved. Successful deletion
invalidates the room and the previously served queue's read models.

## Why

A room used to judge exactly one challenge (`room_challenges`), and each
challenge had its own queue. The target model is that
rooms serve an **enterprise**, and each enterprise decides which of its
challenges share a judging queue and which get their own. Different subsets of
an enterprise's challenges may form different shared queues. A queue group is
that unit: one enterprise, 1..N of its challenges, one display name.

Putting the group between "challenge" and "room/queue" keeps
`queue_entries.challenge_id` — and therefore every per-challenge invariant,
including `UNIQUE(challenge_id, repo_id)` and H30's one-active-entry-per-repo
index — completely untouched. Grouping changes which `challenge_id`s feed a
room's queue and what that queue is called; it does not change what a queue
entry *is*.

## Tables

```
room_enterprises >── rooms ──< room_queue_groups >── queue_groups
(UNIQUE room_id)                (UNIQUE room_id)      │
      │                                                │
      └──────────────────< enterprises >───────────────┘
                                │
                    queue_group_challenges >── challenges
                       (challenge_id UNIQUE)
```

- **`queue_groups`** — `enterprise_id`, `display_name`, `created_by`,
  `max_in_waiting_area`, timestamps (with the standard `set_updated_at`
  trigger). `max_in_waiting_area` is the waiting room capacity: how many called
  teams wait at the door of each room serving the queue. It starts at 2, and 0
  means nobody is called automatically. See "Waiting room capacity" below.
- **`queue_group_challenges`** — `(queue_group_id, challenge_id)`, primary key
  on the pair, **`UNIQUE` on `challenge_id` alone**. That unique is the hard
  invariant: a challenge belongs to at most one group, ever — either its own
  1:1 group or a shared one, never both. `ON DELETE CASCADE` on both FKs, so
  deleting a group releases its challenges and deleting a challenge leaves no
  orphan membership. `queue_group_challenges_drop_empty_group` then deletes
  the group once its last membership is gone, so deleting a challenge also
  removes the queue only it fed.
- **`room_enterprises`** — `room_id` (PK), `enterprise_id`,
  `assigned_at`, `assigned_by`. A room belongs to at most one enterprise at a
  time. This is the room-pool/ownership fact, set from the Rooms admin page
  (admin-only) and independent of whether the room is currently serving any
  of that enterprise's queues.
- **`room_queue_groups`** — `(room_id, queue_group_id)`, `assigned_at`,
  `assigned_by`, optional `max_in_waiting_area`, and `UNIQUE` on `room_id`.
  `max_in_waiting_area` is this room's own waiting room capacity; `NULL` uses
  the queue's. A room serves at most one group at
  a time. It must belong to the enterprise the room is pooled into
  (`room_enterprises`) — enforced by the `room_queue_groups_enterprise_guard`
  constraint trigger. A room
  with no row here is pooled but not currently serving anything, or not
  pooled at all.

### Waiting room capacity

The capacity a room applies is its own, or its queue's when it has none (H29,
H46). `queue/waiting-capacity.ts` holds that expression and the only two
functions that write it; the pump, calls by hand, the desk and the queue page
all read it from there.

| Change | Where | Effect |
|---|---|---|
| The queue's | `PATCH /api/queue/groups/:queueGroupId` | rooms with their own value keep it |
| A challenge's | `PATCH /api/challenges/:id` | changes its queue's; refused with 409 `queue_capacity_shared` when other challenges share the queue |
| A room's | `PATCH /api/queue/rooms/:roomId/state` | only that room's; `null` returns it to the queue's |

- A room's is changed by whoever may change its queue's: `queue:admin`,
  `sponsors:manage` or a representative of the company that owns the queue. The
  route checks the queue the room serves (`authorizeRoomCapacity`), again with
  the room locked, so a room that moves to another company meanwhile answers 409.
  Only `queue:admin` gets that far with a room that serves no queue.
- A queue with a single room has one value: changing the room's changes the
  queue's, and changing the queue's clears the room's.
- Merging keeps the highest value of the merged queues; splitting gives every
  queue the shared one.
- A room loses its own value when it moves to another queue. The trigger
  `room_queue_groups_clear_waiting_capacity` does it, whoever moves the room.
- Restoring a challenge version skips the capacity while its queue is shared.

`challenges.max_in_waiting_area` and `room_queue_state.max_in_waiting_area` are
no longer read. They stay for the release that may have to be rolled back to:
two triggers copy to the queue what that release saves in them (#2045).

## Invariants enforced in the database

1. **A group never spans enterprises.** Every member challenge's owning
   enterprise (`challenges.author → sponsors.enterprise_id`) must equal
   `queue_groups.enterprise_id`. A plain FK cannot express that cross-table
   equality, so it is a deferrable `CONSTRAINT TRIGGER`
   (`queue_group_enterprise_guard`) on inserts/updates of
   `queue_group_challenges` and on `queue_groups.enterprise_id` updates. It
   raises `check_violation` (SQLSTATE `23514`).

   Constraint triggers rather than `BEFORE` row triggers on purpose: a group
   and its first member row are legitimately written by a single statement
   (the backfill below), which a `BEFORE` trigger's snapshot would not see.

   Re-pointing `challenges.author` at a sponsor of another enterprise would
   break the same invariant from the other side; there is no product surface
   for that today, so it is deliberately not guarded.

2. **Managed challenge creation gives every challenge one group.**
   `challenges_default_queue_group` (`AFTER INSERT ON challenges`) creates a
   1:1 group for each new challenge, with `display_name` defaulting to the
   challenge title. The membership row is `ON DELETE CASCADE`, so a direct
   group deletion, an interrupted reset, or hand-written legacy SQL can leave
   an ungrouped challenge. Those malformed rows are not silently treated as a
   real queue: marker-aware reads omit them and queue mutations fail closed;
   release checks must repair them before serving traffic.

With a valid membership row, nothing is merged automatically: today's
per-challenge queue behavior is exactly what N separate 1:1 groups describe.
Merging challenges into a shared group is an explicit admin action — see
"Merging" below.

## Backfill

The migration ends with a single CTE statement that gives every pre-existing
challenge its 1:1 group, delimited by
`-- >>> backfill:queue_groups_1to1` markers because
`apps/api/test/queue/queue-groups.test.ts` runs that exact SQL against seeded
rows. One statement, not two: the group ids come from the identity sequence up
front (`nextval` + `OVERRIDING SYSTEM VALUE`) so each new group can be carried
back to the challenge that caused it. Matching groups back by
`(enterprise_id, display_name)` would silently collapse two same-titled
challenges of one enterprise into one group.

The statement skips challenges that already have a membership row, so it is
safe to re-run.

## How the group is read

Every query that used to read `room_challenges.challenge_id` now takes two
hops. The shared SQL fragments and helpers live in
`apps/api/src/modules/queue/groups.ts`:

| Helper | Answers |
|---|---|
| `ROOM_CHALLENGE_IDS_SQL` / `roomChallengeIds` | which challenges a room can call from |
| `CHALLENGE_ROOM_IDS_SQL` | which rooms serve a challenge's queue |
| `GROUP_SIBLING_CHALLENGE_IDS_SQL` | which challenges share a challenge's queue (includes itself only when the challenge has a group) |
| `queueGroupEnterpriseId` | which enterprise a queue group belongs to |

Consumers: `queue/reads.ts`, `queue/rooms.routes.ts`, `queue/entries.routes.ts`,
`queue/notify.ts`, `queue/transitions.ts`, `queue/rooms.ts`,
`queue/contextual-access.ts` and
`challenges/service.ts`.

### Topology invalidation

Queue-group topology is also the participant read-model boundary. Merge, split,
group edits, and room serving changes capture the old and new group/challenge
membership while their transaction is open; room-serving replacements lock the
current target links (including a clear-to-zero replacement) before taking
those snapshots. Only after commit do they publish the affected `queueGroup`
events and schedule participant invalidations. The delayed worker uses the
current membership when it runs, so a group id carried by an older job may
safely be stale or deleted without dropping a valid refresh for the challenge's
surviving group. Calls and pre-call warnings remain immediate events and are
not folded into this debounce path.

### Ordering

`queue_entries.position` is now scoped to the **queue group**, not the
challenge (`queue/ordering.ts`): a shared queue is one ordering key space, so
`nextTopPosition`/`nextBottomPosition`/`compactQueueGroupPositions` take their
min/max across every challenge in the group. Callers still pass a
`challengeId` — that is what a queue entry carries — and the group is resolved
from it. For a 1:1 group the bounds select exactly the rows the per-challenge
bounds did, so ordering is unchanged. A team queued for several challenges of
the group moves with all its waiting entries.

That column is only the ordering key. The **position people see** is
`queuePositionsSql` (`queue/positions.ts`), read by every endpoint, export and
Live Activity: 1 is the next team to enter. Teams already `called` come first,
in call order, then the waiting ones; a team `in_room` or `presenting` is inside
and has no number. Calling the next team therefore changes no number, and each
team that enters moves everyone up one. The count covers the whole group, so with
several rooms a team alone at one door can be number 2. `move-to` takes this same
number, and cannot place a team ahead of the called ones
(`firstWaitingPosition`). A team sent back from the room goes last at the
door. Pausing the room returns its door to the top of the queue, in the same order.

The next call takes the waiting team with the lowest number and passes over only
those that cannot be called now (H30: a member busy elsewhere, or an ineligible
project). A team that is resting between rooms is passed over too
([below](#rest-between-rooms)). A no-show costs the team its place, because it is sent to the end, and
`call_count` records it for a manual disqualification (H34); it does not affect the
call order. A team that staff move up afterwards, or that a pause returns to the
top, is therefore called at the number it shows.

To call a team earlier, move it: nothing else changes the call order.

The estimate is the time until the **call**, so it counts only the teams still to
be called (`call_rank`), not the ones at the door. Every surface uses the same formula, which knows the
rooms that serve the group, their capacity and the teams inside (see
[background workers](./background-workers.md#shared-track-timing-and-eta-h32h38h39)).

`@hackos/shared/queue-ladder` writes it for every participant and staff screen: "~24 min, around
17:40", in the event's time zone and rounded to five minutes. Past three hours the length is "More
than 3 h" and only the time tells two queues apart. Under five minutes, a day away or with no
estimate there is no time of day. The server sends a new estimate only when the queue moves, so each
read notes when it arrived (`withReadAt`) and the screen counts the minutes down from there without
asking again. A wait of 0 reads "Very soon": a door has a free place for that team, or gets one as
soon as the team inside finishes. With several places free, several teams read it at once. When they run out and no call has come, the estimate disappears until the next read:
the queue is late and nothing says by how much. After the start time with no room open yet, the
first teams also read "Very soon": they are the first to be called when one opens. TV screens and Live Activities do not show the time
of day.

### The draw

Generating queues draws the places (H29). `packages/shared/src/queue-draw.ts` is the
calculation, without a database; `queue/draw.ts` reads, draws and writes.

| Question | Answer |
|---|---|
| Which queues | all of them together with `enqueue-all`; generating one queue draws only that one and counts the places the others already have |
| Who gets a place | teams without one. A team that is waiting, called or judged never moves, and later teams go after the ones already there |
| Never | the same people in two rooms at once: each queue is played as it will be called (H30), counting people shared between projects |
| What it looks for, in order | the [rest between rooms](#rest-between-rooms); no wait of more than about an hour between two presentations of the same people; the time each team asked for |
| Chance | a random 128-bit seed. It shuffles the teams and gives each one the luck that decides a contested time. Neither the id nor the submission date counts |
| The hours of a wish | the ones the team saw when it chose ([projects](./projects.md#when-the-team-would-like-to-present)), measured on its first presentation. A shared queue counts it once |
| Delays | it prefers places that still meet the wish when rooms run from 15% faster to 30% slower |
| When not everything fits | it keeps the best result it found and reports how many teams have little rest or a long wait |

The search is bounded, so it always ends. It runs without locks. Then it locks the
projects and the queue groups, lowest id first, and checks that nothing it read has
changed. If something has, it draws again, up to three times, and then answers 409.

Each draw is one `audit_log` entry (`queue_draw`) with its seed, version, data,
order and figures, and the same seed and data give the same places. Bump
`DRAW_VERSION` when that stops being true.

`POST /api/queue/draw/redo` draws every place again. It needs `queue:admin` and the
`drawId` on screen: 409 `queue_draw_replaced` when there is a newer draw, and 409
`queue_draw_started` from the first call on, even if that team went back to the queue.
`GET /api/queue/draw` returns the last draw. When the rooms or the times of a queue have
changed since, `outdated` is true and the figures are worked out again: the same places,
the rooms of now and the hours each team chose. The stored draw stays as it was. From the
first call on the figures are those of the draw, because the places can no longer change.

### Rooms each queue needs

The same answer has `plan`, before and after the draw and until the first call
(`queue/queue-plan.ts`). It uses the estimate of the judging desk (H39), so it follows
every change of rooms or times. It only warns: queues can always be generated. The web
does not read it: the **Judging queues** tab works out the same from [the plan](#the-plan).

| Question | Answer |
|---|---|
| Which teams count | the ones in the queue, the submitted projects without a place, and the drafts while they can still be submitted |
| A queue without rooms | `rooms` is 0 and its time is that of one room; `freeRooms` are the rooms of its company that serve no queue |
| Ends after the judging end set in the event times | `endsLate`, with `roomsNeeded` to end in time, or null when not even one turn fits |
| Which one holds everything up | `last`: the queue that ends over 30 minutes after all the others, with the rooms to end with the next one. With a mandatory challenge it is often not the mandatory one |

`pnpm --filter @hackos/api exec tsx scripts/simulate-queue-draw.ts 1000` compares the
draw with a plain shuffle and with the order used before it, and checks that the
chances are even. It includes events where everybody presents to one mandatory challenge
and few teams to the others. Run it when you change a weight.

### The plan

The **Judging queues** tab (`apps/web/src/app/(app)/queue/plan`) works in the browser from
`GET /api/queue/planner` (`queue/planner.ts`). `hasPlan` says when what is on screen differs
from the event, which is what shows the bar to apply or discard. The menu of each queue sends
only ids, so it never writes a planned value. Without `queue:admin` the tab is
`queues-panel.tsx` and does not ask for the planner. What it assumes is in
[queue-operator.md](queue-operator.md#how-it-is-worked-out).

| File in `packages/shared/src` | What it gives |
|---|---|
| `judging-plan.ts` | End and rooms of each queue, with the estimate of the judging desk |
| `judging-spread.ts` | Teams of each queue in one possible spread of the projects |
| `judging-day.ts` | Usual end, bad day and teams at the doors, played in a web worker so that it never loads the API |

The invented days call teams in any order instead of running the draw: the draw spares
teams long waits, but the queues end at the same time.

`POST /api/queue/planner/apply` (`queue/planner-apply.ts`) writes a plan in one
transaction, through the same functions as the single changes: rooms and their company,
places at the door, times and new rooms. Each change says what the organiser saw. If the
event has another value it answers 409 `judging_plan_changed`, or
`judging_plan_room_busy` when a room has a team, and writes nothing.

### When teams see their places

Queues, rooms and the draw can be prepared days ahead: teams see nothing of them until the judging
starts (H29, H38, H41). `places.ts` is the only place that decides it, and every read that reaches a
team or a public screen asks there:

- With a start (`queue_settings.schedule_start_at`), places are shown from that moment. Moving it
  later hides them again.
- Without a start, they are shown from the first call of a real team, because the pump may call at
  any time. Clearing the queue afterwards hides them again.
- A team that is called always sees its own call and room, and is notified. Its other queues and the
  other teams stay hidden.
- Review accounts (H54), other editions and a closed edition are never hidden.

Hidden means not sent. `GET /api/queue/me` answers `hidden: { startsAt }` with no position, estimate,
total or rooms, and the project reads answer a null position. `/api/tv/rooms` leaves out every room
with nobody called or inside, and the upcoming teams of the rest. Pre-call warnings wait too. Staff
reads are never cut, also for staff who take part, except on their own participant screens. Entry ids
follow the project, not the drawn order.

Until then a project's challenges are plain rows, on web and mobile: no icon and no "in queue" on
each one, only one note under the list with the day and the hour (`hiddenPlacesText`).

The start is a moment and not an event, so `pumpTick` compares the state with the last one it
announced and queues one `queue-places-reveal` job when it changes. Open screens refresh within a
pump tick, told in batches so that phones do not all ask in the same second.

### Rest between rooms

After a presentation is completed, its team rests before any room calls it
(H30). `queue/rest.ts` is the only place that decides who rests: the pump, call
next, manual calls and every queue read use it.

| Question | Answer |
|---|---|
| How long | `queue_settings.handoff_buffer_minutes`, 5 by default, 0 for no rest |
| From when | `completed_at` of the last completed presentation, whether a judge completes it or submits the evaluation |
| What does not count | a no-show, a disqualification, a cancellation, or a team sent back or put in the queue again |
| Who rests | the team, and any other team that shares a member with it, in any queue |
| Automatic calls | pass over the team, which keeps its place, and call the next one |
| Everyone is resting | nobody is called; the pump looks every 5 seconds, so the first team to finish its rest is called within that time |
| Calls by hand | answer 409 `team_resting` with who rests and the minutes left; `restConfirmed: true` calls anyway, and the history records the minutes skipped |
| Estimates | never earlier than the end of the rest; the pre-call warning waits for it too |

A manual call without `restConfirmed` goes through: the previous release does not
send it and could not confirm.

### Call once

A repo that applied to several of a group's challenges still has one
`queue_entries` row per challenge, but it is **one line item**: both
`callNextForRoom` and the room's waiting-queue read drop a repo's sibling
entries once any of them is called, in a room, or completed within the same
group. The filter can never match for a 1:1 group, so today's queue and
candidate ordering are byte-identical.

Every queue-facing read surface uses the queue group's `display_name` as the
queue label. The participant `GET /api/queue/me` projection collapses a
project to one current row per queue group: a shared queue is one row, never
one row per member challenge, while separate queues remain separate rows.
Reviews use the same one-row-per-queue rule and additionally return the
complete list of member challenges that project applied to, so the queue name
and application context are both visible without duplicating the review.
`GET /api/queue/reviews` returns every row without `limit`; with `limit` (1-200)
and `offset` it returns one page ordered by queue name, project and entry, plus
`total` for the filtered set and `counts` (`submitted`, `draft`, `none`) for the
rows matching every filter except `status`. Filters are `queueGroupId`,
`challengeId`, `roomId`, `judgeId`, `status` and `q` (accent-insensitive words
over queue, challenges, project, room and judges); `sort` takes comma-separated
`key:asc|desc` terms (`challenge`, `room`, `project`, `status`, `nota`).
`GET /api/queue/reviews/facets` lists the queues, challenges, rooms and judges
available as filter choices inside the caller's scope. The CSV export is never
paged and honours the same filters and `sort`. The web does not list these
rows itself: the projects table shows the per-project aggregate
(`docs/projects.md`) and links to `/queue/reviews/:entryId` (H46).

### Room assignment

Two separate route pairs now cover what one used to:

- **`POST`/`DELETE /api/queue/rooms/:roomId/enterprise`** (or `enterpriseId`
  when creating or editing the room, with the same rules) — pools a room into
  an enterprise (`room_enterprises`), or takes it out. Global-admin only
  (`queue:admin`); a sponsor rep manages their queue's challenges and judges
  but never which physical rooms belong to their company. Assigning also
  resolves the room's serving queue automatically: if the enterprise runs
  exactly one `queue_groups` row, the room is wired to serve it
  (`room_queue_groups`) in the same request; if it runs zero or several, no
  serving link is created (an existing one is cleared instead of left
  pointing at a queue outside the new enterprise). Unassigning clears both
  the pool membership and the serving link.
- **`PUT /api/queue/groups/:queueGroupId/rooms`** — points a *queue* at the
  rooms that serve it, chosen from `GET /api/enterprises/:id/assignable-rooms`
  (which now returns exactly the enterprise's pooled rooms, not "unassigned
  rooms"). Same grant as the judge roster
  (`assertCanManageEnterpriseJudging`: `queue:admin`, `sponsors:manage`, or a
  rep of the group's enterprise) — so an enterprise with several queues
  routes each of its pooled rooms to whichever queue it wants, including
  using only some of them, from here rather than from the Rooms admin page.

`GET /api/queue/groups` still lists the groups the caller may see/manage
queue-side (challenges, judges, criteria) — unrelated to who may *pool* a
room, which is admin-only regardless of caller.

## Merging

Merging is the only thing that produces a group with more than one challenge.
It lives in `queue/group-merge.ts` behind seven routes, all gated by the same
grant as the judge roster (`assertCanManageEnterpriseJudging`: `queue:admin`,
`sponsors:manage`, or a rep of the enterprise):

| Route | Does |
|---|---|
| `GET /api/enterprises/:id/queue-groups` | every queue the enterprise runs, with challenges, rooms, merged form and whether judging started |
| `POST /api/enterprises/:id/queue-groups/preview-merge` | the merged judging form these challenges would produce, writing nothing |
| `POST /api/enterprises/:id/queue-groups/merge` | performs the merge |
| `POST /api/enterprises/:id/queue-groups/:queueGroupId/split` | gives every member challenge its own 1:1 group back |
| `PATCH /api/queue/groups/:queueGroupId` | the admin's review: the shared name and the merged form |
| `POST /api/queue/groups/:queueGroupId/generate` | appends newly eligible projects for every member challenge, preserving existing active positions |
| `DELETE /api/queue/groups/:queueGroupId/entries` | clears waiting/called entries before the first evaluation while preserving the queue group and its configuration |

`GET /api/queue/groups` is the cross-enterprise version of the first row and
backs both the room-assignment picker and the all-queues management view: a
`queue:admin`/`sponsors:manage` caller gets every queue on the platform, a
sponsor representative only their own enterprises', anyone else none.

Queue generation is deliberately incremental, and new teams get their places by
[draw](#the-draw). It resolves each member
challenge's submitted projects (via `project_challenges`), appends only projects without an active entry,
and uses the queue ordering service for every insertion, so regenerating never
renumbers a team that is already waiting, called, or evaluated. Clearing a
queue cancels only waiting/called entries and records the clear action; a later
generation can restore entries cleared by that action at the end. Clearing is
refused after the first evaluation or while a team is in a judging room.

The merge itself, in one transaction:

1. **Locks every one of the enterprise's `queue_groups` rows, lowest id
   first.** Merge and split both move memberships between an enterprise's
   groups and renumber positions across them, so concurrent calls have to
   serialize; a fixed lock order means two overlapping merges cannot deadlock.
2. **Refuses a group spanning enterprises.** The database already refuses it
   (the database constraint trigger); the service check exists so the caller gets a
   400 instead of a `23514`.
3. **Locks affected queue entries, then refuses once judging has started** — a
   submitted `attempt_review` or a `completed` entry gives a 409. Merely being
   called or presenting does not freeze configuration. Review submission and
   manual completion take the same queue-group-then-entry lock order, so a
   structural edit cannot pass a stale check while the first evaluation is
   committing.
4. **Moves the memberships** onto the group of the lowest challenge id
   (arbitrary but stable, so a retry lands on the same group).
5. **Hands the absorbed groups' rooms over** before deleting them. The
   `room_queue_groups` FK is `ON DELETE CASCADE`, so skipping this would
   silently unassign those rooms.
6. **Compacts positions across the merged group** — each challenge numbered
   its own queue from 1, so merged rows collide until they are renumbered into
   the group's single key space.
7. **Stores the merged judging form** (below) and writes one `audit_log` row.

## The merged judging form

`queue_groups.judging_panel_criteria` holds a shared queue's single
form. `NULL` means "resolve the member challenge's own
`challenges.judging_panel_criteria`", which is every 1:1 group — so nothing
about a single-challenge enterprise's scoring changes.

`criteria-merge.ts` folds the member panels into it: a de-duplicating union in
author order, where two questions are the same question when their labels
match in **any** of `en`/`es`/`gl` after case/whitespace/accent/trailing-
punctuation normalization, or (for a question with no label) when their keys
match. Keys are preserved wherever possible, since `attempt_review.scores` is
keyed by them; only a key claimed by two genuinely different questions is
renamed (`nota` → `nota-2`). Nothing semantic is attempted — the admin's
review of the merged form, shown in the same side panel as the challenge
choice, is what catches near-misses, and the merge is refused after
the first evaluation is submitted precisely so no existing answer can be
orphaned by a rename.

Everything that reads a panel resolves through the group: `judging.ts`'s
answer validation, `reviews.ts`'s overview and detail, `exports.ts`'s CSV
columns, and `roomView`'s `challenge.judging_panel_criteria`, which is what
the web judging panel renders. A judge therefore fills exactly one form per
called team, whichever of the group's challenges that team applied to.

## Naming

`display_name` is trustworthy on its own. A solo group starts with its
challenge title, but is an independent queue label: renaming it never changes
the challenge and a later challenge rename does not overwrite it. Every read
surface reads `display_name` unconditionally (`QUEUE_GROUP_LABEL_SQL` in
`groups.ts`) — the room label, the reviews overview, the participant's "my
queue", the TV.

The TV clusters rooms by `queue_group_id` rather than challenge id, so several
rooms working one shared queue are a single card.

## Where this lives in the UI

Per `docs/DESIGN.md` §7 (additive capability-gated workspaces, no new
top-level areas) and §5 (sub-views are `UnderlineNav` views, not another nav item),
queue management is **not** a new destination. Queue operations (`/queue`,
During the event workspace) carries these `UnderlineNav` views, projections of one
thing:

- **Rooms** — the room-keyed cards that were already there: live queue,
  team search, per-entry actions.
- **Queues** — queue-group-keyed (`queues-panel.tsx`): every queue in the
  caller's scope with its name, challenges, serving rooms, progress and team
  lookup, plus the naming and shared-vs-per-challenge controls. **A queue no
  room serves is only reachable here**, which is why the room-keyed tab alone
  was not enough. Its Teams column reads evaluated out of total, the figure of
  the judging desk: both come from `queueTeamStatusesSql` (`progress.ts`), which
  counts each team of the queue once, at its furthest status. Withdrawn and
  disqualified teams stay in the total, a no-show is waiting again, and teams
  taken out by clearing the queue are not counted.
- **Plan** — `queue:admin` only: rooms, teams and times to try before
  [applying them](#the-plan).

The page keeps one `PageHeader` and one primary action ("Generate queues")
across both tabs (§4).

Naming and merging deliberately do **not** live on the enterprise profile: an
admin would have to know which enterprise to open first, and one destination
must not have two homes (§4).

Room → **enterprise** pooling lives on `/queue/rooms` (admin-only, `queue:admin`)
— a venue-planning decision, not a judging one. Room → **queue** linking
(routing an enterprise's pooled rooms to its specific queues, including
**unlinking** a room an enterprise would rather leave idle) stays queue-side,
on a queue's own page (Judging queues → a queue → Rooms), reachable by both
`queue:admin` and the enterprise's own reps.

## Presentation and preparation times

They belong to each challenge. A shared queue applies the shortest
`target_seconds_per_team` and the longest `preparation_seconds` of its
challenges, 8 and 2 minutes by default. `queue_group_timing()` holds that rule:
`GET /api/queue/groups` (`presentationSeconds`, `preparationSeconds`), the room
pace and the challenge all return its result, and the web only shows it. The
queue page edits them for a queue with one challenge; for a shared queue it
shows them and edits each challenge in its row.

## Queue generation and bulk work

Queue generation reads eligible project–challenge pairs in one batch. Pausing a
room and clearing a group batch entry updates and preserve one history and one
audit record per transition. Queue broadcast marker checks classify requested
groups together and fail each inconsistent graph closed.
