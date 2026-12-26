# Mobile: API endpoints and schema it relies on

Module map: [`api-reference.md`](../api-reference.md).

## Schema

The current schema uses the independent `roles.event_access`
flag, its `role_seed_defaults` snapshot, and the `user_event_access` canonical
read projection. A user is entitled only when
their account is active and non-anonymized and at least one assigned,
non-deleted role has the flag enabled; visibility and capabilities do not
change that result. The schema includes the role, user, ticket, and wallet-pass
state needed to keep already-approved app builds working. `push_tokens` is
defined in the consolidated baseline and written through the route
below.

## Endpoints and hooks

- Requests with a JSON body go through `apiMutation` (`lib/api-mutation.ts`), or spread `jsonBody`
into `apiFetch`'s options when they need more, such as an `Idempotency-Key`. What a `catch` receives
becomes an `Error` with `toError` (`lib/to-error.ts`). `pnpm check:patterns` rejects other copies.
- `POST /api/me/push-tokens` (`apps/api/src/modules/notifications/routes/push-tokens.ts`)
— upserts the caller's Expo push token; re-registering the same
token (app restart, re-login) reassigns it rather than duplicating rows.
Sign-out calls `POST /api/me/push-tokens/unregister` (`lib/push.ts`, a
sign-out listener) so queue calls, activity reminders and challenges fall back
to email for someone with no device. Those categories' email is opt-in while a
device is registered (see `docs/notifications.md`); the first-run screen
`/notification-onboarding` (`components/notification-onboarding-screen.tsx`,
prompted from the root layout) asks once, and Account → Notifications has a
row for queue calls (email only) and challenges.
- `expo()` plugin on the Better Auth instance
(`apps/api/src/modules/identity/auth.ts`), paired with the client's
`expoClient()` (`apps/mobile/lib/auth-client.ts`) — overrides the Origin
header on the app's auth requests to `MOBILE_APP_SCHEME://` (config env var,
default `hackos`), which must be in `trustedOrigins` for mobile sign-in to
pass Better Auth's origin check.
- `preparePush` (`apps/api/src/modules/notifications/channels/push.ts`) includes `category` and `template` alongside the template `vars` in every
push message's `data` field, so a client can route a tap or decide whether
to refetch without guessing from the vars shape. The queue pre-alert uses the `queue.precall` template through the shared `notify()` helper.
- The app also calls:
`GET /api/me` (capabilities + language + badgeId + canonical
`visibleRoleName` + role-derived event access),
`GET /api/public/activities`
(schedule), `GET /api/queue/me` (H38 status), `GET /api/me/ticket` (including
the active account-specific Apple Wallet serial number for each purpose) +
`GET /api/me/wallet/apple/:purpose.pkpass` + `GET /api/me/wallet/google/:purpose`
(H28), `GET`/`PUT /api/me/notification-preferences` (H51).
- `GET /api/scanner/snapshot` — capability-guarded, replace-all seed for the
device SQLite store. It contains only the lightweight person cards, an
authenticated photo URL for every person with an account photo (staff see
it regardless of the public profile's photo switch),
ticket and current/revoked badge mappings, scannable activities, meal/activity
scan counts, last door state, and the current `eventAccess` entitlement
needed by H22-H26. Ticket tokens are included only while the person's live
role set grants event access. A full snapshot
is deliberate: badge-history values have no individual timestamp, and a
complete replacement guarantees convergence after any missed refresh.
The device keeps that snapshot in its encrypted, account-scoped SQLite cache;
identical roster content is not rewritten just because its generation time
changed. The snapshot includes eligible staff and non-staff accounts alike.
Accounts in `removal_pending` and deleted/anonymized accounts (H54,
`users.account_state`) are excluded, so an erased profile never syncs to a
scanner and never resolves through
`/api/logistics/people/search` — even by a still-active badge or ticket.
- `GET /api/logistics/scan-log` (`apps/api/src/modules/logistics/scan-log.ts`)
— paginated, most-recent-first feed unioning accreditation check-ins,
presence door-scans, and activity/meal scans by the *actor* who performed
them (extends H22-H27; not a new story). Defaults to the caller's own
scans; a scan-capable operator without `LOGISTICS_STATS` may only request
their own `staffId`. Backs the mobile "scan history" screen
(`components/scan-log-screen.tsx`), reachable through a route on top of the
screen that launched it: `app/(tabs)/others/scan-log.tsx` from Statistics and
`app/scan/scan-log.tsx` from the scanners' sync queue. Keeping both
thin routes prevents Account from switching to the Scanner tab and leaves
each history screen with a working native back action. Each
entry includes the person, exact timestamp, scan source, badge/method,
activity/category, door direction, and operator notes where available.
Tapping an activity or door entry opens that person's presence timeline with
the exact log highlighted, where an operator with `presence:scan` can edit or
delete it. The profile automatically scrolls the matching signal into view.
The shared person screen is mounted in the stack that owns the
history (`others/person/[id]` or `scan/person/[id]`), so Back returns to the
filtered history instead of switching tabs.
- `GET /api/me/logistics/stats` — the caller's own accreditation/presence/
activity scan counts plus total, distinct people, first and most recent
scan, UTC-hour buckets with the busiest hour, night scans (00:00-05:59 in
the event's time zone) and the caller's rank among scanning staff (a
position and a field size, no other staff identities), shown in the
operator Statistics operations hub. That hub also links to the
full scan history. Local queue reconciliation has its own dedicated
operations screen. `GET
/api/logistics/stats/by-staff` is the `LOGISTICS_STATS`-gated cross-staff
ranking (web `/logistics/stats`, "Staff ranking" section), and `GET
/api/exports/staff-scan-stats.csv` (`exports:run`) exports the same data.
- `GET /api/scanner/role-stats` — Confirmed/Accredited/Inside counts for the
scanner home screen's stats tiles, broken down by role and capability-holder
status (people sharing a role remain separate buckets when only some hold
capabilities), using the same role
classification `/api/scanner/snapshot` uses (`apps/api/src/modules/logistics/stats.ts`).
"Confirmed" means accreditation-eligible, not the raw application
`confirmed` flag: it is the person's live role-derived `eventAccess` bit
(`isAccreditationEligible` in `lib/scanner-group-filter.ts` mirrors this
server-side rule for the offline fallback below). "Inside" reuses
`occupancyEstimate()` rather than re-deriving presence semantics. It is a
direct read from the authoritative API, so the client avoids pulling and
recomputing from the full roster snapshot on every refresh. The scanner
home screen (`components/general-scanner-screen.tsx`) also opens the
logical logistics scope in the shared `/api/realtime/stream` transport
(`lib/server-events.ts#startLogisticsEventStream`) and refetches on any
`LOGISTICS_ACCREDITED`/`LOGISTICS_PRESENCE_SCAN`/`LOGISTICS_ACTIVITY_SCAN`/
`LOGISTICS_MEAL_SCAN_BATCH` event, so one device's scan updates every other
device's tiles within about a second without polling. If the request fails,
the previous server counts are discarded and the screen falls back to
computing the same three numbers from the local SQLite roster — an approximation, since a stale snapshot's
`lastPresenceKind` can lag the authoritative server-side occupancy
estimate. The scanner uses the same roster-derived role options and exact
role matching as the People directory, including custom roles. Its persisted
multi-select role filter stays open across taps, scrolls within the available
screen height, and scopes which rows get summed into the tiles. The selection
is saved via `expo-secure-store` so it
survives app restarts. Scanner and personal scan statistics refresh on focus.
- `idempotencyGuard` (`apps/api/src/lib/idempotency.ts`) reclaims a
first-execution record whose `response_status` has been NULL for more
than 30s, instead of 409ing "still in flight". Mobile scanners
reuse the persisted local scan id as the `Idempotency-Key` on every retry
(`lib/scanner-model.ts`), so a first execution interrupted by a dropped connection or restart can be retried.
A 5xx from the first execution is never persisted as the replayed
result either (`idempotencyOnSend` releases the record instead of
storing it).
