# API: realtime and caching

How a change reaches open screens over SSE (#892), what clients do when they miss an event, and the read
cache behind the public screens. Part of the [API reference](README.md).

## The rule

An event says that something changed. The client then reads the data again from the API. There is no
replay, so a lost event never leaves wrong data behind, only late data.

`broadcast(topic, EVENT, data)` in `src/lib/sse.ts` publishes to `sse:<namespace>:<topic>` in Valkey.
Every API replica listens and passes the event to its own clients, so any replica can serve any client.
Call it after the transaction commits.

- Names live in [`packages/shared/src/events.ts`](../../packages/shared/src/events.ts), never inline.
- Every successful `POST`, `PUT`, `PATCH` or `DELETE` emits an empty `domain.changed` by itself. The path
  of the route decides the topic, in `src/lib/sse-routing.ts`: a new module needs its rule there. `audit`
  is always included. A handler that changed nothing sets `req.domainUnchanged`. There is no topic that
  means "refresh everything".
- Services that need more detail (queue, scans, content) emit their own event.
- The public topics `public-tv` and `public-content` accept only an empty `data.changed`, and `broadcast`
  throws on anything else. Private changes, such as sponsors editing their winners, emit nothing public.
- `broadcast` never fails a request that already saved: without Valkey it logs the error.

## Streams

Signed-in clients open one connection per browser tab or app, `GET /api/realtime/stream?scopes=…`, with
up to 16 scopes. Tabs do not share it. Every scope must be allowed before the response opens: a malformed
one answers 400, no session 401 and a missing permission 403.

| Scope | Who may open it |
|---|---|
| `personal` | Any active account. The server takes the user from the session |
| `queue` | `queue:operate`, `queue:admin` or `judge:panel` |
| `logistics` | Any capability to scan, `logistics:stats`, `schedule:read` or `schedule:manage` |
| `exports` | `exports:run` |
| `review:<entry id>` | Whoever may judge that entry |
| `domain:applications`, `domain:projects`, `domain:identity`, `domain:sponsors` | Any signed-in account. The event is empty |
| `domain:directory` | Anyone with event access |
| `domain:helpdesk` | `helpdesk:offer`, `helpdesk:request` or `helpdesk:coverage` |
| `domain:logistics` | Those of `logistics`, and `intolerances:manage` |
| `domain:campaigns` | `campaigns:read`. State and progress of renders, never the text of a piece (#1420) |
| `domain:audit` | `audit:read` |
| `domain:tv` | `tv:control` |
| `public-tv`, `public-content` | Any signed-in account |

Accounts of the review workspace get the test version of `queue`, `logistics` and `review`, without
asking for it.

TV screens open `GET /api/tv/stream`, without a session. The older routes (`/api/queue/stream`,
`/api/queue/me/stream`, `/api/queue/entries/:entryId/stream`, `/api/events/stream`,
`/api/content/stream`, `/api/logistics/stream`, `/api/exports/stream`) stay for installed apps. New code
uses `/api/realtime/stream`.

## Missed events

Each topic numbers its events. The client keeps the last number of each scope and reads again:

- one scope, when a number is skipped;
- all its scopes, when it connects again or the app comes back to the foreground.

The server also closes a stream so that the client reads again: when it skipped an event because the
client was reading slowly, and when the connection to Valkey was lost and recovered.

After a failure the client waits 1 s, doubles it up to 30 s and adds a little randomness. It respects a
longer `Retry-After`, and goes back to 1 s only after a stream that lasted 10 s: each reconnection reads
every live screen again, so a stream that opens and drops has to slow down.

Screens ask on a timer only while their scope is disconnected.

## Changing scopes

The client is `packages/shared/src/realtime-client.ts`. The web wraps it in `sse-broker.ts` and the app in
`server-events.ts`.

- **Joining a scope reopens the stream**, because the server authorizes the whole set before answering.
  Changes within 100 ms go together. A reopen that finishes in under 2 s is planned and does not make
  the queries that stay read again (#1227).
- **Leaving a scope does not reopen it** (#1494), so moving between pages settles on one connection. The
  scopes nobody uses are dropped after 5 minutes, or at the next connection.
- **A 401 or 403** with leftover scopes is tried once more without them, because a scope the account lost
  must not block the others. If the scopes in use are refused, it stops until they or the account change.
- **Signing out or changing account** closes the stream and discards its cursors.
- **In the background** the app closes it, and opens one again when it comes back.

## Revocation

The server checks the session, the account, the capabilities and the relation with each scope **before
each delivery** and every 25 s. If one scope is no longer allowed, or the database does not answer, it
closes the whole connection.

After a change of roles, companies, project members, applications or event access, the people affected
get `user.session.changed` on their personal scope and read their session again
(`lib/session-invalidation.ts`). That list is taken before and after the change, so it includes whoever
was removed.

## One namespace per environment (#897)

Valkey channels are shared by all the logical databases of an instance: another number in `VALKEY_URL`
separates the keys, **not the messages**. Set a different `SSE_NAMESPACE` in each environment that shares
a Valkey, and the same one in every API and worker of an environment. It accepts letters, digits, `_` and
`-`, up to 128. Without it, `NODE_ENV` is used. Tests use one per process.

Change it in the API and the workers at once: a publisher and a listener with different names do not see
each other. It routes messages and protects nothing from someone with the Valkey password.

## Deployments (#1327)

A replica that is stopping refuses new streams with 503 and closes its own at random moments within
`SSE_DRAIN_SPREAD_MS` (5 s). Each client connects to the new one about a second later and reads again.

## Limits and metrics

- `SSE_MAX_CONNECTIONS_GLOBAL`, `_PER_TOPIC` and `_PER_CLIENT` answer `429` before the stream opens
  ([values](../operations/env-vars.md#api-and-worker)). A shared connection counts once in the total and
  per client, and once in each of its topics.
- A client that does not drain its socket within `SSE_WRITE_TIMEOUT_MS` is disconnected.
- Streams do not take a slot of [request admission](request-admission.md).

| Metric | Counts |
|---|---|
| `hackos_sse_local_connections` | Connections, by lane. A shared one has `topic="multiplexed"` |
| `hackos_sse_local_subscriptions` | Scopes attached to them |
| `hackos_sse_writes_total`, `hackos_sse_write_bytes_total` | What was written |
| `hackos_sse_reauthorizations_total{outcome}` | Checks before delivering |
| `hackos_sse_rejections_total` | Streams refused by a limit |
| `hackos_sse_disconnects_total{reason}` | Closures: `missed_events`, `shutdown` and others |

`POST /api/telemetry/refetch-storm` lets the web report bursts of repeated reads. It accepts only closed
values and counts, never an identity, URL or free text.

To compare versions under load, run `pnpm exec tsx scripts/realtime-load.ts` in `apps/api`, without tests
or other publishers on the same Valkey. It creates and deletes its own local database. Options:
`REALTIME_LOAD_CLIENTS` (1 to 600), `REALTIME_LOAD_DURATION_MS`, `REALTIME_LOAD_DATABASE_URL` and
`REALTIME_LOAD_OUTPUT`; point the last one outside the repository.

## Shared read cache (H18, H45, H47)

`src/lib/shared-cache.ts` keeps in Valkey the answers that are the same for everybody. When several
requests miss the same key, one computes it and the others wait. Without Valkey each one computes its
own.

`broadcast()` empties the namespaces of its topic before publishing (`CACHE_NAMESPACES_BY_TOPIC`), so the
clients that an event wakes never read the old answer. The time to live only covers changes of the clock
that emit no event.

| Namespace | Routes | Emptied by | Lives |
|---|---|---|---|
| `gallery` | `/api/public/projects`. The viewer's own projects are read live | `projects`, `directory`, `public-content` | 30 s |
| `content` | `/api/public/activities` (by set of audiences), `/api/announcements/public`, `/api/public/event` | `content` | 15 s |
| `public-content` | `/api/public/sponsors`, `/api/public/challenges` | `sponsors`, `public-content`, `public-tv` | 15 s |
| `tv` | `/api/tv/rooms`, `/api/tv/mode`, `/api/tv/config`, `/api/tv/github`, `/api/tv/pulse`, `/api/tv/connections` | `queue`, `tv`, `public-tv`, `content` | 2 to 15 s |

- Cache only an answer that is identical for every viewer of the key.
- Never cache reads of one person, such as `/api/queue/me`.
- A test that changes these tables with SQL calls `invalidateSharedCache`. `truncateAll` already does.

So that a change does not make everybody ask at once, galleries wait a random time of up to 3 s before
reading, and TV screens up to 250 ms.

The public catalogs (`/api/public/universities`, `/api/public/degrees`, `/api/public/food-intolerances`)
use `Cache-Control: public, max-age=60, stale-while-revalidate=300` instead (#1227). Staff pages read them
with `cache: "no-cache"` to see their own edits.
