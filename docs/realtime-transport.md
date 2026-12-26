# Realtime transport (#892)

Web and native clients register logical readers with one transport owner per
browser tab or native instance. There is no cross-tab sharing. Public TV keeps
its single payload-free `/api/tv/stream`, including content invalidations. Winner reveal (H46) emits one public `DATA_CHANGED` after commit; private winner edits emit nothing public.
Gallery-consent updates emit a payload-free public invalidation so open gallery
list/detail views recheck the current consent; invitation and private roster
writes remain private. Gallery views (web and mobile) refetch from these streams plus `domain:projects` and
`domain:directory` after a random 0–3 s delay, and the API serves the refetches from
its shared cache (`docs/api/realtime.md` § Shared read cache); there is no timer
polling while a stream is connected, and server-side TTLs cover scheduled phase
boundaries that emit no event. Wall displays use a 250 ms spread because the live
queue changes at any moment; per-user queue reads are never cached or delayed.
Collaborative review remains a logical SSE scope; judging WebSockets and
bidirectional presence/lease coordination are a separate migration.

## Broker environment isolation (#897)

Valkey Pub/Sub channels are shared across all logical databases on an instance.
Changing the database number in `VALKEY_URL` isolates keys, **not SSE messages**.
The relay publishes to `sse:<SSE_NAMESPACE>:<topic>` and subscribes only to
`sse:<SSE_NAMESPACE>:*`. Namespaces accept 1–128 ASCII letters, digits, `_` or
`-`; empty values, delimiters and Pub/Sub glob characters fail configuration.

`SSE_NAMESPACE` defaults to `NODE_ENV` (`development`, `test`, `production`).
Set a distinct explicit value for every development, staging, qualification or
production environment sharing one Valkey instance. All API replicas and workers
in one environment must use the same value. Integration-test setup assigns
`test-<process pid>` to keep concurrent test processes separate from dev/load.
Sequence keys remain `sse:seq:<topic>` in the selected logical database; use
separate logical databases for key isolation, or separate Valkey instances for
full broker isolation. A namespace is routing isolation, not an access-control
boundary for clients with broker credentials.

Deploy this channel-format change to every API replica and worker together:
old `sse:<topic>` publishers and new relays cannot communicate. Changing the
namespace similarly requires updating all publishers and relays together;
clients recover missed events by reconnecting and refetching.

## Authenticated contract

`GET /api/realtime/stream?scopes=personal,queue,domain:projects` accepts up to
16 comma-separated scopes, within a 2,048-character request URL. All scopes
must authorize before the response opens; malformed scopes return 400,
unauthenticated calls 401, and missing capability/relationship access 403
(with the existing contextual not-found/fixture errors preserved).

| Scope | Broker topic / guard |
| --- | --- |
| `personal` | Server-derived `user:<current id>`; active authenticated account. |
| `queue` | Queue operate/admin or global judge panel; server selects real/fixture topic. |
| `logistics` | Accreditation/presence/activity scan, logistics stats or schedule manage; real/fixture topic. |
| `exports` | `exports:run`. |
| `campaigns` | `campaigns:read`. State and progress of renders, never the text of a piece (#1420). |
| `domain:applications`, `domain:projects`, `domain:identity`, `domain:sponsors` | Existing authenticated domain refresh access. |
| `domain:audit`, `domain:tv` | Audit read / TV control respectively. |
| `domain:directory` | Event access: every attendee refreshes their own profile preview and the cards in their diary (#934, #935). |
| `domain:helpdesk` | Any of `helpdesk:offer`, `helpdesk:request`, `helpdesk:coverage`: helper, inbox and coverage views (H61-H67). |
| `domain:logistics` | Existing domain guard, which also accepts intolerance management; real/fixture topic. |
| `review:<positive entry id>` | Existing entry judge/global panel guard, including fixture isolation; PostgreSQL integer bound. |
| `public-tv`, `public-content` | Authenticated attachment of the existing empty public invalidation projections. |

No arbitrary Valkey topic, another user's personal channel, or explicit fixture
topic is accepted. Shared event names and scope/limit constants live in
`packages/shared/src/events.ts`. Each multiplexed `data:` envelope includes
`topic`, the requested **logical scope**, plus `type`, `id`, `at`, and `data`.
It uses the default SSE message frame, so all events advance the scope's gap
cursor even when no consumer wants that event type. Legacy endpoints retain
their named events and numeric SSE ids.

Library managers with only `INTOLERANCES_MANAGE` can combine `domain:logistics`
with `personal` for catalog refreshes and notifications (H8). This does not
grant the operational `logistics` scope, which retains its scanner/stats/schedule
capability guard.

Sequence ids belong to the underlying topic, never the physical connection.
Clients track each logical scope independently. There is **no event replay**
and no multiplexed `Last-Event-ID` cursor: reconnect/foreground recovery
refetches the active scopes, and a gap refetches only that scope. The first
event after a recovery establishes a new baseline. A gap hint replaces that
event's refresh hint to avoid two recovery reads.

## Missed events

The server closes a stream that skipped an event while its socket was
draining (`hackos_sse_disconnects_total{reason="missed_events"}`), and closes
all local streams, spread over `SSE_DRAIN_SPREAD_MS`, after the Valkey
subscriber reconnects. Clients recover with the same reconnect and refetch.

## Rolling deploys (#1327)

A draining API replica refuses new streams with 503 and ends its open streams
at random moments within `SSE_DRAIN_SPREAD_MS` (5 s by default). Each client
sees a clean end, reconnects through the deployment proxy to the remaining
replica after its normal 1 s retry (longer if its stream had been open under 10 s), and resyncs its scopes; events published
during that second are not replayed. Both releases share `SSE_NAMESPACE`
while they overlap, so events from either reach every client. Disconnects
caused by the drain count as `hackos_sse_disconnects_total{reason="shutdown"}`.

## Lifecycle and revocation

`packages/shared/src/realtime-client.ts` owns bounded fetch parsing and retry;
web `sse-broker.ts` and native `server-events.ts` supply session and platform
lifecycle. Components reference-count scopes, with a 100 ms debounce on changes
to the union. Joining a scope the open stream does not carry aborts the old
reader before opening its replacement (the server authorizes the union before
the response opens, so a new scope cannot be added in-band). Leaving a scope
does **not** reopen (#1494): the stream keeps carrying scopes no consumer wants
(the client drops their events and cursors), so navigating between routes
settles into one stable union instead of reopening on every route change. A
grown union is the wanted scopes plus those already open, capped by the usual
limits (over them, the wanted scopes alone). The union shrinks back to the
wanted scopes when the last consumer leaves (the reader is cancelled at once),
`SCOPE_LINGER_MS` (5 minutes) after the first unwanted scope appeared, and on
any new connection (retry, foreground, planned reopen); the timed shrink
resyncs the consumers that stayed, since they did not just mount. A 401/403 on
a union that held lingering scopes is retried once with only the wanted scopes,
because a scope the account lost access to must not block the ones it still
has; only a refusal of exactly the wanted scopes halts retries. A halted stream
reopens when the wanted set changes in either direction. Recovery resyncs the
new union because events during that brief gap are lossy. Event type filters
and recovery callbacks both retain scope isolation.

Web's session provider establishes the identity used by **all** readers;
component identity keys never open separate transports. Native's profile
provider establishes identity before reader effects mount. Sign-out, account
changes and native API-origin changes drop transport, topic cursors and old
listeners. Generation checks fence delayed fetch/read completions and retries.
Native backgrounding cancels the reader; foreground opens one replacement and
resyncs its scopes once. The account profile's existing foreground read owns
session recovery; the personal stream does not issue a duplicate foreground
profile read. Cache-backed SSE models disable their separate long-background
read and poll only while their scope is disconnected.

The server rechecks the session row, active account, current capabilities,
relationships, entry access and fixture mapping **before each delivery batch**
and at the 25-second heartbeat. Unauthorized payloads fail closed; an idle
revoked session is closed within one heartbeat plus database-check latency.
Authorization failure closes the entire connection, including subscriptions
that remain valid. Reopening reauthorizes the union, and a lingering scope the
account lost is rechecked at the next delivery batch or heartbeat like any other; 401/403 cause scoped
session/read-model recovery and stop transport retries until identity or the
subscription union changes. Capability-driven navigation then removes scopes
the account no longer owns. Database failures also close the stream rather than
allowing unchecked delivery.

Role and sponsor services retain explicit affected-user snapshots, including
removed members. `lib/session-invalidation.ts` snapshots before/after successful
profile, project membership/import, application response/form, statistics ACL,
and event-policy mutations, then emits empty personal `user.session.changed`
notifications to their affected accounts. Deleted memberships remain in the
before snapshot. Failed or idempotently replayed mutations emit nothing from
this hook. Personal queue/wallet invalidations also refresh session navigation
facts. These are freshness signals after commit, not part of the durable write;
publication/snapshot failures are logged and lifecycle recovery remains the
fallback.

## Bounds and metrics

Server pending authorization frames and client parser buffers are capped at
64 KiB. Backpressured writes preserve the existing drain timeout and slow-client
disconnect. Global/per-client admission counts physical connections once;
per-broker-topic limits still restrict topic attachments. Physical gauges use
the highest-priority attached lane and `topic="multiplexed"`. Logical gauges
count each scope attachment separately, including aliases of one broker topic.

- `hackos_sse_local_connections`: physical connections.
- `hackos_sse_local_subscriptions`: logical attachments by bounded topic family.
- `hackos_sse_writes_total{kind="connection|heartbeat|event"}` and
  `hackos_sse_write_bytes_total`: actual physical writes/bytes.
- `hackos_sse_reauthorizations_total{outcome="allowed|denied"}`: access checks.
- Existing rejection/disconnect counters include authorization and pending-buffer
  disconnects. Existing browser read-model telemetry keeps its logical dimensions;
  local transport accounting uses one multiplexed physical source.

Only successful `text/event-stream` responses establish a connection. Wrong
content types are canceled and retry with backoff without triggering recovery
reads. Retry uses exponential 1–30 second backoff plus jitter, returns to 1 second only after
a stream stayed open for 10 seconds (each reconnect refetches every live read, so a stream
that opens and drops must back off), honors `Retry-After` as
a minimum (including values over 60 seconds), and prevents stale reader loops
from scheduling retries. Logical subscription changes coalesce independently
of that failure backoff. Web recovery reads retain exact-resource expiry,
deduplication, debounce and disconnected-only polling.

## Qualification and rollout

Run without concurrent API tests or other publishers on the local Valkey
instance: Redis/Valkey pub/sub channels cross logical database indexes.
From `apps/api`, run `pnpm exec tsx scripts/realtime-load.ts`. It creates,
migrates and removes a uniquely named local qualification database, and starts
separate API processes for legacy/multiplexed measurements. Optional
`REALTIME_LOAD_CLIENTS` (1–600), `REALTIME_LOAD_DURATION_MS` (10–120 seconds),
`REALTIME_LOAD_OUTPUT`, and `REALTIME_LOAD_DATABASE_URL` configure only this
local harness. It never targets a deployed API or resets an existing database.
The 600-client default runs 30 seconds per mode, carries three logical scopes,
measures one identity/project burst and foreground recovery of 10% of instances.

Results are stored in [realtime-load-results.json](./realtime-load-results.json).
Socket/heartbeat savings do not imply proportional database or total CPU savings:
event delivery and authoritative refetch demand remain, while multiplexed
reauthorization adds database work. Read errors are reported explicitly; this
harness is transport qualification, not a full production-capacity sign-off.
The common-topic limit is raised to 2,000 for this run because the default 500
would reject 600 consumers of the same domain even after multiplexing.

The standalone local 600-client run recorded:

| Measurement | Legacy | Multiplexed |
| --- | ---: | ---: |
| Peak physical sockets | 1,800 | 600 |
| Logical attachments | 1,800 | 1,800 |
| Heartbeat writes over ~30 seconds | 1,800 | 600 |
| Event writes | 1,200 | 1,200 |
| Controlled transport reopens | 180 | 60 |
| API RSS peak (MiB) | 310.1 | 287.7 |
| API authoritative refetch attempts | 1,320 | 1,320 |
| Refetch successes | 362 | 330 |
| Refetch HTTP 429 / transport errors | 907 / 51 | 698 / 292 |
| Delivery/heartbeat authorization checks | 0 | 1,800 |

The synchronized read burst overloaded local finite-request admission in both
modes. This demonstrates the socket/heartbeat reduction, **not** readiness for a
600-client refetch burst. Refetch demand is unchanged; admission/refetch recovery
needs separate event-day qualification. RSS is a noisy process peak across two
runs, not a proportional memory/CPU saving claim.

Keep all legacy endpoints for installed mobile compatibility. Deploy API support
before new clients, monitor physical/logical gauges, access-check load, refetch
errors and reconnect rates, and retire legacy endpoints only after supported
installed versions permit it. The minimum supported build is
`MOBILE_MIN_BUILD` (see [mobile-release](./mobile-release.md#minimum-supported-build));
the web client no longer uses these endpoints and subscribes with
`REALTIME_SCOPES` values only (`useEventSource`/`useLiveReload` take a scope).
