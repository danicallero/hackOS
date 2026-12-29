# Browser server state and realtime

How the web reads the API, shares and refreshes what it read, and reacts to live events. How events travel:
[realtime](../api/realtime.md).

## One read pattern (#1003)

Every signed-in read goes through `lib/server-state.ts`:

| Read | Hook |
| --- | --- |
| Refreshed by events | `useLiveQuery(fetcher, scope, events, { resourceKey })` |
| Plain, one resource | `useServerResource(key, fetcher)`: `data`, `error`, `loading`, `reload`, `refresh`, `mutate` |
| A page with its own loader, because it holds typed text or local rows | A `load()` callback with `useLiveReload(scope, events, load)` |

- The key holds every parameter the fetcher uses. Readers of the same key share one request and reuse its
  answer for 30 seconds.
- **One endpoint, one key.** Reading the same URL under another key, or with `api.get`, asks twice on the same
  page (#1227). Public event, challenge and application reads have theirs in `lib/public-content.ts`, the main
  lists in `lib/list-resources.ts`, the member's projects in `MY_PROJECTS_KEY` and Contacts in `lib/diary.ts`.
- No module-level caches and no `useEffect` with `api.get`.
- **A failed read is never an empty or fixed list.** Render `ContextualError` with its `error` and `onRetry`.
- Entries belong to the signed-in account. Changing account or signing out drops them all, and ignores an
  answer that arrives late.
- JSON reads end after 12 seconds, headers and body included. That is less than the 15 seconds between the
  reads made while the stream is down, so a stuck first load shows its error before the next one.
- The cache only avoids repeated requests. The API stays the source of truth.

## After a change

| Situation | Call | Effect |
| --- | --- | --- |
| This tab changed the resource | `invalidateServerState(key)`, or `mutate` with the response | Aborts the read in flight; open views of the key read again. Readers waiting get the new read or the written value, not an `AbortError` |
| An event says it changed | `expireServerState(key)`, already inside `useLiveQuery` and `useServerResource` | The read in flight finishes and paints; later readers get a newer one |
| Views that are not mounted also change, such as the list behind a record | `expireServerStatePrefix(prefix)` | They can still paint, but their next read goes to the API |

**Events never stop a read.** On event days they arrive faster than a read completes. If each one aborted it,
the screen would keep its skeleton for as long as they last. So `useLiveQuery` groups them but waits 1 second
at most (or `jitterMs`, when longer), and `useLiveReload` waits for the promise of its loader. Return that
promise (`load`, never `() => void load()`) and give it `refresh`, not `reload`: `refresh` keeps a failure on
screen until the new result, `reload` goes back to the skeleton.

**Actions that end late (#2120).** An Undo or a retry can run after its view closed or changed key.

- A read pins its fetcher to its key (`hooks/use-keyed-fetcher.ts`).
- `reload`, `refresh` and `refetch` of a key no longer shown only invalidate it.
- An Undo writes the scope it captured and invalidates its key. It never depends on the state of the component
  that offered it.

**Forms** keep their draft apart from the cached data. When an event changes an open form, new values enter
only in the fields the person has not touched. Data without an event of its own shows changes from another
browser when its entry expires and the screen opens again (#1503).

## Cached-first reads (stale-while-revalidate)

Going back to a page never flashes a loading state for data already seen. On their first render
`useServerResource` and `useLiveQuery` paint the last value, up to 5 minutes old, and read again in the
background.

- `peekServerState(key)` returns that value and never starts a request. `revalidateServerState(key, fetcher)`
  always reads the API. A page with its own loader (Schedule) uses both.
- `warmRoute` reads a list when its sidebar link is hovered or focused, only for who can open it.
- Tests that mount a cached page call `resetServerStateForTests()` in `beforeEach`.

## Background refresh failures

A failed refresh never looks like a failed first load: under many 429s it would blank the screen. With data
painted, `useLiveQuery` keeps it, sets `stale` and tries again after 5 seconds, doubling up to 60 (#1012).

- Render `StaleDataNotice` from `stale` with `staleError`, and no toast for each failure.
- Show the full error only when `data` is null or `isNotFoundError(error)`. A 404 is final even over loaded
  data.
- Keep the person's selection, and adjust it to the new rows while rendering.

## Realtime

One authenticated stream per tab serves every reader (`lib/sse-broker.ts`). `useEventSource`, `useLiveReload`
and `useLiveQuery` take a `REALTIME_SCOPES` value, or `domainScope(topic)` and `reviewScope(id)`, never a
stream URL. The TV uses the public stream, which carries no data. The `/tv` view inside the control page is a
separate document with its own reads (#1495).

## Viewed edition

`lib/viewed-edition.ts` holds the edition this tab shows (`null` is the current one), in memory only, so every
load starts in the current edition ([editions](../features/editions.md)).

- `lib/api.ts` sends `X-Edition` only for another edition, and never shares a request in flight across a
  change.
- `<img>` and `<video>` cannot send the header: a route that serves them accepts `?edition=`
  (`takesEditionInQuery`), as campaign files do.
- `setViewedEdition` drops every cached read, and `/api/me` is read again, so capabilities and navigation
  follow the edition.
- Streams cannot carry the header and stay with the account.

## Models shared with the app (#1001)

Pure models (schedule and announcement forms, presence math, role and category labels, localized text) live in
`packages/shared`. Rendering, storage and `datetime-local` conversion stay here. Fallback orders: [shared
client models](../features/notifications.md#shared-client-models-1001).
