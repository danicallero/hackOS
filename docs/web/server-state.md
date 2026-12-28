# Browser server state and realtime

Part of the [web conventions](../../apps/web/README.md).

## Browser server state

`lib/server-state.ts` is the small shared policy for authenticated read models,
not a second session or reconnect system. `SessionProvider` sets its identity
boundary; each resource key then has one in-flight request and a short-lived
cached response. Callers pass `AbortSignal` through to API reads and invalidate
the exact key after a successful mutation or matching SSE signal. A confirmed
sign-out, like an identity change, drops every old entry and ignores a late
old-cookie profile response. The cache is only a browser deduplication
layer: API reads remain the authoritative Postgres projection.

Browser JSON GETs have a 12-second deadline that covers both response headers
and the body. Coalesced reads share that deadline and a retry starts a fresh
request. The deadline is shorter than the live-query fallback poll so a stuck
initial load can show an error before the next poll.

### Events never starve a read

Realtime signals can arrive faster than a read completes (event days), so an
event must never abort or discard the read in flight: the screen would keep its
skeleton for as long as the events last. `useLiveQuery` and
`useServerResource` (`reload`, `refresh`) call `expireServerState(key)`: the current read
finishes and paints, readers that arrive later wait for a newer one, and one
trailing read follows. The `useLiveQuery` debounce waits at most 1 s (or
`jitterMs` when longer). `useLiveReload` waits for the promise its loader
returns, so return it (`load`, never `() => void load()`), and give
it `refresh`, not `reload`, from `useServerResource`: `refresh` keeps a failure
on screen until the new result instead of going back to the skeleton.

`invalidateServerState(key)` aborts, and is for local mutations. Readers of the
same key that were waiting on the aborted request get its replacement, or the
value the mutation wrote, instead of an `AbortError`. It also tells every open
view of that key to read again.

### Actions that end late (#2120)

An Undo, a Retry or a pending reload can run after its view closed or moved to another key.

- A read pins its fetcher to its key (`hooks/use-keyed-fetcher.ts`).
- `reload`, `refresh` and `refetch` of a key no longer shown only invalidate it, and leave
  the view on screen alone.
- An Undo writes the scope it captured and invalidates its key; it never depends on state
  of the component that offered it.

### Viewed edition

`lib/viewed-edition.ts` holds the edition this tab views (`null` = the current edition), in memory only, so every load and sign-in starts in the latest active edition. `lib/api.ts` sends `X-Edition` on JSON, upload and download requests only for a non-current edition and never shares an in-flight GET across a switch. `setViewedEdition` drops every cached read (`invalidateAllServerState`) and `SessionProvider` refetches `/api/me`, so capabilities and navigation follow the edition. `hooks/use-editions.ts` reads `/api/me/editions`; the account-menu selector and the closed-edition shell notice (`EditionNotice`) build on it. Realtime streams cannot carry the header and stay user-scoped. `<img>` and `<video>` cannot either: a route that serves them opts in to `?edition=` (`takesEditionInQuery`), as campaign files do.

### One read pattern (#1003)

Every authenticated read goes through `lib/server-state.ts`: use
`useLiveQuery(fetcher, stream, events, { resourceKey })` when SSE events should
refresh it, or `useServerResource(key, fetcher)` for a plain read (dictionaries,
meal plan). `resourceKey` is required and must contain every parameter the
fetcher uses; entries are scoped to the signed-in identity, dropped on identity
change, shared by concurrent readers and reused for 30 seconds. A caller's own
`refetch()`/`reload()` bypasses the cached value. When a change also
reaches views that are not mounted (a list behind its detail page), call
`expireServerStatePrefix(prefix)`: those entries stay paintable but their next
read goes to the API. One endpoint, one key: the public event, challenge and application feeds
have their keys and fetchers in `lib/public-content.ts`; reading the same URL
under another key (or raw `api.get`) makes a second request on the same page
(#1227, enforced by `public-content.test.tsx`). The member's project list and invitations are one entry
(`MY_PROJECTS_KEY`, read by `fetchMyProjects`), dropped by
`invalidateProjectReads`, which every project mutation already calls. The diary
has two entries, the people list shared with a person's page and the sponsor
collection (`lib/diary.ts`). A local edit writes its response into the relevant
read model. Diary scans invalidate both entries. The collection also refreshes
on sponsor-domain events, including changes to stand availability. Venue-screen
announcements and the public schedule have shared readers in
`lib/public-content.ts`. TV control and its draft preview share reads in
`lib/tv.ts`. A control-page remount reuses fresh data. TV events and Retry
force a read, and control mutations store the response. The embedded `/tv`
mirror is a separate document with its own kiosk reads and invalidation
lifecycle (#1495).

Event settings and the shirt size manager share one settings resource.
Settings forms keep their draft separate from cached server data. Successful
saves update the relevant snapshot, and content events refresh event settings
and notification automation. Device revocation refreshes the session list.
Invitation and membership reads refresh after their mutations and on the
existing identity or sponsor signals. Grant rule changes refresh the edited
role and invalidate the all-roles view. For reads with no matching domain
signal, changes made in another browser are picked up when the cache expires
and the screen is reopened (#1503).

Do not add module-level
caches or `useEffect` + `api.get` reads, and never turn a failed read into an
empty or hard-coded list: expose `error` and render `ContextualError` with
that `error` and `onRetry`.

`useServerResource` returns `data`, `error`, `loading` and a stable `reload`
callback (plus `mutate` for a mutation response). It only applies a result to
the mounted resource key, so a late response cannot replace a newer parameter's
data or update an unmounted component. `reload()` expires the exact key;
when there is no data it returns to the loading state, while an existing result
stays visible during refresh. Use it for one-resource reads with a complete key.
A page that owns its own loader (form state it must not clobber, optimistic
local rows) keeps a `load()` callback and adds `useLiveReload(scope, events,
load)`, which calls it once per debounced burst of events; there is no nonce to
thread through an effect.

The food-intolerance dictionary follows this shared pattern through
`useFoodIntolerances()` for mounted readers and `getFoodIntolerances()` for
one-shot reads. The libraries managers (universities, degrees, intolerances) read through
`useLibraryList`, a `useLiveQuery` over the logistics domain; an edit calls its
`refetch()`, which bypasses the cached value. The schedule editor and event settings subscribe to the content stream
and merge new server values into open forms while keeping fields the user has
changed.

### Cached-first reads (stale-while-revalidate)

A remount must not flash a loading state for data the user already saw.
`peekServerState(key)` returns the last settled value (up to five minutes old,
even past the 30 s reuse window) and never starts a request;
`revalidateServerState(key, fetcher)` always reads the API, joins an in-flight
read and replaces the cache. The previous value stays peekable while the new
read runs and is dropped by `invalidateServerState` or an identity change.
`useServerResource` and `useLiveQuery` paint the peeked value on their first
render (no `loading`) and revalidate in the background; if that revalidation
fails the painted data stays and no error replaces it. Pages that still own a
hand-written loader (challenges, enterprises, applications, schedule)
seed their state from `peekServerState` and load through
`revalidateServerState`. `lib/list-resources.ts` holds
each main list's key and request so the page and the navigation warm-up
(`warmRoute`, called from sidebar links on hover/focus and gated by the viewer's
capabilities) share one cache entry. Tests that mount a cached page must call
`resetServerStateForTests()` in `beforeEach`.

### Background refresh failures

A failed background refetch must not look like a failed first load (event-day
429s would blank the screen). `useLiveQuery` applies this itself: once data is
painted, a failed refetch keeps `data`, flips `stale` on and retries with
exponential backoff (5 s doubling to 60 s) until a read succeeds. Render
`StaleDataNotice` from `stale` with `staleError`, and show `ContextualError` (or "not found") only
when `data` is null or `isNotFoundError(error)` (from `@/lib/api`; a 404 is
definitive even over loaded data). Keep user-local state such as selections and
reconcile it against new rows with the "adjust state while rendering" pattern
(never clear it). No toast per failed refetch.

## Realtime

Realtime readers share one authenticated fetch/SSE transport per tab through
`lib/sse-broker.ts`, with canonical identity owned by `SessionProvider` and
100 ms scope-union coalescing. `useEventSource`, `useLiveReload` and `useLiveQuery` take a
`REALTIME_SCOPES` value (`domainScope(topic)` / `reviewScope(id)` for the
parameterized ones), never a stream URL; recovery and sequence gaps stay scope-specific. Public TV uses one
payload-free stream. See [realtime transport](../realtime-transport.md)
for the contract, bounds, revocation and migration behavior.

## Shared client models (#1001)

Pure schedule/announcement form models, localized content resolution, presence
math, role/category labels, timezone-store behavior and account-removal progress
parsing live in `packages/shared` (#1001). Keep web rendering, storage and
`datetime-local` conversion here. See [shared client models](../notifications.md#shared-client-models-1001)
for drift decisions and fallback orders.
