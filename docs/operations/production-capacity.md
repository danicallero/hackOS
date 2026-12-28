# Production capacity

What the production host is sized for, the limits of each service and how to read its metrics. It is
planned for about 600 people and 500 open connections. Preparing a specific event:
[big-event readiness](./big-event-readiness.md). Alerts and what to do with each one:
[observability](./observability.md).

## Memory

Production runs one container of each service. The limits are fixed in
[`deploy/docker-compose.yml`](../../deploy/docker-compose.yml), without environment variables.

| Service | RAM | Swap | What presses on it |
|---|---:|---:|---|
| `postgres` | 5 GiB | 1 GiB | Connections, lock waits, slow queries |
| `valkey` | 2 GiB | 1 GiB | Job backlog, realtime messages |
| `api` | 2 GiB | 1 GiB | Requests, open streams, JSON work |
| `worker` | 2 GiB | 1 GiB | Message sends, queue ticks, Wallet |
| `minio` | 1 GiB | 1 GiB | Uploads and downloads |
| `web` | 1 GiB | 1 GiB | Page rendering |
| `proxy` | 256 MiB | 256 MiB | Connections |
| **Total** | **13.25 GiB** | **6.25 GiB** | |
| `render`, only if enabled | 2 GiB | 1 GiB | One campaign render at a time, with 2 CPUs and 512 processes. What it writes in `/tmp` counts as its memory |

- Swap absorbs a short burst. Sustained swap is a capacity incident: it adds latency and can still
  exhaust the host.
- A deployment runs a second `api`, `worker` and `web` for a moment (#1327), up to 5 GiB more.
- The Incus container has no limit of its own.

**To change a limit**, edit the Compose file. If the service also exists in
`deploy/qualification/docker-compose.yml`, change its limit there in the same commit: a
[qualification](./big-event-readiness.md#qualify-the-release) only means something with the limits of
production. Run the qualification and deploy as usual.

### PostgreSQL

It starts with `shared_buffers=1GB`, `effective_cache_size=4GB`, `work_mem=8MB`,
`maintenance_work_mem=256MB` and `max_connections=100`. Do not raise `max_connections` to relieve HTTP
pressure: each connection takes memory from the same 5 GiB.

### Valkey

`maxmemory=1536mb` with `noeviction`, because BullMQ cannot lose keys (#1367). At the ceiling, writes
fail and nothing is dropped in silence. `HackosValkeyMemoryHigh` fires at 80 %.

| Key or channel | Use | If it is lost or a write fails |
|---|---|---|
| `sse:<namespace>:<topic>` | Realtime messages | Clients reconnect and read again |
| `sse:seq:<topic>` | Number of the last event, kept 7 days | Clients read again |
| `bull:*` | Jobs and schedules | Ticks start again and the work is still in PostgreSQL |
| `ratelimit:*` | Rate limits | Requests are allowed and a metric counts it |
| `tv:mode` | Screen chosen for the TVs | TVs show the rooms |
| Shared read cache | Public reads ([realtime](../api/realtime.md#shared-read-cache-h18-h45-h47)) | Reads go to PostgreSQL |

There is one Valkey node and no failover.

## Database connections

`api` and `worker` each hold a pool of `DB_POOL_MAX` connections:

```text
(1 api × 24) + (1 worker × 24) + 12 = 60 < 100 (max_connections)
```

The 12 cover migrations, maintenance, administration and superuser. Do the sum again before adding a
replica or raising the pool. During a deployment the old and the new processes overlap, and their four
pools can reach 96 connections.

Requests do not go straight to the pool: [request admission](../api/request-admission.md) lets 96 run
at once, orders them by priority and keeps capacity for operations.

### `DB_POOL_MAX`

Keep 24 unless these signals say otherwise:

| Signal | Do |
|---|---|
| P2/P3 get `429` or `503`, and connections, P0/P1 latency and memory are healthy | Keep 24 if the traffic is best effort. Raise it only for a proven need, after the sum above and a new qualification |
| Close to 88 connections, `hackos_db_pool_waiting` or lock waits growing | Do not raise it. Reduce the burst or find the query or lock behind it |
| PostgreSQL runs out of memory | Lower the pool or the concurrency before touching `max_connections` |
| P0/P1 wait while P2/P3 are rejected | Keep 24 and look at the slow operational query. Admission already keeps 24 of its 96 slots and 6 of the 24 connections for P0/P1 |

## Metrics

Prometheus scrapes `/metrics` of `api` and port `9464` of `worker`. Neither shows a person: labels
hold routes, lanes and service names, never ids.

### How container RAM reaches Grafana

Each service reports the cgroup v2 figures of its own container: RAM charged, inactive file cache,
limits, swap and out-of-memory events. `api` and `worker` publish theirs. `postgres`, `valkey`, `minio`
and `web` run a small reader that `metrics-init` installs and that writes a JSON sample to a private
volume. `api` mounts those volumes read-only and republishes them. There is no Docker socket, host
exporter or open port. A sample older than 45 seconds disappears; it does not become zero.

RAM charged includes file cache, because the cache counts against the limit. The working set is RAM
charged minus inactive file cache. For PostgreSQL neither figure is private memory: both include its
shared buffers.

### Grafana and alert interpretation

The shared Grafana at `grafana.gpul.org` has the dashboard `HackUDC V · hackOS production · operations`,
versioned in the infrastructure repository. Its panels disappear when collection fails.

| Symptom | Look at | Likely action |
|---|---|---|
| 5xx and event-loop lag | API memory, p95 by route, logs | Reduce repeated reads. More API capacity only after the connection sum |
| Streams rejected or dropped | Streams by lane and topic, Valkey connection | Find the reconnect storm. Do not raise the global limit blindly |
| Requests waiting for the database | P0/P1 latency, connections, query timeouts | Fix the query or the lock |
| Oldest queued message ages | Worker metrics, sent and rejected, SMTP logs | Check the relay, then [mass messages](./big-event-readiness.md#mass-messages) |
| Memory near the limit | Working set, swap, out-of-memory events | Raise only that service, with evidence |
| Mail `sent` but nobody received it | Bounces in Mailcow or SES | The relay accepted it; the problem is after it |

In `notification_outbox`, `sent` means that the relay accepted the message, not that it reached the
mailbox. The application only knows about later bounces in
[campaign email](../features/campaigns.md#what-the-mail-service-reports).

### Finding production logs in the existing Grafana

Containers send their output to Loki through Docker's logging driver, without another agent. The driver
is fixed when the container is created: check `HostConfig.LogConfig` of an old container, not only
`docker info`.

In Grafana Explore choose **Loki**:

```logql
{host="hackos",compose_project="hackos-production"}
```

Add `compose_service="api"`, `"worker"` or `"web"` to narrow it. Panels that filter `app="incus"` show
the host, not hackOS. For errors, parse the JSON and ignore `detected_level`, which can say `unknown`:

```logql
{host="hackos",compose_project="hackos-production",compose_service="api"}
  | json | __error__="" | level >= 50
```

Level 40 is a warning, 50 an error and 60 a fatal error.

### Latency of a route

`route` is the Fastify template, such as `/api/me/photo` or
`/api/applications/:applicationId/upload/:fieldKey`. The series count only completed responses, and
the duration includes the wait for admission. Check the number of samples before trusting a p95.

```promql
# Completed responses in five minutes
sum by (route) (increase(hackos_http_responses_total{route="/api/me/photo"}[5m]))

# p95
histogram_quantile(0.95, sum by (le, route) (rate(hackos_http_request_duration_seconds_bucket{route="/api/me/photo"}[5m])))

# Share of 5xx
sum by (route) (rate(hackos_http_responses_total{route="/api/me/photo", status_class="5xx"}[5m]))
  / sum by (route) (rate(hackos_http_responses_total{route="/api/me/photo"}[5m]))

# p95 of the wait for admission, by lane
histogram_quantile(0.95, sum by (le, lane) (rate(hackos_http_request_admission_wait_seconds_bucket[5m])))
```

- Never subtract one percentile from another to get the time of the handler.
- A 3xx of `/api/github/callback` does not mean that the account was linked.
- Each bucket adds one series per lane, method, route and status class. After changing the buckets,
  compute quantiles only over a window in which every API runs the new build.

### Upload phases

`hackos_upload_phase_duration_seconds` splits the time of an upload, with the labels `operation`
(`application_field`, `profile_photo`), `phase` and `outcome` (`ok`, `error`).

| Phase | What it covers |
|---|---|
| `receive` | Reading the body, which depends on the person's connection |
| `validate` | Type, size and content |
| `authorize` | Capability check before the locks |
| `tx_begin` | Connection, `BEGIN` and edition |
| `lock_wait` | The `FOR UPDATE` query: the wait and its round trip. Compare it with `tx_begin` before blaming a lock |
| `put` | Writing to the object store, with the row locked |
| `audit` | Row update and audit entry (photo only) |
| `commit` | `COMMIT`, which releases the lock |
| `cleanup` | Deleting the replaced photo |

```promql
histogram_quantile(0.95, sum by (le, phase) (rate(hackos_upload_phase_duration_seconds_bucket{operation="application_field", outcome="ok"}[5m])))
```
