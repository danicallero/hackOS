# Rate limiting (#538)

Which routes limit how many requests they take, how each limit is counted and how to size the scanner
ones. Limits by load are another thing: [request admission](./request-admission.md).

The counters live in Valkey, so every copy of the API shares them. `rateLimitGuard(bucket, rule, keyOf)`
(`apps/api/src/lib/rate-limit.ts`) goes in the `preHandler` of the route and answers `429` with
`Retry-After`. Better Auth uses the same counters through `identity/rate-limit-storage.ts`.

## Limits

They are fixed in the code, so that weakening the sign-in goes through review. Only the scanner's are
variables.

**Sign-in and accounts**

| Route | Limit | By |
|---|---|---|
| Sign in | 10 in 5 min | Email, stored as a SHA-256 |
| Sign in | 300 in 5 min | IP |
| Sign up | 30 an hour | IP |
| Ask for a password reset | 10 an hour | IP |
| Reset the password; change it | 20 in 15 min each | IP |
| Verify the email | 30 an hour | IP |
| Resend the verification (H3) | 3 an hour, 60 s apart | Email |
| Any other `/api/auth/*` | 60 a minute | IP |
| Password before closing sessions | 10 in 5 min | Account |
| Password or PIN before removing the account | 10 an hour | Account |
| Look up an invitation | 30 a minute | IP |
| Accept an invitation | 20 an hour | IP |

**Everything else**

| Route | Limit | By |
|---|---|---|
| Accreditation and door scans, all together | `RATE_LIMIT_SCAN_MAX` (120) a minute | Staff account |
| Scanner snapshot | `RATE_LIMIT_SNAPSHOT_MAX` (20) a minute | Staff account |
| Diary scan (#935) | 20 a minute | Person. It stops someone from trying badge codes |
| Invite to a project | 10 in 10 min, and one a minute to the same person | Who invites |
| Propose a university or a degree | 5 an hour each, one waiting at a time | Person |
| Propose a help desk category | 20 an hour | Person |
| Suggest a translation | 30 a minute | Person |
| Search people for a campaign audience (H51) | 120 a minute | Person |
| Count a campaign audience | 30 a minute | Person. With the [ranges](../features/campaigns.md), it stops comparing counts to learn about somebody (H54) |
| See who receives a campaign | 60 a minute | Person |
| Preview a campaign email; save its text | 30 a minute each | Person. A hostile text can take a second to read |
| Test a campaign email | 10 an hour, and 30 an hour for each campaign | Person, refused ones included |
| Preview a campaign piece | 90 a minute | Person |
| Search people in Discord for a post | 60 a minute | Person |
| Link, check or unlink the Discord account (H43) | 20 a minute, all together | Person |
| Check a certificate | 60 a minute | IP |
| Link to merge two applications | 30 a minute | IP |
| Unsubscribe page | 30 a minute | IP |
| One-click unsubscribe (#1420) | 10 a minute for each link, 600 for each IP | Mail providers send them all from a few addresses |
| Download a certificate of Amazon to check an email event | 10 a minute, then 503 | IP. The events themselves have no limit (#1420) |

Scans of meals and activities have no limit.

The worker counts campaign emails the same way, `CAMPAIGN_EMAIL_PER_MINUTE` for all of them together. Over it
the messages wait instead of failing, and the metric below counts it with `bucket="campaign-email-pace"`.

- **Why sign-in has two limits (#559).** In the venue everybody shares one IP. The one by account stops an
  attack on someone before it uses up the IP's; the one by IP stops trying many accounts. For the same
  reason the ones by IP are higher than those of Better Auth.
- **Why scanners go by account.** By IP the whole venue would share the limit. Phones with the same account
  do share it.
- **Inviting to a project** counts failed attempts, but not a repeated request with the same
  `Idempotency-Key`.
- **Resending the verification takes at least 500 ms**, in Better Auth itself, so that the time does not
  tell whether an email has an account. Do not lower it.

## When Valkey fails

The request goes through. Losing Valkey must not close the sign-in or the scanners in the middle of the
event. The 60 seconds between two verification emails are the exception: without Valkey that route fails.

| Metric | Tells |
|---|---|
| `hackos_rate_limit_rejections_total{bucket}` | Requests refused |
| `hackos_rate_limit_store_errors_total{bucket}` | Checks that failed. While it rises there are no limits |

## The client's IP

`request.ip` comes from `X-Forwarded-For` when `TRUST_PROXY` is on, as it is in production, and the
passthrough to Better Auth always replaces that header with it. So **never expose the API directly to the
internet with `TRUST_PROXY=true`**: anyone could invent their IP
([network](../../deploy/README.md#network-and-ingress)).

## Scanner capacity (#560)

How to know whether the scanner limits are enough. With 30 phones, each with its own account, and 1,000
people, a phone reaches this in its worst minute, which includes sending 18 door scans it had saved:

| Limit | One phone | Default |
|---|---:|---:|
| Scans | 26 | 120 |
| Snapshot | 5 | 20 |

- If several phones use the same account, add them up: five need 25 snapshots, which is over the limit.
- Count everything a phone sends again, repeated ones included.
- A longer queue can take several minutes. Before raising the limit, test with the size expected: the API,
  the database and the phone's network also limit it.

### Run the test

It needs its own Postgres and Valkey, empty and published only on `127.0.0.1`, as in the
[event test](../operations/big-event-readiness.md#clean-local-recipe). Set `SCANNER_PG_PORT`,
`SCANNER_VALKEY_PORT` and `SCANNER_API_PORT`, and the `RATE_LIMIT_*` variables only to try other values.

```sh
export DATABASE_URL="postgres://hackos:hackos@127.0.0.1:${SCANNER_PG_PORT:?}/hackos_event_day_qualification"
pnpm --filter @hackos/api event-day:load -- --mode prepare \
  --participants 1000 --operators 30 --fixture /tmp/hackos-scanner-fixture.json

# In another shell with the same variables:
NODE_ENV=test HOST=127.0.0.1 PORT="$SCANNER_API_PORT" WORKERS_INLINE=true DB_POOL_MAX=24 \
VALKEY_URL="redis://127.0.0.1:${SCANNER_VALKEY_PORT:?}" pnpm --filter @hackos/api exec tsx src/server.ts

# When /readyz is healthy, in the first shell:
node apps/api/scripts/scanner-capacity.mjs \
  "$SCANNER_API_PORT" /tmp/hackos-scanner-fixture.json 1 18
```

The last two numbers are phones per account and scans saved on each phone. With 18, the fixture needs at
least 22 accredited people and four who are not for each phone.

It fails if any request is refused or fails, if an operation goes over 2 s at p95, if it does not finish in
a minute, or if a meal is missing or counted twice. The snapshot is the slowest one, close to 2 s on a
laptop, so test with the data and the machine of the event
([checklist](../operations/big-event-readiness.md#pre-event-checklist)).
