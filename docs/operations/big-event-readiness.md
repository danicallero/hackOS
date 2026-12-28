# Big-event readiness

What to check and measure before an event of about 600 people: 500 participants or more, 30 staff, 20
to 30 sponsor representatives, 12 rooms and 7 queues, 3 of them shared between rooms. Memory limits, the
connection sum and `DB_POOL_MAX`: [production capacity](./production-capacity.md).

Most people hold an open stream that costs little. The load comes in bursts: applications opening,
doors, meals and calls to judging.

## Pre-event checklist

1. **Set the variables some days before**, not on the day, so a value that the API refuses at start
   shows up early ([change a value](../../deploy/README.md#change-a-value)).
2. **Measure the scanners.** Write down the roster size, the devices of the busiest staff account, scans
   per minute at doors and meals, and the scans a device can hold after an outage. Compare the busiest
   minute of each account, with retries and reconnections, with the
   [limits](../api/rate-limiting.md#scanner-capacity-560). Run the scanner test with those numbers: no
   scanner `429`, no limiter error, each meal recorded once and p95 under 2 s. If an account runs out,
   spread its devices over more accounts before raising a limit.
3. **[Qualify the release](#qualify-the-release)** on the production host.
4. **Check the backup** with `backup.sh production verify latest`
   ([restore](./backup-restore.md)) and the alerts with the
   [launch checklist](./observability.md#production-launch-checklist).
5. **Warm up after the last deployment**: open `/readyz` and some real pages before doors open.
6. **During the event watch two numbers**: database connections, far from 100, and queued messages,
   near zero ([queries](#queries)).

## What to scale

| Service | What a larger one relieves | How |
|---|---|---|
| `api` | CPU of requests and open streams. Each replica adds its own pool, so it puts more load on PostgreSQL | Stateless: Valkey delivers realtime events to every replica. Needs a reviewed Compose change |
| `worker` | Mass messages and late ticks. Nothing about HTTP | Replicas share the work with `FOR UPDATE SKIP LOCKED` |
| `postgres` | Slow queries and lock waits | A larger host, or [its own host](../../deploy/README.md#splitting-postgres-onto-its-own-host-optional-advanced). Never a second primary |
| `valkey` | Message and job rate | More memory, after finding what fills it |
| `minio` | Uploads and downloads | More memory, or a managed S3 with `S3_ENDPOINT` and `S3_PUBLIC_URL` |
| `web` | Page rendering | Stateless, like `api` |

One container of each is the supported setup and is enough for this size. If PostgreSQL is the one under
pressure, more `api` or `worker` replicas make it worse.

## Mass messages

An announcement to 600 people through three channels adds 1,800 rows to `notification_outbox`. The worker
takes `NOTIFICATION_OUTBOX_BATCH_SIZE` (100) every 5 seconds, so they leave in about a minute and a
half.

The batch size does not change the risk of sending twice: each row is claimed and committed by itself, so
a crash repeats one message at most. Do not raise it for a specific event.

If the queue keeps growing, each tick is taking longer than 5 seconds. That is when a second `worker`
helps, after redoing the [connection sum](./production-capacity.md#database-connections).

## Qualify the release

A disposable stack in [`deploy/qualification/`](../../deploy/qualification/docker-compose.yml) runs the
exact image of the release, with the memory limits of production, against a synthetic event. It has its
own PostgreSQL and Valkey, no published port and no route to the internet. It uses the header
`x-test-user-id` to sign in, which only works with `NODE_ENV=test`.

Run it on the production host before people use the event, from a checkout of the release. Use the digest
of the image, never a tag:

```sh
unset DATABASE_URL VALKEY_URL
export RELEASE_IMAGE=ghcr.io/example/hackos-api@sha256:<64-hex-release-digest>
export QUALIFICATION_ARTIFACT_DIR="$PWD/artifacts/event-day-qualification"
./deploy/qualification/run.sh
```

`QUALIFICATION_DURATION_SECONDS` changes the length of the load (10 by default). The script validates the
limits, creates the event, runs the load, writes `result.json` and deletes the stack, also when it fails.
If it is interrupted halfway:

```sh
docker compose -p hackos-event-day-qualification \
  -f deploy/qualification/docker-compose.yml down --volumes --remove-orphans
```

Read the result:

```sh
jq '.releaseImage, .fixture, .validation, .lanes' \
  artifacts/event-day-qualification/result.json
```

It passes when `validation.releaseBudgetPassed` is true:

| Lane | p95 | Errors |
|---|---:|---:|
| P0, operations | 2,000 ms | 2 % |
| P1, judging and review | 2,000 ms | 2 % |
| P2, public screens | 3,000 ms | 5 % |
| P3, participants | Measured, does not decide | `429` allowed |

- A lane without samples fails.
- An unhealthy container, an unexpected restart or a missing result is also a failure. Keep the logs, fix
  it and repeat.
- Passing does not prove a maximum capacity.
- The stack declares 12.5 GiB of memory. Check that the host has that much free besides production.

While it runs, look only at its containers:

```sh
compose='docker compose -p hackos-event-day-qualification -f deploy/qualification/docker-compose.yml'
$compose ps
$compose exec api wget -qO- http://127.0.0.1:3000/metrics | \
  grep -E 'hackos_(http_|sse_|db_pool|postgres_|valkey_|notification_outbox|container_memory)'
docker stats --no-stream $($compose ps -q)
```

### Clean local recipe

The same load on your computer, to change the scenario
([`event-day-load.ts`](../../apps/api/scripts/event-day-load.ts)) or compare two versions. `prepare`
**deletes and creates again** the database `hackos_event_day_qualification`, and refuses any other name.
Do not run tests at the same time.

```sh
pnpm infra:up
docker compose exec -T postgres createdb -U hackos hackos_event_day_qualification 2>/dev/null || true
pnpm --filter @hackos/api event-day:load -- \
  --mode prepare \
  --database-url postgres://hackos:hackos@localhost:5433/hackos_event_day_qualification

# second terminal, after prepare finishes
NODE_ENV=test QUALIFICATION_STACK=1 WORKERS_INLINE=true DB_POOL_MAX=24 \
DATABASE_URL=postgres://hackos:hackos@localhost:5433/hackos_event_day_qualification \
VALKEY_URL=redis://localhost:6379/15 PORT=3000 \
pnpm --filter @hackos/api dev

# third terminal, with the API running
NODE_ENV=test QUALIFICATION_STACK=1 WORKERS_INLINE=true DB_POOL_MAX=24 \
DATABASE_URL=postgres://hackos:hackos@localhost:5433/hackos_event_day_qualification \
VALKEY_URL=redis://localhost:6379/15 \
pnpm --filter @hackos/api event-day:load -- \
  --mode load \
  --duration-seconds 10 \
  --output /tmp/hackos-event-day-result.json
```

- The event has 600 participants, 35 staff, 30 sponsor representatives, 12 rooms and 7 queues, 3 shared.
  `--participants` and `--operators` change it.
- `--fixture <path>` moves the file with the ids, in both commands (#1115).
- `--mode smoke` checks the script itself without an API.

## Check the public route

Optional, after a production deployment: the qualification does not go through TLS or the proxy. Do it
outside the hours of the event, with somebody watching the metrics.

- Only `GET` routes. Never `--mode prepare`, `x-test-user-id`, scans, calls or scores against production.
- Use synthetic accounts with only the capabilities they need. Read their cookies into variables; never
  write one in a file, the history or a report.
- Run the client from another machine.

```sh
export API_BASE_URL=https://api.example.org
export ROOM_ID=<non-critical-room-id>
read -rs PARTICIPANT_COOKIE; export PARTICIPANT_COOKIE
read -rs OPERATOR_COOKIE; export OPERATOR_COOKIE

curl --fail --silent --show-error "$API_BASE_URL/readyz"

# Four TV streams during a minute. hackos_sse_local_connections{topic="public-tv"} goes up and back down
for _ in 1 2 3 4; do
  curl --silent --no-buffer --max-time 60 "$API_BASE_URL/api/tv/stream" >/dev/null &
done; wait

# Reads, one step at a time
pnpm dlx autocannon -c 4 -d 30 "$API_BASE_URL/api/tv/rooms"
pnpm dlx autocannon -c 10 -d 30 "$API_BASE_URL/api/tv/rooms"
pnpm dlx autocannon -H "Cookie=$PARTICIPANT_COOKIE" -c 10 -d 30 "$API_BASE_URL/api/queue/me"
pnpm dlx autocannon -H "Cookie=$PARTICIPANT_COOKIE" -c 50 -d 30 "$API_BASE_URL/api/queue/me"

# In another terminal during the last step: operations must stay fast
pnpm dlx autocannon -H "Cookie=$OPERATOR_COOKIE" -c 5 -d 30 \
  "$API_BASE_URL/api/queue/rooms/$ROOM_ID/view"
```

Stop if `/readyz` fails, a container restarts, connections go over 80, lock waits keep growing, P0 or P1
go over 2 % of errors or 2 s of p95 in two steps in a row, or their queue takes more than a minute to
empty. `429` in P3 is expected, and means that a larger step teaches nothing.

## Queries

Open `psql` in the database container:

```sh
docker exec -it <postgres container> sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
-- Connections and their limit
select count(*) as connections, current_setting('max_connections') as max_connections
from pg_stat_activity;

-- Messages waiting. It should stay near zero
select count(*) from notification_outbox
where status = 'queued' and next_attempt_at <= now();

-- Longest queries, to find a full scan or a lock wait
select pid, now() - query_start as duration, state, wait_event_type, query
from pg_stat_activity
where state != 'idle'
order by duration desc
limit 5;
```
