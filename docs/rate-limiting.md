# Rate limiting (#538)

Distributed, Valkey-backed rate limiting across every API replica — the shared
primitive, endpoint classes, fail-open behavior, and the trust-proxy
requirement it depends on.

## Shared primitive

`apps/api/src/lib/rate-limit.ts` exports `consumeRateLimit(bucket, key, rule)`:
a Valkey fixed-window counter, keyed `ratelimit:<bucket>:<key>`, capped at
`rule.max`. Each hit runs `INCR` and `EXPIRE key window NX` in one `MULTI`:
the expiry starts a window when the key has no TTL and repairs a counter left
without one, while `NX` preserves an existing window. Because the counter
lives in Valkey rather than process memory, the limit is shared across every
API replica — the concrete requirement behind this whole issue.

`rateLimitGuard(bucket, rule, keyOf)` wraps it as a Fastify preHandler that
throws `TooManyRequestsError` (429, `retry-after` header) on rejection —
composed into a route's `preHandler` array exactly like `idempotencyGuard` or
a capability check. IP-keyed guards can run first; authenticated user-keyed
guards run after authentication. Project invitation replays also run the
idempotency guard first so a successful retry does not spend the invitation budget.

Better Auth's own built-in rate limiter (covering every `/api/auth/*` path)
is pointed at the same Valkey instance via a small adapter
(`apps/api/src/modules/identity/rate-limit-storage.ts`) implementing its
`customStorage` interface, delegating the atomic step to the same
`consumeRateLimit` primitive — one implementation, one set of metrics,
whether the route is Better Auth's own or this app's.

## Endpoint classes and limits

| Class | Routes | Limit | Key | Configurable? |
|---|---|---|---|---|
| Better Auth baseline | any `/api/auth/*` path not listed below | 60/60s | client IP | fixed |
| sign-in account | `POST /sign-in/email` | 10/5min | normalized email (SHA-256 hashed in the Valkey key) | fixed |
| sign-in IP ceiling | `POST /sign-in/email` | 300/5min | client IP | fixed |
| sign-up | `POST /sign-up/email` | 30/hour | client IP | fixed |
| password-reset request | `POST /request-password-reset` | 10/hour | client IP | fixed |
| password-reset consume | `POST /reset-password` | 20/15min | client IP | fixed |
| email verify | `POST /verify-email` | 30/hour | client IP | fixed |
| resend-verification | `POST /api/auth/resend-verification` | 3/hour + 60s cooldown (H3, pre-existing) | invitee email | fixed |
| invite-lookup | `GET /api/invites/lookup` | 30/min | client IP | fixed |
| invite-accept | `POST /api/invites/accept` | 20/hour | client IP | fixed |
| university proposal | `POST /api/public/universities/propose` | 5/hour, plus one active suggestion | authenticated user id | fixed |
| degree proposal | `POST /api/public/degrees/propose` | 5/hour, plus one active suggestion | authenticated user id | fixed |
| scan | `POST /api/accreditation/{check-in,check-in-user,rotate,remove}`, `POST /api/presence/scan` | 120/min (default) | staff user id | `RATE_LIMIT_SCAN_MAX`, `RATE_LIMIT_SCAN_WINDOW_SECONDS` |
| snapshot | `GET /api/scanner/snapshot` | 20/min (default) | staff user id | `RATE_LIMIT_SNAPSHOT_MAX`, `RATE_LIMIT_SNAPSHOT_WINDOW_SECONDS` |
| unsubscribe page | `POST /api/unsubscribe`, `POST /api/unsubscribe/undo` | 30/min, shared | client IP | fixed |
| one-click unsubscribe | `POST /api/unsubscribe/:token` | 10/min per link; 600/min per IP | SHA-256 of the token; client IP | fixed: mail providers send every request from a few addresses (#1420) |
| sns-certificate | `POST /api/campaigns/email-events`, only when it has to download a certificate from Amazon | 10/min, then 503 | client IP | fixed: events come in bursts from few addresses and are not limited themselves (#1420) |
| diary-scan | `POST /api/me/diary/scan` | 20/min | authenticated user id | fixed — caps badge UID enumeration through the attendee event diary (#935, [`diary.md`](./diary.md)) |
| campaign audience people | `GET /api/campaigns/:id/audience/people` | 120/min | authenticated user id | fixed: one search per pause while typing (H51, #1420) |
| campaign audience count | `POST /api/campaigns/:id/audience/count` | 30/min | authenticated user id | fixed: with the ranges of [`campaigns.md`](./campaigns.md), it limits comparing counts to learn about one person (H54, #1420) |
| project invitation | `POST /api/me/projects/:id/invites` | 10 attempts/10min; one invitation per recipient/min | inviter; inviter and resolved recipient | fixed — successful idempotent replays do not consume the budget |
| campaign email preview | `POST /api/campaigns/:id/deliveries/:deliveryId/email-preview` | 30/min | authenticated user id | fixed — reading a hostile body can take a second (H52, #1420) |
| campaign email save | `PATCH /api/campaigns/:id/deliveries/:deliveryId` when it brings `email` | 30/min | authenticated user id | fixed — same reason; other edits do not count |
| campaign email test | `POST /api/campaigns/:id/deliveries/:deliveryId/email-test` | 10/hour, refused ones included | authenticated user id | fixed — it sends real mail (#1420) |
| campaign email test, per campaign | same route, only the tests that would go out | 30/hour | campaign id | fixed — shared by everyone who edits the campaign |
| campaign piece preview | `POST /api/campaigns/:id/pieces/:pieceId/preview` | 90/min | authenticated user id | fixed: one drawing per pause while typing, and each change of format or language (H53, #1420) |
| campaign recipients | `GET /api/campaigns/:id/deliveries/:deliveryId/recipients` | 60/min | authenticated user id | fixed: it lists names (H54, #1420) |
| campaign Discord people | `GET /api/campaigns/discord/people` | 60/min | authenticated user id | fixed: each search asks Discord (#1420) |
| Discord account | `POST /api/me/discord`, `POST /api/me/discord/connect`, `POST /api/me/discord/check`, `DELETE /api/me/discord` | 20/min for all of them | authenticated user id | fixed: each one asks Discord several times (H43, #1420) |
| campaign email pace | Not a route: the `notifications-promotional` worker | 300/min (default), in windows of 10 s | one for every worker | `CAMPAIGN_EMAIL_PER_MINUTE`. A full window is not a 429: the messages wait. It still counts in `hackos_rate_limit_rejections_total{bucket="campaign-email-pace"}` |

Project invitation attempts count even when the recipient is invalid. The
recipient cooldown uses the resolved account ID, so email and diary-contact ID
requests share it across projects. A 429 includes `Retry-After`; it is not
stored as an idempotent outcome, so the same key can be retried after expiry.

**resend-verification latency floor.** Without a session,
`better-auth@1.6.23` (`dist/api/routes/email-verification.mjs`,
`MINIMUM_MS = 500`) holds every response to at least 500 ms so unknown and
unverified emails can't be told apart by timing. Don't lower it. Mail goes
through the outbox, not inline. A request with >750 ms in Better Auth or
>100 ms in the limiter logs `resend-verification slower than the
anti-enumeration floor` with the per-phase split.

**Auth limits are fixed in code, not env-configurable.** A change to the
security posture of login/registration/reset throttling should go through
code review, the same way `MAIL_PROVIDER` is a deploy-time mail setting rather
than a runtime toggle (`config.ts`) — not something an ops env var can loosen
casually.

**Operational (scan/snapshot) limits are env-configurable**
because event-day throughput needs may genuinely require live tuning without
a redeploy — see `docs/big-event-readiness.md` for the same reasoning applied
to `DB_POOL_MAX`. Both are per **authenticated staff user**, not IP:
multiple scanner devices legitimately share one staff login, and multiple
staff commonly share one venue IP, so IP-keying would be either too loose
(shared devices) or wrongly collective (shared venue network). The `scan`
class is one shared budget across check-in/rotate/remove/presence-scan for a
given staff member, not a separate budget per route.

## Scanner capacity (#560)

The reference event has 1,000 participants and 30 scanners, each signed in
with a different staff account. The load generator shares one client IP.
In one 60-second window, four online waves each send one accreditation, one
presence scan and one meal scan per device. Four full-roster snapshot waves run
15 seconds apart, matching the native scanner's polling interval. Each device
offsets its online traffic within the first five seconds of each wave. At second
51 all 30 devices reconnect together. Each replays 18 backdated door scans and 18
meal scans in order, sends the last meal again with the same idempotency key,
then fetches one more snapshot. Meals use `POST /api/activities/:id/scan`, the
route the mobile app calls, which has no rate limit of its own.

| Bucket | Peak per account (one device) | Total at 30 devices | Default per 60 s |
|---|---:|---:|---:|
| Scan | 26 | 780 | 120 |
| Snapshot | 5 | 150 | 20 |

With one device per account, the scan counter leaves room for 112 individual
replays in a window that also contains eight live scan requests. Larger
backlogs may span multiple windows. If the event needs faster recovery,
rerun with the projected backlog before raising the scan cap. Replay
throughput also depends on the API, database, and device network. If devices
share accounts, sum the requests across the busiest account's devices. Five devices at the modeled snapshot cadence need 25 snapshots
per window. Include initial fetches, foreground/manual refreshes and retries
when sizing each account. Count every door or accreditation replay,
including idempotent retries.

### Measured result

Keep the defaults of **120 scan and 20 snapshot requests per 60 seconds per
staff account** for this event profile. All 1,620 requests succeeded in 54.74 s
with zero 429s and zero rate-limit store errors, and the 660 meals were recorded
once each, including 540 replayed ones and 30 sent twice.

| Operation | HTTP requests | p95 |
|---|---:|---:|
| Accreditation by user | 120 | 34 ms |
| Online presence scan | 120 | 20 ms |
| Offline presence replay | 540 | 76 ms |
| Online meal scan | 120 | 17 ms |
| Offline meal replay | 540 | 57 ms |
| Repeated meal scan | 30 | 997 ms |
| Full scanner snapshot | 150 | 1,899 ms |

The run used an Apple M4 Pro shared with other work, Node 25.2.1, PostgreSQL
17.11 and Valkey 8.1.11 in Docker, and one API process with `DB_POOL_MAX=24`.
The snapshot is close to the 2 s budget there: check the planned event's storage,
runtime, device network and traffic mix before relying on these numbers.

### Run locally

Reuse the [clean local event-day fixture](./big-event-readiness.md#clean-local-recipe)
with private Postgres and Valkey instances and fresh state each run. Publish
container ports on loopback only. Set `SCANNER_PG_PORT` and
`SCANNER_VALKEY_PORT` to the private containers’ published ports and
`SCANNER_API_PORT` to a free port. Use a fresh fixture with at least 22
accredited and four unaccredited participants per device for the reference
backlog of 18. Leave all four scanner limit variables unset to test the
built-in defaults. For event qualification, set them to the intended values.

```sh
export DATABASE_URL="postgres://hackos:hackos@127.0.0.1:${SCANNER_PG_PORT:?}/hackos_event_day_qualification"
pnpm --filter @hackos/api event-day:load -- --mode prepare \
  --participants 1000 --operators 30 --fixture /tmp/hackos-scanner-fixture.json

# In a separate shell with the same variables:
NODE_ENV=test HOST=127.0.0.1 PORT="$SCANNER_API_PORT" WORKERS_INLINE=true DB_POOL_MAX=24 \
VALKEY_URL="redis://127.0.0.1:${SCANNER_VALKEY_PORT:?}" pnpm --filter @hackos/api exec tsx src/server.ts

# Once /readyz is healthy, in the first shell:
node apps/api/scripts/scanner-capacity.mjs \
  "$SCANNER_API_PORT" /tmp/hackos-scanner-fixture.json 1 18
```

The runner uses local test identities while exercising real HTTP handlers,
capability checks, Postgres transactions and Valkey counters.
It exits nonzero if traffic takes 60 seconds or longer, any request fails,
any scanner limiter rejection or store error occurs, any operation exceeds
2 seconds at p95, or a meal is missing or recorded twice. Record the JSON result. Adjust
`--participants`, `--operators` and the runner's final two arguments
(devices per staff account and queued scans per device) for the event. The
[pre-event checklist](./big-event-readiness.md#pre-event-checklist) covers
how to evaluate overrides.

## Auth limits and shared-venue NAT (#559)

Sign-in uses two layers. A strict 10-attempt/5-minute counter follows the
normalized account email, so repeated attacks against one account stop before
they can consume the venue's shared IP allowance. Its Valkey key contains only
a SHA-256 digest, never the email itself. A separate, deliberately generous
300-attempt/5-minute IP ceiling still limits credential stuffing that rotates
through many accounts. Both layers use the shared distributed primitive and
therefore apply across all API replicas.

Other `/api/auth/*` limits remain per IP. They are deliberately more generous
than Better Auth's built-in defaults because hackathon venues commonly put many
legitimate attendees behind one NAT'd public address.

## Trusted-proxy requirement

Better Auth's rate limiter keys on client IP read from the `x-forwarded-for`
header (`advanced.ipAddress.ipAddressHeaders` in `auth.ts`), which by
default it would trust from any caller — a spoofing hole when the API is
directly exposed. To close it, `betterAuthPassthrough`
(`apps/api/src/modules/identity/index.ts`) **always overwrites**
`x-forwarded-for` with Fastify's own `request.ip` before forwarding to Better
Auth's handler — and `request.ip` is only trust-aware of proxy headers when
`config.trustProxy` is set (`TRUST_PROXY=true`, hardcoded in
the canonical `deploy/docker-compose.yml`,
and the default whenever `NODE_ENV=production` even without it — see
`config.ts`). In other words: rate limiting inherits the same trusted-proxy
posture the rest of the app already requires — see `deploy/README.md`'s
network/security section. **Never run the API directly internet-facing with
`TRUST_PROXY=true`** (that already applied before #538; it now also matters
for IP-keyed rate limits, not just the audit trail).

The invite and scanner routes (real Fastify routes, not the Better Auth
passthrough) use Fastify's `request.ip` directly for the same reason — no
extra plumbing needed there.

## Fail-open behavior

Every check funnels through `consumeRateLimit`. On any Valkey error, the
request is **allowed through** (fail-open) rather than rejected — a Valkey
outage must never become a full auth or scanner outage, especially on event
day. Two counters expose this on `GET /metrics` (Prometheus, `runtime/metrics.ts`
registry), both labeled only by `bucket` — no user id, IP, or other
high-cardinality identifier:

- `hackos_rate_limit_rejections_total{bucket}` — actual 429s issued, by class.
- `hackos_rate_limit_store_errors_total{bucket}` — Valkey errors while
  checking a limit (request was allowed through); a sustained non-zero rate
  here means rate limiting is currently not actually protecting anything and
  Valkey needs attention.
