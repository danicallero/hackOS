# Background workers

Every job that runs outside a request, how it is retried and how to add one. Part of the
[API reference](README.md).

PostgreSQL holds the work to do. BullMQ only decides when to look at it, because Valkey may lose
everything: after a loss, the ticks start again and find their rows. A job that has no row behind it can
be lost.

In development and tests the workers run inside the API (`WORKERS_INLINE`). In production they run in
their own container, `node dist/worker.js`, which only serves metrics on port `9464`.

## Queue structure, retries, concurrency & the dead-letter model

Messages are rows of `notification_outbox`: email, push, Discord and inbox. A service inserts them in the
transaction of its change, so a message exists only if the change does.

Every 5 seconds the dispatcher takes up to `NOTIFICATION_OUTBOX_BATCH_SIZE` rows, one at a time:

1. A short transaction locks a due row (`FOR UPDATE SKIP LOCKED`) and reserves it for 5 minutes by moving
   `next_attempt_at`.
2. The provider is called **without an open transaction** (#1817). A slow relay would otherwise pass the
   idle transaction limit and PostgreSQL would close the connection.
3. Another transaction saves the result.

| Result | `status` | What follows |
|---|---|---|
| Accepted by the provider | `sent` | |
| Failure that may pass | `queued` | Another attempt after 30 s, 1 min, 2 min… up to 30 min |
| Eighth failure, or a `PermanentDispatchError` | `failed` | Nothing. The row stays with its `last_error` |
| No longer worth sending | `superseded` | Nothing |

- **Delivery is at least once.** If the worker dies between sending and saving, that message repeats when
  its 5 minutes end.
- Several workers can run at once without taking the same row.
- Rows of an account being removed are not taken. The removal deletes them (H54).
- There is no queue of failed jobs to empty: `status = 'failed'` is that list.

## Repeating jobs

All use a fixed `jobId`, so scheduling them again, or having two versions during a deployment, keeps one
schedule. Those that act on an event do nothing while its edition is closed.

| Queue | Every | What it does |
|---|---|---|
| `notifications-outbox` | 5 s | Sends the due messages |
| `queue-pump` | 5 s | Fills each open room that has a free place and sends the pre-call notices (H29, H38) |
| `announcements-publisher` | 15 s | Publishes scheduled announcements and queues their messages once (H50) |
| `scheduled-visibility-publisher` | 15 s | Reveals challenges and companies whose time has come (H44, H45), and publishes scheduled winners (H46) |
| `schedule-visibility-publisher` | 15 s | Reveals schedule items (H48) |
| `schedule-reminders` | 15 s | Reminds people of the activities they asked about, unless the event turned it off (H51) |
| `event-email-reminders` | 15 s | Sends the email before the event to everybody with access, once (H52) |
| `logistics.wallet-operations` | 15 s | Sends manual Wallet alerts and refreshes ([Wallet](../features/wallet-passes.md)) |
| `live-activities` | 20 s | Starts, updates and ends Live Activities. A queue or schedule change runs it earlier ([latency](../features/live-activities.md)) |
| `applications-expirer` | 60 s | Expires places without confirmation and sends their reminders (H15), resumes account removals left halfway by a duplicate, and deletes old Wallet tokens (#369) and [idempotency keys](./idempotency-matrix.md#retention) (#994) |
| `presence-event-end-closer` | 60 s | After the event, records the exit of whoever is still inside and finishes the account removals that waited for it (H24, H54). An automatic exit outside the certainty window adds no hours |
| `lifecycle-reminders` | 10 min | Up to three emails, five days apart, to people who did not verify their account or did not finish an application (H1, H12) |
| `rsvp-reminders` | 10 min | One message per person with the RSVPs that close within 24 hours |
| `expired-sessions-purger` | 24 h | Deletes sessions that expired over 7 days ago, and with them their push tokens |
| `audit-origin-purger` | 24 h | Clears the IP and device of audit entries after 90 days ([audit](./audit-trail.md#what-is-kept-and-for-how-long)) |

## Jobs that a request starts

| Queue | What it does | Attempts |
|---|---|---|
| `account-removal-retries` | Cleans providers and files, and finishes the removal (H54). The pending account keeps the state | 8, from 1 min |
| `data-subject-requests` | Prepares an export or runs a removal that somebody asked for | 8, from 30 s |
| `github.backfill` | Imports the commits and pull requests of a linked repository (H18) | 8, from 30 s |
| `logistics.wallet-sync` | Updates passes at Apple and Google (H28) | 5, from 5 s |
| `push-receipts` | Asks Expo, 15 minutes later, what happened to a push and forgets the devices that no longer exist | 3 |
| `queue-participant-invalidations` | Tells the teams of a queue to read their place again. A burst of changes becomes one job (H38) | 1 |
| `queue-places-reveal` | Tells teams and screens that the places were shown or hidden, in batches (H38) | 1 |

Decisions on many applications at once are not a job: they run in the request, which answers with the
ones it skipped.

## Adding one

1. Call `registerWorker(name, processor)` when the module is imported (`src/lib/queues.ts`). Never create
   BullMQ objects directly: its connections use other options than the rest of the API (#535).
2. Export the function that does one tick, such as `drainOutboxOnce`, so that tests call it without
   waiting.
3. Make it safe to run twice. A job cut off by a deployment runs again, and two versions share the queues
   for a moment (#1327): the previous release must be able to read the payload.
4. Claim rows with `FOR UPDATE SKIP LOCKED`, one transaction for each, and leave the slow work outside.
5. Send realtime events after the commit. `afterCommit` (`lib/after-commit.ts`) runs them without
   delaying the answer or holding a lock.
6. If it writes in an edition, decide what it does when that one is closed.
7. Add its row to this page.

When a worker stops it takes no more jobs and waits up to 25 s for the active ones. One cut off after that runs again when its BullMQ lock expires (#1327).
