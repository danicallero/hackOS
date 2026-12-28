# Mobile queue operations and activity scanning (H25-H31)

The two operator screens that are not the general scanner: Queue operations, and scanning people into an activity.
Queue rules are in [queue-operator.md](../features/queue-operator.md) and scanning in [scanner.md](./scanner.md).

## Queue operations (H29-H31)

`components/queue-operations-screen.tsx` needs `queue:operate` or `queue:admin`.

- One request brings every room the person can list (`GET /api/queue/rooms/views`): who presents, who is called to the
  door and who is next.
- It listens to the queue scope of the realtime stream while it is on screen, and also polls every 10 seconds. A team
  just called stays marked for 12 seconds. `queue.staff` push covers an operator with the app in the background.
- Searching by team, member or email replaces the rooms with one card per queue entry. The API repeats an entry in
  every room of its challenge, and `findQueueEntries()` joins them.
- A team opens `components/team-operations-screen.tsx`, with emails, links and the history of its entry. Adding or
  removing members needs `projects:edit`; queue access alone does not show those controls.
- "Notify team" repeats the idempotent `notify-enter` transition.

## Activities (H26)

There is no list of activities apart from Schedule: a scannable item opens `activities/[id]`
(`ActivityScannerScreen`). It is a page of the root stack behind `activity:scan`, so Back returns to the item, or to
Schedule when a link opened it. "View people" pushes `activities/people`, and choosing a person scans their badge as if
it had been read.
