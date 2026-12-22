# API: realtime and caching

Part of the [API reference](../api-reference.md).

## Realtime (SSE)

`broadcast(topic, EVENT, data)` from `lib/sse.ts` publishes to
`sse:<namespace>:<topic>` in Valkey; every API instance relays to its own locally
connected clients, so TVs and operator panels stay live across a
horizontally-scaled API tier. Event names live in
[`packages/shared/src/events.ts`](../../packages/shared/src/events.ts), never as
inline strings. CRUD mutations emit payload-free `domain.changed` signals on
their owning authenticated domain topic (`applications`, `projects`,
`identity`, `sponsors`, `logistics`, or `audit`); there is no global refresh topic. Consumers refetch
Postgres-backed read models after their own topic fires. Public/TV/content
streams receive only a narrow, payload-free "something changed" mirror of the
relevant domain event and refetch their own sanitized projection — they never
see the operational payload. A reconnect, detected per-topic event-id gap, or
account/foreground lifecycle change also triggers an authoritative refetch;
SSE is a freshness hint rather than a replay store. See `architecture.md` §5
for the fan-out diagram and `background-workers.md`'s "Queue and public-screen
streams" section for exactly which stream sees what.

The web client scopes its small, in-memory read deduplication cache by the
existing session identity. It aborts and drops that browser-only state on an
identity change; successful writes and matching SSE signals invalidate exact
resource keys before the next authoritative API read. Postgres stays the source of truth.

`apiFetch` also coalesces identical GETs that are in flight at the same moment into
one network request (each caller gets its own copy and its own abort), and the shared
public event/challenge/sponsor feeds go through `apps/web/src/lib/public-content.ts`, which reuses
the 30 s server-state cache (#1227).

A scope join or leave reopens the single multiplexed stream; when the reopen
finishes within 2 s it is treated as planned and does not fire `reconnect`
resyncs, so existing live queries are not refetched on every navigation (#1227).

The near-static public pickers (`/api/public/universities`, `/api/public/degrees`,
`/api/public/food-intolerances`) send `Cache-Control: public, max-age=60,
stale-while-revalidate=300` (#1227). Staff catalog managers read them with
`cache: "no-cache"` so an edit shows immediately.

## Multiplexed realtime transport (#892)

Authenticated web/native readers share `/api/realtime/stream` with independently
authorized logical scopes, per-topic cursors and scoped authoritative recovery.
TV retains one public payload-free stream for all rendered domains. Legacy
endpoints remain available for installed clients. Physical connection budgets
and gauges count the shared response once; logical attachments and access-check
load remain separate. See [realtime transport](../realtime-transport.md) for the
scope/authorization table, lifecycle, revocation, metrics and 600-client results.

## Shared read cache (H18, H45, H47)

`src/lib/shared-cache.ts` is a Valkey read-through cache with single-flight:
concurrent misses for the same key compute once (in-process promise plus a
Valkey lock) and the rest read the stored result; Valkey being down only skips
the cache. `invalidateSharedCache(namespace)` bumps a version so the whole
namespace becomes unreachable; every key also has a short TTL as a backstop for
clock boundaries that emit no event. `broadcast()` invalidates namespaces by
topic (`CACHE_NAMESPACES_BY_TOPIC` in `lib/sse.ts`), so an SSE signal that makes
clients refetch finds the cache already empty and the first refetch repopulates it.

| Namespace | Endpoints | Invalidated by topics | TTL |
|---|---|---|---|
| `gallery` | `GET /api/public/projects` (the viewer's own projects are read live) | `projects`, `directory`, `public-content` | 30 s |
| `content` | `GET /api/public/activities` (keyed by audience set), `/api/announcements/public`, `/api/public/event` | `content` | 15 s |
| `public-content` | `GET /api/public/sponsors`, `/api/public/challenges`, `/api/tv/winners` (published winners, after the per-viewer gallery check) | `sponsors`, `public-content`, `public-tv` | 15 s |
| `tv` | `GET /api/tv/rooms`, `/api/tv/mode` (2 s), `/api/tv/config` (15 s), `/api/tv/github` and `/api/tv/pulse` (15 s), `/api/tv/connections` (15 s, connections graph, #934/#935; person names only where the wall can draw them; company nodes carry the public sponsor `logoUrl`/`logoNegativeUrl`) | `queue`, `tv`, `public-tv`, `content` | 2–15 s |

The live queue is never delayed by the cache: every queue event invalidates `tv`
immediately (the TTL is only a backstop), per-user queue reads (`/api/queue/me`)
are not cached, and queue-driven refetches have no jitter (wall displays spread by at most 250 ms).

Only cache responses that are identical for every viewer in the key. Tests that
change these tables with direct SQL call `invalidateSharedCache`; `truncateAll`
already does.
