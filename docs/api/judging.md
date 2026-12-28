# API: judging

What the `queue` module does with scores, times and locks. How queues, rooms and calls work is in
[judging queues](../features/queue-groups.md), and the operator's desk in
[queue operator](../features/queue-operator.md). Part of the [API reference](README.md).

A team has one entry for each challenge it entered. The usual path is `waiting → called → in_room →
presenting → completed`. It can also end as `disqualified` or `cancelled`. A team that does not show up
returns to `waiting`, and one sent back from the room goes to the door, `called`. Each action writes one row of history and one event
([invariant 5](../product/rules.md)).

## Who judges (H46)

Every member of a company judges all its challenges, in every room that serves them, and nobody else does
through a company. There are no judges of a room. The guards follow `rooms.queue_group_id →
queue_groups.enterprise_id → sponsors`. Members are managed in
[the company](./sponsors.md#who-judges-h46).

## Evaluation sheets (H36, H44)

A team has one evaluation (`attempt_review`), made from the sheets in `judging_sheets`. The `scoring` of
the challenge, or of the queue when several share one, says who fills them in:

| `scoring` | Sheets |
|---|---|
| `each_judge` (default) | One for each judge. You see the others' answers once yours is complete |
| `room_scorer` | One for the team, written by the scorer of the room (`rooms.scorer_id`). The rest read it as it is saved and keep private notes. `POST /api/queue/rooms/:roomId/scorer` takes over |
| `none` | None. Saving answers `409 judged_without_form` |

- **One writer for each sheet**, so there are no locks on fields. Writing in the shared sheet without
  being its scorer answers `409 not_the_scorer`.
- `PATCH /api/queue/entries/:id/review` saves only the answers it carries. `null` clears one.
- **There is no submit.** A sheet is complete when every required and weighted question has an answer. If
  the form has neither, one answer or a note is enough. Completing it does not end the presentation.
- **The result** is computed from the complete sheets in the transaction of each save: numbers are
  averaged, different choices are all kept and texts are joined. It is `submitted` with at least one
  complete sheet.
- **The total** is out of 100. Each weighted answer adds the share of its range times its weight. A blank
  one leaves the sheet without a total; it never counts as zero. The rules are in
  `@hackos/shared/judging-scores`.
- **Changing `scoring`** only affects teams that nobody has scored.
- **Once judging has started** only the weights of a form can change, and every total is computed again in
  the same transaction.

The web form saves by itself 800 ms after the last change. A failed save stops the automatic ones, stays
visible with a retry, and asks before leaving the team (#1014).

## Shared track timing and ETA (H32/H38/H39)

The target of a challenge is `target_seconds_per_team`, and `preparation_seconds` is the time to set up.
`queue_group_timing()` mixes them with the last 20 presentations of the queue, in any of its rooms: the
target weighs as much as five teams, so the first ones do not move the estimate much. It ignores
presentations over 2 hours and preparations over 30 minutes.

`packages/shared/src/queue-estimate.ts` computes every estimate from it, and `queue/estimates.ts` reads
the data in one query. The team's screen, the desk, the TVs, Live Activities and the pre-call notice use
them. Do not write the calculation anywhere else.

**The wait is the time until the team is called**, not until it enters:

1. Each room calls at once as many teams as it has free places at the door.
2. The next call comes when the team inside finishes. If it runs over, the estimates stand still.
3. After that, one more for each cycle of presentation and preparation. Teams at the door above the limit
   delay the first one by a cycle each.
4. A team that is [resting](../features/queue-groups.md#rest-between-rooms) waits at least until it ends.

| Moment | Rooms that count | From |
|---|---|---|
| Before the start time | All that serve the queue | The start time |
| After it, with nobody called yet | All | Now |
| Without a start time and nobody called today | All. A paused one makes its first call after a whole cycle | Now |
| Once a team was called | Those not paused | Now |
| Once a team was called, with all paused | One, a whole cycle after its team finishes | Now |

"Called" is read from `queue_history`, because a team that goes back to the queue loses its `called_at`. A
call by hand before the start time does not count.

- **The pre-call notice** goes out once per call, when the wait reaches
  `pre_call_notification_eta_minutes`, only during judging and with a room open.
- **The clock is not a change.** The wait goes down every minute without any event. Live Activities compare
  `queueStep`, which only moves when the queue or its rooms do.
- When time is short the desk suggests a shorter goal, which never enters the estimates.

## The clock of a presentation (#926, #927)

- It belongs to the entry. Starting saves the goal of that moment in `presentation_total_seconds`, so a
  later change does not move a clock that is running.
- Pausing the clock saves `presentation_paused_at` and adds up `presentation_paused_seconds`. The team is
  still presenting and the room is still busy. Pausing the **room** does not stop the clock.
- Every way back to the queue clears the clock and the time of entry.
- What the queue learns includes the pauses, because they also used the room.
- No clock ends a presentation.

## Locks

Every transition locks in this order, and always by ascending id:

1. The queues (`queue_groups`).
2. The rooms (`lockRooms`, with `FOR NO KEY UPDATE`).
3. **All** the entries of the queue, not only the one that moves (`lockEntry`).
4. The advisory locks of the project and of its members, which keep a person out of two rooms at once
   (H30).

Closing an edition follows the same order. In addition:

- **`callNextForRoom` waits for the locks of its queue.** With `SKIP LOCKED` it would find the queue empty
  while another transition holds it.
- It tries each candidate in a savepoint, so passing over a team releases its advisory locks.
- The occupation check includes the destination room: only the entry that moves is left out.
- In a query with joins name the table (`FOR UPDATE OF qe`). Without it, the project and the challenge are
  locked too, and other queues stop.
- The pump uses one transaction for each call and one for each queue with pre-call notices, never one for
  the whole tick.
