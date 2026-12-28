# Background processing & the worker subsystem

The worker subsystem has two execution patterns. Repeatable BullMQ ticks drain
durable Postgres tables (the notification outbox, due confirmations, scheduled
reveals, and room queues). Event-driven BullMQ jobs carry an explicit payload
for work that starts in a request, such as account-removal retries, data-subject
requests, wallet sync, and participant queue invalidations.
The API still handles batch decisions and DNI sync synchronously. Each path owns
its idempotency and retry policy; BullMQ is the dispatcher, not the durable
source of truth for database state.

## Scaffolding

`apps/api/src/lib/queues.ts` is the whole framework:

- `registerWorker(name, processor)` — a module declares its processor at import
  time. `getQueue(name)` lazily creates the BullMQ `Queue`.
- `startWorkers()` — instantiates one BullMQ `Worker` per registered processor.
- Connection: dedicated `ioredis` clients against `VALKEY_URL` with
  `maxRetriesPerRequest: null`, as BullMQ requires. These options are isolated
  in `queues.ts`; API cache, health, and SSE clients use a finite fail-fast
  policy and never share the BullMQ connections (#535).

**Where workers run** (`config.ts:workersInline`):
- **dev / test** (`NODE_ENV !== production`, or `WORKERS_INLINE=true`): inline in
  the API process.
- **production**: a dedicated entrypoint `apps/api/src/worker.ts`
  (`node dist/src/worker.js`) in its own container — no HTTP listener — so heavy
  jobs never degrade request latency. Importing `modules/index.js` has the side
  effect of registering every processor; then `startWorkers()`.

## Repeatable workers (queues)

Every worker is a repeatable job scheduled with
`{ repeat: { every: N }, jobId: <queue>, removeOnComplete: true, removeOnFail: true }`.
Using a fixed `jobId` means BullMQ keeps **exactly one** repeatable instance per
queue no matter how many times scheduling runs (idempotent scheduling).

| Queue (`jobId`) | File | Tick | What it drains |
| --- | --- | --- | --- |
| `notifications-outbox` | `notifications/dispatcher.ts` | **5 s** | `notification_outbox` rows that are `queued AND next_attempt_at <= now()`, except those of the next two queues → renders + sends via the channel adapter |
| `notifications-promotional` | `notifications/dispatcher.ts` | **5 s** | The `promotional` rows of the same table, which the queue above never reads, at `CAMPAIGN_EMAIL_PER_MINUTE` for all the workers together; see [campaign sends](./campaigns.md#sending-an-email) |
| `notifications-email-tests` | `notifications/dispatcher.ts` | **5 s** | the same for the rows of category `campaign.test`, which the first queue skips: a test carries its images inside and must not delay account and event messages; see [test send](./campaigns.md#test-send) |
| `push-receipts` | `notifications/channels/push-receipts.ts` | on demand, 15 min after a push send | Expo receipts of the accepted tickets → drops `DeviceNotRegistered` tokens; retried while the lookup fails or receipts are pending (three attempts) |
| `announcements-publisher` | `notifications/announcements-publisher.ts` | **15 s** | announcements whose `publish_at` has passed → reveals their configured screen placement and, when selected, fans out inbox/email/push through each recipient's preferences exactly once |
| `applications-expirer` | `applications/expirer.ts` | **60 s** | accepted responses whose confirmation window elapsed → `expired` (`expireDueConfirmations`, re-exported by `applications/service.ts` from `applications/expirations.ts`; skipped while the current edition is closed), then H15 confirmation reminders at half the window, 48 h and 24 h before the deadline (`sendDueConfirmationReminders` in `applications/confirmation-reminders.ts`, same edition guard; see [notifications](notifications.md#lifecycle-reminders-h1-h12-h52)), then scoped wallet tokens dead for over a day (`purgeExpiredWalletAccessTokens`, issue #369), then expired `idempotency_keys` rows in 1000-row batches (`purgeExpiredIdempotencyKeys`, issue #994; window in [idempotency-matrix](idempotency-matrix.md#retention)); both purges run regardless of edition status |
| `queue-pump` | `queue/pump.ts` | **5 s**; no-op while the current edition is closed | discovers the rooms that can take a call (not paused, below their waiting-area cap, a waiting team that is not [resting](queue-groups.md#rest-between-rooms) in the queue they serve), tops each up (`fillRoom` → one transactional `callNextForRoom` in `queue/transitions.ts` per slot) and emits pre-call warnings through one locked claim transaction per queue group |
| `presence-event-end-closer` | `logistics/presence-closer.ts` | **60 s**; no-op while the current edition is closed | once the current edition's `ends_at` passes, force-closes every still-open door session with an audited `out` at that instant (`scanned_by NULL` = system actor), and finalizes pending account removals after that valid event-end exit or after the latest accrued H24 certainty window expires. An `out` outside the certainty window credits no hours; it restores the in/out invariant while the expiry path preserves only already-guaranteed minutes. |
| `event-email-reminders` | `reminders/event-reminders.ts` | **15 s** | claims the pending pre-event email schedule, fans out to active real event-access holders, then records its queued recipient count; expired events are skipped |
| `lifecycle-reminders` | `reminders/lifecycle-reminders.ts` | **10 min** | up to 200 unverified accounts and 200 stale draft applications per tick, each claimed `FOR UPDATE SKIP LOCKED`: queues the next of three escalating reminder emails five days after sign-up / last draft edit / previous reminder, and advances the counter in the same transaction (see [notifications](notifications.md#lifecycle-reminders-h1-h12-h52)) |
| `expired-sessions-purger` | `notifications/expired-sessions.ts` | **24 h** | `sessions` that expired more than seven days ago; deleting a session cascades to the `push_tokens` it registered, so an abandoned app install stops counting as a mobile device (see [notifications](notifications.md)) |
| `audit-origin-purger` | `notifications/audit-retention.ts` | **24 h** | IP and device of `audit_log` entries written more than 90 days ago, in batches of 1000 with `FOR UPDATE SKIP LOCKED`; the rest of the entry stays (see [audit trail](audit-trail.md#what-is-kept-and-for-how-long)) |
| `rsvp-reminders` | `reminders/rsvp-reminders.ts` | **10 min** | queues one digest per person for their unanswered offered RSVPs closing within 24 hours; claims users with `FOR UPDATE SKIP LOCKED` and records each reminded item transactionally |
| `schedule-reminders` | `reminders/schedule-reminders.ts` | **15 s** | finds opted-in recipients for activities starting within the reminder lead time (event setting, default 15 min; the job is a no-op while the event switches reminders off, both under Event settings → Notifications) and records `reminded_at` after processing each due item, even when no channel is currently enabled |
| `live-activities` | `live-activities/worker.ts` | **20 s** (+ a debounced early run 2 s after a queue change or call, a judging-window, schedule, event-timing or Live Activity settings edit; see [latency](./live-activities.md#latency)); once the current edition is closed it starts nothing and ends the open activities | diffs each enabled device's desired Live Activities (organizer-configured kinds: H38 queue during the judging window, H25/H26 scannable activities for `activity:scan` holders, H59 opted-in schedule items for their audience, the H19 submission deadline, the H22 accreditation desk; ranked by kind priority and cut to `maxConcurrent` per device) against `live_activity_sessions` and sends APNs Live Activity / Android data pushes: start, update on change (counters throttled to 30 s; queue changes, phase changes and rescheduling immediate), end; iOS activities replaced before ActivityKit's 8-hour limit; one tick at a time via an advisory lock, every send behind an atomic row claim. See [Live Activities](./live-activities.md) |
| `scheduled-visibility-publisher` | `challenges/visibility-publisher.ts` | **15 s** | reveals challenge visibility whose scheduled time has passed; the same tick calls `publishDueWinners()` (`projects/winner-publication.ts`) to reveal winners whose `winners_publish_at` has passed (SQL clock, one transaction and one public `DATA_CHANGED` per reveal, H46/#1010) |
| `schedule-visibility-publisher` | `logistics/schedule-publisher.ts` | **15 s** | reveals audience-tagged schedule items whose publish time has passed; no-op while the current edition is closed |

| `logistics.wallet-operations` | `wallet/wallet-operations.ts` | **15 s** | claims durable manual Wallet alert/refresh deliveries one at a time, with leases, provider isolation and five per-pass attempts; no-op while the current edition is closed; see [Wallet architecture](./event-config-wallet.md) |
| `campaign-renders` | `campaigns/render-worker.ts` | **5 s**; no-op without `RENDER_WORKER_URL` and `RENDER_SECRET`, except canceling a closed edition's renders | `campaign_renders`, one after another: leases a row, asks the render worker for the file and stores it; see [renders](./campaigns.md#render) |
| `campaign-scheduled-sends` | `campaigns/scheduled-send-worker.ts` | **5 s** | `campaign_scheduled_sends` whose time came, of any edition: checks everything again and starts the send, or ends it as failed and tells whoever scheduled it; see [scheduling an email](./campaigns.md#scheduling-an-email) |
| `discord-roles` | `campaigns/discord-roles/given.ts` | **60 s**; no-op without `DISCORD_BOT_TOKEN` or while the current edition is closed | `discord_given_roles` of the current edition that are not what they should be: gives or takes the role in Discord, one after another, and waits longer after each failure, up to an hour. Another job of the same queue, every hour, puts the command `/role` in the server again; see [roles](./campaigns/discord.md#roles-for-sponsors-and-organizers-h43) |
| `campaign-publications` | `campaigns/publication-worker.ts` | **5 s**; a post whose network is not set up (`ZERNIO_API_KEY` and `ZERNIO_PROFILE_ID`, or `DISCORD_BOT_TOKEN`) ends as missed | `campaign_publications`, up to three at once: leases a row that is due, publishes the post or asks the provider how it ended; see [publication](./campaigns/social-posts.md#publication) |

Repeatable jobs use a fixed `jobId`, so scheduling the same tick more than once
does not create duplicate schedulers.

## Event-driven workers (payload jobs)

These queues are added in response to a request or committed domain event. They
are not periodic table drains. Some add BullMQ attempts/backoff in addition to
the durable row or source record they process; others intentionally remain
best-effort and rely on that source record or a later domain sync.

| Queue | Producer | Work |
| --- | --- | --- |
| `account-removal-retries` | `account-removal/preparation.ts` → `account-removal/worker.ts` | queues provider/storage cleanup retries and processes H54 finalization; the pending account row remains the operator recovery record |
| `data-subject-requests` | `exports/requests.service.ts` | builds an export or executes an administrator-requested removal for one DSR row |
| `logistics.wallet-sync` | `wallet/wallet-sync.ts` | sends Apple push updates, refreshes Google event classes, or expires Google objects; completes fan-out before surfacing failures, with five attempts and exponential backoff starting at 5 s |
| `queue-participant-invalidations` | `queue/notify.ts` | debounced H38 read-model refresh fan-out by current queue group; topology changes carry old/new memberships and called/pre-call notifications remain immediate |
| `queue-places-reveal` | `queue/places-reveal.ts` | tells every waiting team and the public screens that the places were shown or hidden (H38). `pumpTick` queues one job when the state changes, and the fan-out goes in batches so phones do not all ask at once |

Each tick function is **exported** (e.g. `drainOutboxOnce`, `pumpTick`,
`expireDueConfirmations`) so tests invoke it directly instead of waiting on
BullMQ timing.

## Job flow — email dispatch (an async path)

This is how M5's email-verification and all decision/invite emails actually get
delivered.

```
API request (sync)                          worker tick (async, every 5s)
────────────────                            ──────────────────────────────
enqueueAuthEmail()/notify()                 drainOutboxOnce(), for each row:
  INSERT notification_outbox                  tx 1: claim a due row FOR UPDATE
    (status='queued',                           SKIP LOCKED, render it, lease it
     next_attempt_at=now(),                     (next_attempt_at = now() + 5 min)
     payload={template,vars,                  no tx: send via channel adapter
             recipient?,language?})           tx 2: success -> status='sent'
  COMMIT  ── returns to caller                      failure -> retry/park (below)
```

`payload.recipient` overrides `users.email` in the email adapter
(`channels/email.ts`), which lets invitation messages reach an address before
it belongs to a user row.

## Worker replacement during a deploy (#1327)

A deploy starts the new `worker` container beside the old one; BullMQ hands
each job to exactly one of them, so both versions briefly share the queues.
The old worker then receives SIGTERM: it stops taking jobs and waits for its
active ones (`stopQueues()`), bounded by Compose's `stop_grace_period: 60s`.
A processor that takes BullMQ's abort signal is told to stop at once: a campaign
render, which can take minutes, goes back to its queue without spending a try, and
the campaign email lane ends after the message it is sending, the scheduled campaign
sends after the one that is starting, and campaign publications after the post they have started.
A job cut off past that is marked stalled when its lock expires and runs
again, so processors keep their effects idempotent (transactions with
`SELECT … FOR UPDATE`, outbox claims). Repeatable jobs keep their fixed
`jobId`, so both versions register the same schedule instead of two.
Job payloads must stay readable by the release before and after the change.

## Queue structure, retries, concurrency & the dead-letter model

The **`notification_outbox` table is the real queue.** Relevant columns:
`status ('queued'|'sent'|'failed')`, `attempts`, `last_error`,
`next_attempt_at`, `sent_at`. Partial index `notification_outbox_pending` on
`next_attempt_at WHERE status='queued'` keeps the claim query cheap.

**Retry / backoff** (`dispatcher.ts`):
- `maxAttemptsOf(row)`: 8, about an hour, or 54 for promotional email, about a day (#1420); `BASE_DELAY_MS = 30 s`, `MAX_DELAY_MS = 30 min`.
- `backoffDelayMs(attempts) = min(BASE_DELAY_MS * 2^(attempts-1), MAX_DELAY_MS)`
  — exponential backoff, capped at 30 min.
- On failure with `attempts < maxAttemptsOf(row)`: `attempts++`, `last_error` set,
  `next_attempt_at` pushed out — **status stays `queued`**, so the next tick
  retries it after the backoff.

**Dead-letter (DLQ) strategy.** There is no separate BullMQ DLQ. A message is
**parked** by setting `status='failed'` when either:
- `attempts` reaches `maxAttemptsOf(row)`, or
- a `PermanentDispatchError` is thrown (e.g. Discord "channel not configured") —
  fail fast, don't waste the attempts.

Parked rows are **never deleted**; `last_error` is retained so an admin/audit
surface can inspect and (if desired) requeue them. That `status='failed'` set is
the dead-letter queue.

**Concurrency & safety.**
- One BullMQ `Worker` per queue (default concurrency). The fixed `jobId` on the
  repeatable job prevents duplicate schedulers.
- The claim query uses **`FOR UPDATE SKIP LOCKED`**, so even if multiple API/
  worker instances tick at once, a row locked by one drain is invisible to the
  others — no double-send, safe horizontal scaling.
- **The provider is contacted with no transaction open** (#1817). A slow relay
  would otherwise outlast `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS` and Postgres would
  end the connection. While a send runs, the row is protected by its lease:
  `next_attempt_at` is five minutes ahead, so no other drain claims it. If the
  worker dies mid-send, the row is sent again when the lease ends. A failure
  reported after the lease ended is ignored.
- Campaign email is the exception to sending again: its sender writes down that the
  message is leaving before it contacts the relay, and an attempt that finds that
  mark gives up ([at most once](./campaigns.md#each-message)).
- Rows of an account being removed are not claimed; the removal deletes them (H54).
- A Postgres connection lost mid-job fails that job and is discarded from the
  pool; the process stays up (`src/db/pool.ts`).
- Each tick claims up to `NOTIFICATION_OUTBOX_BATCH_SIZE` rows (default `100`,
  see `docs/env-vars.md`), but claims, dispatches, and commits **one row at a
  time** (`claimAndDispatchOne` in `dispatcher.ts`) rather than
  batching the whole tick. That bounds the
  duplicate-send window on a mid-tick crash to at most the single row that
  was in flight, independent of batch size — see
  `docs/big-event-readiness.md` for why that makes 100 safe as a permanent
  default.
- The queue pump does not wrap a whole tick in one transaction. `pumpTick`
  discovers active rooms, `topUpRoom` checks the live window, and each
  `callNextForRoom` owns its own `withTransaction` and row/advisory locks; a
  later slot can therefore refill independently if an earlier call loses a
  race. `pumpTick` selects only rooms that can actually take a call (below
  their waiting room capacity with a waiting team in the queue they serve) in one
  query, so full or idle rooms no longer cost a transaction every tick.
  Pre-call discovery is also deliberately outside a transaction;
  `claimPreCallsForGroup` then opens ONE transaction per queue group that has a
  due team: it locks the group row, the serving room states and every entry (id
  order), re-validates the fixture marker, recomputes the due set (teams still to
  be called up to and including this one, warned ones too, x pace <= threshold,
  not yet warned), checks H30 eligibility/occupancy for all
  due repos in one pass (`findBusyMemberRepoIds`, repo locks then member locks
  in ascending order), claims every waiting sibling with one set-based UPDATE
  and enqueues all notifications with one `notifyMany`
  (`prepareTeamPreCalls`). The member SSE push runs after commit. Overlapping
  ticks serialize on the group lock; the loser finds the teams already warned.
  These are the transaction boundaries that preserve the "exactly one winner
  per transition" invariant (`plan/07`). Each due team used to cost its own
  transaction of ~40 queries; a group now costs ~33 queries in one transaction
  however many teams are due.
- Queue actions answer once the transactional write commits. The post-commit
  operator broadcast reuses the fixture marker the transaction already verified
  (`assertQueue*Scope` result, passed to `broadcastQueueEventWithMarker`), so
  no marker lookup runs after commit; no verified marker means no broadcast.
  Realtime echoes (the entry/room SSE event, member `user.queue_called` pushes, the Live
  Activity kick and the debounced participant invalidation) run after commit
  through `afterCommit` (`lib/after-commit.ts`): fire-and-forget with error
  logging in production, awaited under test. Notification rows
  (`notifyMany`) and audit/history stay inside the transaction;
  `prepareTeamCalled` returns the post-commit publish as a thunk so Valkey and
  BullMQ round trips never hold the entry or room locks.

## Event mapping — synchronous vs. background

The table below maps module events to their execution path:

| Module event | Where it runs | Notes |
| --- | --- | --- |
| **M2 batch decisions** (`batchDecide`, `batchReAccept`, `batchRevokeSpots`, …) | **Synchronous** in the request (`runBatch`) | Per-row failures collected as `skipped[]`; not queued |
| **M1 DNI sync** (`extractDni` → `users.dni`) | **Synchronous** in the submit transaction | Same tx as the response write |
| **M1 name-lock check** | **Synchronous** in `PATCH /api/me` | A read-guard, no job |
| **M5 primary-email change** | **Synchronous** in the request | One audited transaction |
| **H54 account anonymize / delete** | **Two-phase request + retry worker** | Commits `removal_pending` and revokes access first; provider/object cleanup is retried, then the final user deletion or anonymous-subject migration is one transaction. Pending-exit rows are finalized by a valid current exit, the event-end automatic exit, or expired H24 certainty state. Failed jobs expire from the queue after 24 hours and remain operator-retriable from the pending row. |
| **Decision / invite / reset emails** | **Async** | Same outbox → dispatcher path |
| **Spot-confirmation expiry** (H15) | **Async** | `applications-expirer` tick every 60 s |
| **Scheduled announcement reveals** | **Async** | `announcements-publisher` tick every 15 s |
| **Judging queue top-up** (H29+) | **Async** | `queue-pump` tick |
| **Participant queue read-model invalidation** (H38) | **Async** | one delayed BullMQ job per current queue group coalesces transition bursts; topology writes carry old/new group snapshots and the worker re-resolves current membership, so stale/deleted group ids do not discard a valid refresh. It fans out personal signals to members queued on any challenge in that group. A broker failure is best-effort `dropped`, while partial SSE publication is `degraded`; called/pre-call notifications stay immediate. |

**Takeaway for future work:** choose the worker pattern that matches the
durability boundary. Use a durable table with `status`/`next_attempt_at` for a
periodic drain; use an event-driven queue when a committed request needs an
explicit payload or external side effect. In both cases keep the database row
authoritative, make processing idempotent, and document the retry/dead-letter
policy beside the processor.

## Queue and public-screen streams

The following legacy endpoints remain for installed-client compatibility;
current authenticated readers attach these scopes to `/api/realtime/stream`.

`GET /api/queue/me/stream` is the authenticated personal channel. It carries
only the current account's queue, inbox, and session-refresh signals, so the
web shell can use one physical connection for all three.

`GET /api/queue/stream` is an authenticated operational channel: only global
`queue:operate`, `queue:admin`, or `judge:panel` holders can subscribe because
its events carry room-control and team details. `GET /api/events/stream` is
authenticated only when a domain topic is supplied (`applications`, `projects`,
`identity`, `sponsors`, `logistics`, or `audit`); it carries payload-free
`domain.changed` signals and never acts as a global refresh channel. Public
`/api/tv/stream` subscribes only to `public-tv` (mirrors `queue`, `tv`, and
public `content`) and
`/api/content/stream` only to `public-content` (mirrors `content` and explicit
public sponsor/challenge changes). Both mirrors use an empty `data.changed`
envelope, never the source payload, and neither sees private roster, identity,
logistics or export writes.
A public screen refetches `/api/tv/mode`, `/api/tv/rooms`, or its public content
projection after its relevant invalidation; it never receives operational queue,
account, project-link, or content-management payloads over SSE.

## Multiplexed realtime transport (#892)

Realtime delivery is not worker-driven. The multiplexed stream, its scopes and
recovery are in [realtime transport](./realtime-transport.md).


## Shared track timing and ETA (H32/H38/H39)

The track's presentation time per team (one value, no separate maximum) is stored
on `challenges.target_seconds_per_team`, not per room.
The migration backfills the strictest historical serving-room goal into each track.
All rooms serving a challenge use one target; admins and assigned judges edit it
before or during judging via `/api/queue/challenges/:challengeId/timing`.
Rooms have no pace setting of their own (#997). `preparation_seconds` is the initial setup allowance. Actual
setup is Start presentation minus bring-in, falling back to call time for legacy
entries. Bring-in stamps `queue_entries.room_entered_at`; reset transitions clear
it. Completed presentation duration and setup averages are pooled across the
shared queue's rooms, with at most 20 recent clean samples and a five-team prior.
Merged challenges use the strictest target and largest setup allowance.

`queue_group_timing()` owns the learned cycle: a track with no target and no
samples takes 10 minutes per team (8-minute target plus 2-minute setup).
`packages/shared/src/queue-estimate.ts` owns every estimate made from it, and
`queue/estimates.ts` reads its inputs in one query for any number of queues.
Project status, participant queue status, room views, TV, Live Activities,
operator room pace, the pre-call pump and the judging demo all use them; never
write the arithmetic again.

**What the wait means.** The minutes until the team is *called*, when a place
frees at a room's door ([capacity](./queue-groups.md#waiting-room-capacity)), not
until it enters. The calls are laid out room by room and handed out in queue order:

1. A room calls as many teams as it has free places at once.
2. The next call comes when the team inside finishes: its presentation and setup
   time less what it has used, never below zero. A talk that runs over holds the
   estimates still.
3. One more call follows every cycle. Teams at the door above the capacity (one
   called by hand, for example) delay the first by a cycle each.
4. A [resting](./queue-groups.md#rest-between-rooms) team waits at least until its
   rest ends (H30).

The room's estimated finish lays out the same rooms until the last team is done.

| Moment | Rooms counted | Counts from |
|---|---|---|
| Before the start time | all that serve the queue | the start time |
| After it, nobody called yet | all | now |
| No start time, nobody called today | all; a paused room makes its first call a full cycle from now | now |
| A team has been called | the unpaused ones | now |
| A team has been called, all paused | one, a full cycle after its team finishes | now |

A queue *has started* when `queue_history` holds a call after
`schedule_start_at` or, with none set, today in the event's time zone. The history
is read because a team that a pause returns to the queue loses its `called_at`.
Before the start time a call by hand does not count: automatic calls still wait
for it.

**Pre-call notice.** It goes out once per call cycle, when the wait is at most
`pre_call_notification_eta_minutes`, and only inside the judging window with a
room open. Teams called as judging opens therefore get the call without a notice.

**Changes with the clock are not changes.** The wait falls every minute, which
broadcasts nothing. The Live Activity worker compares `queueStep` instead, which
moves only when the queue or its rooms do
([live activities](./live-activities.md#queue-h38)).

A shortened advisory judge goal due to closing-time
pressure does not shorten this estimate. The judge sees the actual estimated
finish, scheduled judging close and an overrun warning. Nothing automatically
ends a presentation when its target expires. No new worker or cadence is added.
The complete product clarifications live in the
[project lifecycle audit](./project-lifecycle-audit.md).

Presentation clocks (#926/#927) are entry-owned, independent of H35 room pause.
Start captures the current effective room goal in `presentation_total_seconds`;
the browser no longer freezes a goal that can change on reload. The goal is
computed before the entry lock and no longer charges the starting team's own
setup; if the room changed or its pace cannot be read, start falls back to the
group's capped track target instead of failing. Pause/resume
routes keep `presenting` and room occupancy, lock the entry, and persist
`presentation_paused_at` plus accumulated `presentation_paused_seconds`.
Elapsed presentation time is pause timestamp (or current time) minus the
original start minus accumulated pauses. Each action writes one history row
and a transactional audit, then broadcasts one queue invalidation. Duplicate
state transitions conflict; the same idempotency key replays its response.
Room pause still lets the current presentation finish and never stops its clock.
The panel counts setup from `room_entered_at` while in-room and freezes that
value at the original start, including after timer resumes. Unknown legacy
entry times are omitted. Reset transitions, including project re-enqueue and challenge removal, clear
the clock and setup fields. Completion (manual or by review submit) folds an
open timer pause into `presentation_paused_seconds`.
Learned cycle durations retain wall time, including interruptions, because
those interruptions consume room throughput; active presentation estimates
subtract paused duration. Migration 0407 initializes presentations still in `presenting`
with the current capped track target, since their former browser-only goal
cannot be recovered. No timer automatically ends a presentation.

The H30 occupancy guard includes the destination room: a separate called,
in-room or presenting entry sharing a member blocks another call there too.
Only the entry being transitioned is excluded; member and repo advisory locks
continue to serialize concurrent calls.

`callNextForRoom` waits for the waiting rows of its queue, in id order, and reads
the candidates afterwards. It must not use `SKIP LOCKED`: every transition locks
its whole queue (`lockEntry`), so skipping reports an empty queue while teams are
waiting. The lock order is queue group, room state, entries, H30 advisory locks;
edition closing follows it too. Each candidate runs in a savepoint, so a team that
is passed over releases its advisory locks. The rest between rooms takes no lock: it
is read with the candidates and again after the H30 check, so a presentation that
finishes in between is seen by one of the two. Row locks on a join name their table
(`FOR UPDATE OF qe`): without it the project and challenge rows are locked too,
which blocks other queues and unrelated work.
