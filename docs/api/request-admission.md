# Request admission and priorities

When the API is busy, this decides which requests run first and which ones wait or are refused (#544,
#1367). It protects the operations of the event from bursts of participants refreshing. It gives no
permission: guards still decide that. Each API process has its own.

## Lanes

The lane comes from the method and the path, before knowing whether the caller may do it. It never looks
at the role: that query would spend the database capacity it protects. The exact rules are in
`apps/api/src/runtime/request-lanes.ts`.

| Lane | Work | Main routes |
|---|---|---|
| **P0** | Operations that keep the event moving | `/api/queue/**` except the two rows below, `/api/logistics/**`, `/api/accreditation/**`, `/api/presence/**`, `/api/activities/**`, `/api/scanner/**` |
| **P1** | Judging and staff work | Reviews (`/api/queue/reviews`, `/api/queue/entries/*/review`), `/api/challenges/**`, `/api/enterprises/**`, `/api/projects/**`, `/api/repos/**`, `/api/applications/**`, `/api/announcements/**`, `/api/schedule/**`, `/api/exports/**`, `/api/event/**` |
| **P2** | Public content and TV screens | `/api/public/**`, reads of `/api/tv/**`, and other `GET` without a session |
| **P3** | Personal data and sign-in, which refreshes multiply | `/api/queue/me/**`, `/api/me/**`, `/api/auth/**` and everything else |

`/healthz`, `/readyz` and `/metrics` skip admission. So do SSE streams, which have
[their own limits](./realtime.md#limits-and-metrics); their lane only labels the metrics.

## Admission

1. If there is a free slot for its lane, the request starts. A running request is never interrupted.
2. If not, it waits. Slots go by lane and, within a lane, by order of arrival.
3. A P2 or P3 request that finds its queue full gets `429` with `Retry-After: 1`. P0 and P1 are never
   refused for this.
4. A request of any lane that waits longer than `REQUEST_ADMISSION_MAX_WAIT_MS` (10 s) gets `503` with
   `Retry-After: 2`.

| Limit | How it is computed | With `DB_POOL_MAX=24` |
|---|---|---:|
| Requests at once (N) | `REQUEST_ADMISSION_MAX_CONCURRENT`, or 4 × `DB_POOL_MAX` | 96 |
| Slots that only P0 and P1 use | `min(N - 1, ceil(N / 4))` | 24 |
| P2 and P3 waiting | `max(16, 8 × DB_POOL_MAX)` | 192 |

N is larger than the pool on purpose. A request keeps its slot until it ends, and much of that time it
waits for Valkey, storage, Wallet or GitHub without a database connection.

## Postgres checkout gate

The pool serves in order of arrival, so a burst of participants would go ahead of a scanner.
`apps/api/src/db/pool.ts` puts another gate in front, with as many slots as the pool has connections.

- It uses the lane of the request. With 24 connections, P2 and P3 hold 18 at most and 6 stay for P0 and
  P1.
- Work without a request, such as jobs, is P1. Health checks are P0, so a full gate does not make
  `/readyz` fail.
- A request that already holds a connection and asks for another counts as P0. Otherwise it could wait,
  with a row locked, behind the requests that wait for that row.
- After `DB_CONNECTION_TIMEOUT_MS` the answer is `503` with `Retry-After: 2`.

How to size the pool: [production capacity](../operations/production-capacity.md#db_pool_max).

## Client aborts and leaked leases

Each request must return its slot exactly once. A slot that is never returned gives no error: the free
ones run out little by little until every participant request waits, while the health checks stay green
(#1367). `apps/api/src/lib/http-hooks.ts` covers a client that leaves:

| When it leaves | What happens |
|---|---|
| Before admission, during the session lookup | It never takes a slot and the handler does not run |
| While it waits | It leaves the queue. A slot granted at that moment goes back |
| During the handler | The close of the response returns the slot. When the handler ends, nothing is returned again |

A new `onRequest` hook that waits for something has to respect this. Aborted requests do not count as
completed responses (#891).

As a safety net, a slot held longer than `REQUEST_ADMISSION_MAX_HOLD_MS` (5 minutes) is released once,
with a warning in the log that names the method, route and lane. That is always a bug: a new leak, or a
route far too slow. Keep the value well above the slowest legitimate request.

## Readiness and metrics

`/readyz` shows the state of both gates in `admission`, but they never change its status. The health check
and the deployment use it, and failing it during a burst would restart the only replica and turn a slow
moment into an outage. Alerts watch the metrics instead ([observability](../operations/observability.md#runbooks)).

| Metric | Tells |
|---|---|
| `hackos_http_requests_in_flight` | Requests running. A floor that rises while idle is a leak |
| `hackos_http_request_admission_queue_size{lane}` | Requests waiting |
| `hackos_http_request_admission_wait_seconds{lane}` | How long they waited |
| `hackos_http_request_admission_oldest_wait_seconds{lane}` | Age of the oldest one waiting |
| `hackos_http_request_admission_oldest_lease_seconds` | Age of the oldest slot. If it keeps climbing, nobody will return it |
| `hackos_http_request_admission_wait_timeouts_total` | Requests answered 503 for waiting |
| `hackos_http_request_admission_lease_expired_total{lane}` | Slots released by the safety net |
| `hackos_db_gate_wait_seconds`, `hackos_db_gate_queue_size`, `hackos_db_gate_timeouts_total` | The same for the Postgres gate |

[Rate limits](./rate-limiting.md) are separate, and a high lane does not skip them.
