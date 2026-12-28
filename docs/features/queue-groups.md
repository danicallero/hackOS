# Judging queues (H29, H30, H39, H46)

The rules of the judging queues: which rooms serve them, how places are drawn and kept, how
many teams wait at each door, and what teams see. The screens that use them are in
[queue-operator.md](./queue-operator.md), the estimate of each wait in
[judging](../api/judging.md#shared-track-timing-and-eta-h32h38h39), and
the code in `apps/api/src/modules/queue/`.

## The model

A **queue group** is one judging queue: one company, one or more of its challenges and a name.
Rooms serve queue groups. `queue_entries` still has one row for each project and challenge, so
grouping changes which challenges feed a queue and never what an entry is.

```
rooms >── (queue_group_id, enterprise_id) ──< queue_groups
  │                                                │
  └────────────────< enterprises >─────────────────┘
                                                   │
                   queue_group_challenges >── challenges
                      (challenge_id UNIQUE)
```

| Rule | Held by |
|---|---|
| A challenge is in one group at most | `UNIQUE (challenge_id)` on `queue_group_challenges` |
| A group only has challenges of its own company | constraint trigger function `queue_group_enterprise_guard()` (SQLSTATE `23514`). It runs at the end of the statement because a group and its first challenge can be written together |
| A room only serves a queue of the company it is assigned to | foreign key `rooms_queue_group_fkey` over the pair, and `rooms_queue_needs_enterprise` |
| Every new challenge gets its own group, named after it | trigger `challenges_default_queue_group` |
| A group without challenges disappears | trigger `queue_group_challenges_drop_empty_group` |

A challenge without a group (hand-written SQL, an interrupted repair) is an error: reads leave
it out and queue mutations fail. Repair it before serving traffic.

The queue's name (`display_name`) is independent of the challenge title. Renaming one never
changes the other, and every surface shows the queue's.

## Rooms

A room belongs to a company (`rooms.enterprise_id`) and, separately, serves one of its queues
(`rooms.queue_group_id`). A company can have rooms that serve nothing.

| Decision | Who | Route |
|---|---|---|
| Which company a room belongs to | `queue:admin` | `POST` and `DELETE /api/queue/rooms/:roomId/enterprise`, or `enterpriseId` when creating or editing the room |
| Which rooms serve a queue | `queue:admin`, `sponsors:manage` or a representative of the company | `PUT /api/queue/groups/:queueGroupId/rooms`, chosen from the rooms of the company |

- Assigning a room to a company with exactly one queue also links the room to that queue. With
  none or several, the room is left without a queue.
- Taking a room out of its company also takes it off its queue.
- `POST /api/queue/rooms` and `PATCH /api/queue/rooms/:roomId` write the room and its company in
  one transaction. `enterpriseId: null` means none; leaving it out keeps the current one.
- `DELETE /api/queue/rooms/:roomId` answers a conflict when any queue entry or judging session
  refers to the room, so judging records are never lost.
- Names and locations are written per language
  ([translations](./translations.md#places)). Rooms have no public slug.

### Waiting room capacity

How many called teams wait at the door of each room (H29, H46). It is the room's own value, or
the queue's when the room has none. It starts at 2, and 0 means nobody is called automatically.
Read it from `waiting-capacity.ts`, which also holds the only two functions that write it.

| Change | Route | Effect |
|---|---|---|
| The queue's | `PATCH /api/queue/groups/:queueGroupId` | Rooms with their own value keep it |
| A challenge's | `PATCH /api/challenges/:id` | Changes its queue's. 409 `queue_capacity_shared` when other challenges share the queue |
| A room's | `PATCH /api/queue/rooms/:roomId/state` | Only that room's; `null` returns it to the queue's |

- Whoever may change the queue's may change the room's. The check is repeated with the room
  locked, so a room that moves to another company meanwhile answers 409. A room without a queue
  answers 409 `room_without_queue`.
- A queue with a single room has one value: changing either changes both.
- Merging keeps the highest value of the merged queues. Splitting gives every queue the shared one.
- A room loses its own value when it changes queue (trigger function `room_change_queue()`).
- Restoring a challenge version skips the capacity while its queue is shared.

## Ordering

`queue_entries.position` is a key, not what people see. It runs from 1 without gaps over the
`waiting` and `called` entries of a group, and every change renumbers them through
`ordering.ts`. A team queued for several challenges of the group moves with all its entries.

The **position people see** comes from `queuePositionsSql` (`positions.ts`), in every endpoint,
export and Live Activity:

- 1 is the next team to enter. `called` teams come first, in call order, then the waiting ones.
- A team in a room has no number.
- Calling a team changes no number. Each team that enters moves everyone up one.
- The count covers the whole group, so with several rooms a team alone at one door can be number 2.
- `move-to` takes this same number and cannot place a team ahead of the called ones.

The next call takes the waiting team with the lowest number. It passes over, without moving
them, teams with a member busy in another room (H30), teams that are
[resting](#rest-between-rooms) and ineligible projects. Moving a team is the only way to call it
earlier.

| Case | Place |
|---|---|
| No-show | The end of the queue. `call_count` records it for a manual disqualification (H34) and does not affect the order |
| Sent back from the room to the door | Last at the door |
| Paused room | Its called teams go back to the top of the queue, in the same order |
| **Move to top of queue** on a team at the door | Right behind the head of the queue, so the same team is not called straight back |

### How the wait is written

The estimate is the time until the **call**, so it counts the teams still to be called and not
those at the door. `@hackos/shared/queue-ladder` writes it for participants and staff: "~24 min,
around 17:40", in the event's time zone and rounded to five minutes.

| Case | Text |
|---|---|
| Over three hours | "More than 3 h", with the time of day |
| Under five minutes, a day away or no estimate | No time of day |
| 0 | "Very soon": a door has a free place for the team, or gets one when the team inside finishes. Several teams can read it at once |
| After the start with no room open | "Very soon" for the first teams |
| The minutes ran out and no call came | Nothing until the next read: the queue is late and nobody knows by how much |

The server sends an estimate only when the queue moves. Each read notes when it arrived
(`withReadAt`) and the screen counts down from there. TV screens and Live Activities show no time
of day.

## One call for each team

A project that entered several challenges of a group has one entry for each, and is called once.
Its other entries leave the queue when one is called, in a room or completed. Every queue read,
`GET /api/queue/me` and the list of evaluations show it as one row for each group. The list also
names every challenge the project entered.

## Generating and clearing

Generating adds the submitted projects that have no active entry and never moves a team already
waiting, called or judged. New teams get their places by draw.

Clearing cancels the waiting and called entries and keeps the queue and its settings. It is
refused after the first evaluation or with a team in a room. Generating again brings those
entries back at the end.

### The draw

`draw-engine.ts` is the calculation, without a database. `draw.ts` reads, draws and writes (H29).

| Question | Answer |
|---|---|
| Which queues | All together with `POST /api/queue/enqueue-all`. Generating one queue draws only that one and counts the places the others already have |
| Who gets a place | Teams without one. Later teams go after them |
| Never | The same people in two rooms at once, counting people shared between projects (H30) |
| What it looks for, in order | The [rest between rooms](#rest-between-rooms), no wait of more than about an hour between two presentations of the same people, and the time each team asked for |
| Chance | A random 128-bit seed shuffles the teams and decides a contested time. Neither the id nor the submission date counts |
| The hours of a wish | The ones the team saw when it chose ([projects](./projects.md#when-the-team-would-like-to-present)), measured on its first presentation. A shared queue counts it once |
| Delays | It prefers places that still meet the wish when rooms run 15% faster or 30% slower |
| When not everything fits | It keeps the best result found and reports how many teams have little rest or wait more than 90 minutes |

The search is bounded and runs without locks. Then it locks the projects and the queue groups,
lowest id first, and checks that nothing it read has changed. If something has, it draws again,
up to three times, and then answers 409 `queue_draw_changed`.

Each draw is one audit entry (`queue_draw`) with its seed, version, data, order and figures. The
same seed and data give the same places: bump `DRAW_VERSION` when that stops being true.

`POST /api/queue/draw/redo` draws every place again. It needs `queue:admin` and the `drawId` on
screen. It answers 409 `queue_draw_replaced` when there is a newer draw, and 409
`queue_draw_started` from the first call on, even if that team went back to the queue.

`GET /api/queue/draw` returns the last draw. If rooms or times changed after it, `outdated` is
true and the figures are worked out again for the same places. After the first call they are
those of the draw.

After changing a weight, run
`pnpm --filter @hackos/api exec tsx scripts/simulate-queue-draw.ts 1000`. It compares the draw
with a plain shuffle and checks that the chances are even.

### Rooms each queue needs

Until the first call, `GET /api/queue/draw` also has `plan` (`queue-plan.ts`), made with the same
estimate as the judging desk (H39). It warns and blocks nothing.

| Question | Answer |
|---|---|
| Which teams count | Those in the queue, the submitted projects without a place, and the drafts while they can still be submitted |
| A queue without rooms | `rooms` is 0 and its time is that of one room. `freeRooms` are the rooms of its company that serve no queue |
| Ends after the judging | `endsLate`, with `roomsNeeded` to end in time, or null when not even one turn fits |
| Which queue holds everything up | `last`: the one that ends over 30 minutes after all the others |

### The plan

The **Queues** tab (`apps/web/src/app/(app)/queue/plan`) plans in the browser from
`GET /api/queue/planner`. What it assumes is in
[queue-operator.md](./queue-operator.md#how-it-is-worked-out).

| File in `packages/shared/src` | What it gives |
|---|---|
| `judging-plan.ts` | Rooms each queue needs, with the estimate of the judging desk |
| `judging-spread.ts` | Teams of each queue in one possible spread of the projects |
| `judging-day.ts` | End of each queue, bad day and teams at the doors. It runs in a web worker, so it never loads the API |

The invented days call teams in any order instead of running the draw: the draw spares teams long
waits, but the queues end at the same time.

`POST /api/queue/planner/apply` writes a plan in one transaction, through the same functions as
the single changes. Each change carries the value the organiser saw. If the event has another
one it answers 409 `judging_plan_changed`, or `judging_plan_room_busy` when a room has a team,
and writes nothing.

## When teams see their places

Queues, rooms and the draw can be prepared days ahead. Teams see nothing of them until the
judging starts (H29, H38, H41). `places.ts` is the only place that decides it:

- With a start (`queue_settings.schedule_start_at`), places show from that moment. Moving it later
  hides them again.
- Without a start, they show from the first call of a real team, a rehearsal included. Clearing the
  queue hides them again.
- A called team always sees its own call and room, and is notified. Its other queues stay hidden.
- Review accounts (H54), past editions and a closed edition are never hidden.

Hidden means not sent:

| Read | Until then |
|---|---|
| `GET /api/queue/me` | `hidden: { startsAt }`, without position, estimate, total or rooms |
| Project reads | A null position |
| `/api/tv/rooms` | Rooms with nobody called or inside are `idle`, without their queue. The others leave out the upcoming teams. An idle room still names its company and challenges when they are public (H45) |
| Pre-call warnings | They wait |
| Staff reads | Complete, also for staff who take part, except on their own participant screens |

Entry ids follow the project and not the drawn order, so they reveal nothing.

The start is a moment and not an event, so the pump compares the state with the last one it
announced and queues one `queue-places-reveal` job when it changes. It is sent in batches so that
phones do not all ask in the same second.

## Rest between rooms

After a presentation is completed, its team rests before any room calls it (H30). `rest.ts` is
the only place that decides who rests.

| Question | Answer |
|---|---|
| How long | `queue_settings.handoff_buffer_minutes`: 5 by default, 0 for no rest |
| From when | `completed_at` of the last completed presentation |
| What does not count | A no-show, a disqualification, a cancellation, or a team sent back or queued again |
| Who rests | The team, and any other team that shares a member with it, in any queue |
| Automatic calls | Pass over the team, which keeps its place |
| Everyone is resting | Nobody is called until the pump, every 5 seconds, finds a team that has finished |
| Calls by hand | 409 `team_resting` with who rests and the minutes left. `restConfirmed: true` calls anyway and the history records the minutes skipped |
| Estimates | Never earlier than the end of the rest, and the pre-call warning waits for it too |

## Presentation and preparation times

They belong to each challenge and never to a room, so every room of a queue aims for the same
time (H39). A shared queue applies the shortest presentation and the longest preparation of its
challenges. `queue_group_timing()` holds the rule, and every route returns its result.

| | Presentation | Preparation |
|---|---|---|
| Default | 8 min | 2 min |
| Limits | 30 s to 2 h | 0 to 30 min |
| Measured | From **Start presentation** to the end | From **Bring in** to **Start presentation**, or from the call when there is no entry time |

- `queue:admin`, `challenges:manage`, `sponsors:manage` and the challenge's judges change them,
  before and during the judging (`/api/queue/challenges/:challengeId/timing`).
- When the remaining teams do not fit before the closing time, the desk shows a shorter goal. It is
  only advice: the estimates keep the real pace, because judges need time to adapt and the waits
  of the teams would jump. The desk shows the estimated finish and the scheduled close, with a
  warning when the first passes the second.
- Nothing ends a presentation or an evaluation when its time runs out.

How the measured times enter the estimate is in
[judging](../api/judging.md#shared-track-timing-and-eta-h32h38h39).

## Merging and splitting

Only merging puts several challenges in one queue. `group-merge.ts` holds it, for `queue:admin`,
`sponsors:manage` and representatives of the company. Both operations answer 409 once a team of the
queue has a submitted evaluation or a completed entry. A team called or presenting does not block
them.

A merge, in one transaction:

1. Locks every queue group of the company, lowest id first, then the rooms that serve them and
   then the entries. Saving an evaluation and completing a team take the groups before the
   entries too, so a merge cannot pass its check while the first evaluation is being saved.
2. Moves the challenges to the group of the lowest challenge id, so a retry lands on the same one.
3. Gives the rooms of each emptied group to that one before deleting it. The foreign key is
   `ON DELETE SET NULL`, so otherwise they would be left without a queue. A group that keeps other
   challenges keeps its rooms.
4. Renumbers the positions, because each queue counted from 1.
5. Stores the shared form and scoring, recalculates the results and writes one audit row.

Splitting leaves the first challenge in the group and gives each of the others a new one named after
it, with the same capacity. The shared form and scoring are removed.

### The shared form

A judge fills in one form for each team, so a shared queue has one
(`queue_groups.judging_panel_criteria` and `queue_groups.scoring`). `NULL` uses the challenge's.
Every read of a form resolves it through the group (`criteria-merge.ts`).

- Merging joins the forms in order. Two questions are the same when their labels match in any of the
  three languages, ignoring case, spaces, accents and final punctuation, or their keys match when
  they have no label. Nothing else is guessed, since that would drop questions a company wrote on
  purpose: whoever merges reviews the result.
- Keys are kept, because the answers are stored under them. Only a key used by two different
  questions is renamed (`nota` becomes `nota-2`).
- After the first evaluation only the weights can change (409 `panel_locked`).

The kinds of evaluation and the sheets of each judge are in
[judging](../api/judging.md#evaluation-sheets-h36-h44).

## Telling the screens

Merging, splitting, editing a group and changing its rooms read the challenges before and after
inside the transaction, and announce both sets after the commit. The refresh of participants is
debounced and uses the challenges of the moment it runs, so an older job may name a group that no
longer exists. Calls and pre-call warnings are sent at once and never go through that delay.
