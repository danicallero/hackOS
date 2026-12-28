# Rules that never break

The hard rules behind the [user stories](./user-stories.md): what must stay true
whatever else changes. Code cites them by number (`docs/product/rules.md §4`,
`invariant 7`), so numbers are stable. Older migrations call this file `plan/07`.

## 1) Hard invariants

1. A project has at most one queue entry per challenge.
2. A room has at most one team in `in_room` or `presenting`. Several can be `called`.
3. A queue entry has one result. Each judge fills in a sheet of their own, or one
   sheet is shared by the room, and the result is computed from them (H36).
4. A badge identifier belongs to one person at a time.
5. A queue action writes exactly one history row and sends one broadcast.
6. Without a verified email, an application cannot go from `draft` to `review`.
7. A confirmed person has one ticket. It is never consumed or revoked.
8. A wallet pass follows what it represents. The ticket pass needs the ticket and
   current access to the event, never a badge. The badge pass needs an assigned
   badge and is voided when that badge is replaced.
9. Rooms have no capacity in the system.
10. Roles are the only source of permissions (H8). A person holds zero or more
    roles from one global, ordered hierarchy, and each role sets every capability to
    allow, deny or inherit. For each capability, the person's own roles are read from
    the highest position down and the first allow or deny decides. If every role
    inherits, or there are no roles, the answer is deny. Labels such as judge or
    mentor are only for display.

## 2) Critical non-functional rules

- **Concurrency.** Every transition locks its rows and has a single winner.
- **Idempotency.** Repeating a mutation never applies it twice. How each route
  guarantees it: [idempotency matrix](../api/idempotency-matrix.md).
- **Audit.** The domain history and the audit row are written in the same
  transaction as the change (H53).
- **Permissions.** Access is checked by capability (invariant 10), never by role name.
- **Languages.** Interface and messages exist in Spanish, Galician and English, and
  more can be added. Content written by staff (activities, challenges,
  announcements, notifications) takes several languages, translated by hand or by a
  translation service (H50).
- **Load.** Public and participant reads must not slow down operational writes.
- **Requests in flight.** A control that sends a request is disabled until it answers.
- **Scanners.** They keep working with a bad network and retry without duplicating (H22-H26).

## 3) Application states

| From | To |
|---|---|
| `draft` | `review`, `waitlist` |
| `review` | `accepted`, `rejected`, `waitlist` |
| `waitlist` | `accepted`, `rejected`, `declined` |
| `accepted` | `confirmed`, `declined`, `expired` |

- A decision is internal until it is sent (H14).
- A place is confirmed or declined from the email link, from the web with a session,
  or by staff (H15).
- The waitlist is switched on by hand for each form and holds no place (H75).

## 4) Queue states

`waiting → called → in_room → presenting → completed`, or `disqualified`.

- A team is never called while one of its members is `called`, `in_room` or
  `presenting` elsewhere (H30).
- Staff and judges can call a team by hand whatever its position (H37), within that limit.
- A no-show is always decided by a person (H34). It leaves a visible mark on the
  project, with its history, in case it has to be disqualified.
- Staff can send a team to the end because it asked, without counting a no-show.
- A team sent back from the room (`in_room` or `presenting`) goes to `called`, last
  at the door, never straight to `waiting`. Only a no-show in `in_room` returns to
  the queue directly.
- Pausing a room returns its `called` teams to the top of the queue, first the one
  that was called earliest. The team inside finishes (H35).

## 5) Background work

- **5.1** Call the next team in each active room until its door is full (H29).
- **5.2** Expire places that were not confirmed in time (H15).
- **5.3** Publish scheduled content: challenges, schedule and announcements.
- **5.4** Send notifications from a durable outbox, with retries (H52).

Every worker is listed in [background workers](../api/background-workers.md).
