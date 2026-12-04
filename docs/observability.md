# Observability and incidents

Alerts, their runbooks, error capture, the public probe and the launch
checklist (#539, #1367). Capacity model and Grafana panels:
[production-capacity.md](./production-capacity.md). Backups:
[backup-restore.md](./backup-restore.md).

Nothing here is enabled by merging it. Prometheus, Grafana and Loki belong to
the infrastructure repository; it has to load these files.

## What is in the repository

| File (`deploy/monitoring/`) | Purpose |
|---|---|
| `hackos-alerts.rules.yml` | Prometheus alert rules |
| `hackos-alerts.test.yml` | `promtool` tests; run all checks with `bash deploy/test-alert-rules.sh` |
| `prometheus-scrape.example.yml` | Scrape jobs `hackos-api`, `hackos-worker`, `hackos-probe` (the rules select these names) |
| `blackbox.yml` | Probe module for the public API |
| `alertmanager.example.yml` | Routing; the channel is a webhook URL read from a file |

## Ownership and severity

Every rule carries `owner: hackos-operations`, a role that the Alertmanager
receiver maps to people. `page` means act now; `ticket` means act the same
day. Before an event, name the person on call and send a test notification
through the receiver.

## Public probe

`/healthz`, `/readyz` and `/metrics` skip request admission, so they stayed
green during the 2026-11-17 outage. The probe requests `GET /api/public/event`
through the public proxy. Run the blackbox exporter on a machine outside the
production host and network; otherwise DNS, TLS and the proxy are not tested.

## Backup status metric

Set `BACKUP_STATUS_METRICS_FILE` to a file in the node_exporter textfile
collector directory and run `backup.sh production status` on a timer, at least
hourly. The timer and node_exporter are infrastructure. Until both exist, the
two backup alerts never fire.

## Error capture, logs and personal data

`api` and `worker` write JSON logs to stdout; the existing agent ships them to
Loki. Every line has `service`, `environment` (the Compose project) and
`release` (the image tag). Unexpected errors (HTTP 500, failed jobs, crashes)
are logged once and counted in `hackos_errors_total{source}`.

- Errors are serialized from an allow list: no `pg` `detail`, `where` or
  `parameters`, which carry row values.
- Email addresses are masked in error messages and stacks.
- Request lines keep query parameter names, not values, and hide password-reset,
  verification and unsubscribe path tokens.
- Client IP addresses are logged. Treat the logs as personal data: restrict
  access to operators.
- Other free-form log fields are not scrubbed. Never log bodies, names,
  document numbers or tokens.
- Retention is set in Loki (infrastructure) and must be stated before launch.
  Docker's local copy follows the host's log-driver rotation.

In Grafana Explore: `{...} | json | level >= 50 | release="sha-…"`.

## Runbooks

Start with `services.sh production status` and
`services.sh production logs --event-type error api worker`
([deploy/README.md](../deploy/README.md#service-operations)). `/readyz` shows
the admission gate.

### HackosTargetDown

The scrape fails. Check the container, then the proxy (`api` and the worker
metrics port are published by `proxy`), then the network from Prometheus.

### HackosPublicProbeFailing

Users cannot get data, whatever `/readyz` says. Check DNS, TLS and the public
proxy, then `/readyz` admission figures and `HackosAdmissionQueueing`. If
admission is stuck, recreate `api` (`services.sh production recreate api`);
"start" does nothing to a running service.

### HackosPublicProbeMissing

The probe itself is not running or not scraped. Until fixed, an outage like
2026-11-17 can go unnoticed.

### HackosRequestSlotsLeaking

Requests are not releasing admission slots. Search logs for the force-release
warning to find the route, record the metrics, then recreate `api` outside peak
traffic and file a bug ([request-admission.md](./request-admission.md)).

### HackosAdmissionQueueing

Requests wait for a slot. Check `hackos_db_pool_waiting`, latency by route and
in-flight. A burst clears by itself; a rising in-flight count with an idle
database is a leak: recreate `api`.

### HackosParticipantRequestsStalled

Public, profile and sign-in requests arrive but none finish. Same steps as
`HackosAdmissionQueueing`; recreate `api` if it does not clear in minutes.

### HackosAdmissionLeaseExpired

The safety net released a slot held too long. Find the route in the `warn`
line and treat it as a bug.

### HackosServerErrorRate

Group `hackos_http_responses_total{status_class="5xx"}` by route, then read the
error logs for the current release. If it started with a deployment, roll back
(`deploy/README.md`).

### HackosUnexpectedErrors

Filter logs by `level >= 50` and the `source` label's service.

### HackosPostgresUnavailable

The API answers 503. Check the `postgres` container, disk space and memory
metrics. Do not restore a backup unless data is lost or corrupt
([backup-restore.md](./backup-restore.md)).

### HackosDatabasePoolSaturated

Look for slow queries (`pg_stat_activity`) and the busiest routes. Do not raise
`DB_POOL_MAX` without checking `max_connections`.

### HackosValkeyUnavailable

Realtime, rate limits and jobs are degraded; durable data is safe. Check and
recreate `valkey`; ticks resume and clients refetch.

### HackosValkeyMemoryHigh

With `noeviction`, writes fail at the ceiling. Check the job backlog and failed
sets first, then key counts (`valkey-cli --bigkeys`). Do not switch to an
eviction policy: it drops BullMQ state.

### HackosObjectStorageUnavailable

Uploads, logos and file downloads fail. Check the `minio` container and disk
space.

### HackosQueueCountsUnavailable

Usually follows `HackosValkeyUnavailable`. If Valkey is healthy, read the API
error logs.

### HackosJobBacklog

Check that `worker` is running and its logs. Judging queue ticks and
notifications are delayed.

### HackosJobFailures

Search worker logs for the queue name; the line carries the job id.

### HackosNotificationOutboxStuck

Check `worker`, then the mail relay or push provider. Rows stay in the outbox
and are retried ([notifications.md](./notifications.md)).

### HackosBackupStatusFailing

Run `services.sh production backups status` and follow
[backup-restore.md](./backup-restore.md). A restore's maintenance lock also
fails the check.

### HackosBackupStatusStale

The status timer stopped. Check it on the host.

## Staging fault drill

Run before launch, once the rules are loaded against staging. Stop one stateful
service, wait five minutes, record the alert received, start it again. Never do
this on production.

| Fault | Expected signal | Last run |
|---|---|---|
| `services.sh staging stop postgres` | `HackosPostgresUnavailable` | not yet run |
| `services.sh staging stop valkey` | `HackosValkeyUnavailable` | not yet run |
| `services.sh staging stop minio` | `HackosObjectStorageUnavailable` | not yet run |

Check that the notification carries no participant data.

## Production launch checklist

- [ ] Backups enabled and a restore verified: [backup-restore.md](./backup-restore.md)
- [ ] Rules, scrape jobs and Alertmanager loaded; test notification received
- [ ] Public probe running outside the production network
- [ ] On-call person named for `hackos-operations`
- [ ] Backup status timer and metrics file in place
- [ ] Log retention and access stated
- [ ] Staging fault drill recorded above
- [ ] Dashboards: [Grafana and alert interpretation](./production-capacity.md#grafana-and-alert-interpretation)
- [ ] Incident runbooks reviewed: [Runbooks](#runbooks)
- [ ] Capacity checklist: [big-event-readiness.md](./big-event-readiness.md)
