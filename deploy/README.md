# Deploying hackOS

The runbook for the two hosts that run hackOS: how they are configured, how a release reaches
them, how to go back, and how to operate the services.

| Environment | Host | Compose project | Environment files |
|---|---|---|---|
| staging | ARM64 host with Docker, reached over a private network | `hackos-staging` | `/etc/hackos/hackos.env` and `/etc/hackos/hackos.secrets` |
| production | Linux/x86_64, the `hackos` Incus container (LXC) | `hackos-production` | `/etc/hackos/hackos.env` only |

Both run the same [`docker-compose.yml`](./docker-compose.yml) from `/opt/hackos` with images that
GitHub Actions built. A host never builds an image and has no checkout of the repository.

| Service | What it is |
|---|---|
| `postgres` | All durable state |
| `valkey` | Job queues, realtime and counters. Nothing in it needs to survive |
| `minio` | Uploaded files and logos, over the S3 API |
| `api` | The HTTP API, internal port `3000` |
| `worker` | Background jobs, the API image with another command. Only metrics on `9464` |
| `web` | The Next.js app, internal port `3001` |
| `proxy` | Caddy. Owns the published ports of `api`, `web` and the worker metrics, and balances between replicas |
| `migrate`, `minio-init`, `metrics-init` | Run once and exit: SQL migrations; bucket, service account and policy; the memory reader |
| `backup-sync` | S3 client that only `backup.sh` starts |
| `render` | Optional, off by default. Draws campaign pieces ([below](#render-worker-optional-1420)) |

Other documents: [variables](../docs/operations/env-vars.md),
[backups and restore](../docs/operations/backup-restore.md),
[alerts and incidents](../docs/operations/observability.md),
[memory, pools and dashboards](../docs/operations/production-capacity.md),
[before an event](../docs/operations/big-event-readiness.md),
[email](../docs/operations/email-ses.md).

## Network and ingress

Compose creates two bridge networks. `private` has no way out: PostgreSQL and Valkey are only
there. `egress` gives `api`, `worker` and `web` access to external providers, and is where `proxy`
finds their replicas (`api-replicas`, `web-replicas`, `worker-replicas`). `render`, when enabled, is
on a third one without a way out, which only `worker` shares.

| Service | Container port | Published as | For |
|---|---:|---|---|
| `proxy` to `api` | `3000` | `${PUBLISH_BIND_ADDRESS}:${API_PUBLISH_PORT}` | HTTP and SSE |
| `proxy` to `web` | `3001` | `${PUBLISH_BIND_ADDRESS}:${WEB_PUBLISH_PORT}` | Next.js |
| `proxy` to `worker` | `9464` | `${PUBLISH_BIND_ADDRESS}:${WORKER_METRICS_PUBLISH_PORT}` | Prometheus |
| `minio` | `9000` | `${PUBLISH_BIND_ADDRESS}:${S3_PUBLISH_PORT}` | S3 API |

PostgreSQL and Valkey publish no port. The MinIO console is off. The default bind address is
`0.0.0.0` because the production TLS proxy is in another LXC; use `127.0.0.1` if it shares the host.

TLS, DNS and the public hostnames belong to an external proxy that this Compose project does not
manage. `S3_PUBLIC_URL` does not create the DNS record or the route. An example for Caddy:

```caddyfile
api.hackudc.com {
    reverse_proxy <hackos-lxc-incus-ip>:3000
}

os.hackudc.com {
    reverse_proxy <hackos-lxc-incus-ip>:3001
}

s3.hackudc.com {
    # Public objects (company logos, any future public prefix) are for browsers, never search engines.
    header X-Robots-Tag "noindex, nofollow, noimageindex"
    respond /robots.txt "User-agent: *\nDisallow: /\n" 200
    @public-logos {
        path /hackos/enterprises /hackos/enterprises/*
        method GET HEAD
    }
    handle @public-logos {
        header Content-Security-Policy "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:"
        header X-Content-Type-Options "nosniff"
        reverse_proxy <hackos-lxc-incus-ip>:9000
    }
    respond 403
}
```

- The object host may only reach the S3 API (`9000`), never the console, and only
  `/hackos/enterprises/`. Uploads (`uploads/`) and account photos and CVs (`profiles/`) are private
  and go through the API.
- The security headers stop active content in SVG logos, including old ones. They act only in the
  real proxy: editing this example changes nothing.
- `api` and `web` send their own `noindex` header. MinIO does not, so the proxy adds it.
- `API_DOMAIN` and `WEB_DOMAIN` are host names without `https://`, and `CORS_ORIGINS` must include
  `https://${WEB_DOMAIN}`.
- `PROXY_TRUSTED_PROXIES` must cover the address of the external proxy. Otherwise every request
  shares its IP in rate limits and in the audit trail.

### Optional shared ingress network

A host that already has a tunnel resolving Docker service names can set `EDGE_NETWORK_NAME` to that
existing network and `EDGE_NETWORK_EXTERNAL=true`. `proxy` joins it with the aliases `api` and `web`
(ports `3000` and `3001`), and `minio` as `minio:9000`. The replicas, PostgreSQL and Valkey stay out.
Review who else is on that network before joining it.

### App links for company tags (#935)

Company NFC tags and QR codes hold `https://${WEB_DOMAIN}/s/<code>`. `web` serves the two files that
let the app open them:

- `/.well-known/apple-app-site-association` is a static file in `apps/web/public/.well-known/`. A new
  domain, Apple team or bundle ID needs an edit there and a new native build.
- `/.well-known/assetlinks.json` is generated from `ANDROID_APP_CERT_SHA256`: the SHA-256
  fingerprints of the upload key and of the Play signing key (Play Console, App integrity). Without
  them the file lists no app and Android opens the web page, which also saves the company. Do not
  replace it with a static file: other installations have other certificates.

The Play signing fingerprint for `os.hackudc.com` is:

```dotenv
ANDROID_APP_CERT_SHA256=B8:37:E8:30:74:CB:05:5C:1D:A8:B9:DC:8D:80:27:D8:24:D6:8B:06:3D:EB:88:05:31:81:56:53:B9:93:A9:FE
```

To turn it on:

1. Set it in the environment file, keeping other valid fingerprints separated by commas, and
   recreate `web`.
2. Check that `https://os.hackudc.com/.well-known/assetlinks.json` answers 200 with that fingerprint
   and both relations (open links and share sign-in credentials) for `com.hackudc.os`. The answer is
   cached for five minutes.
3. Press "Turn on credential sharing" in Play Console.

`WEB_DOMAIN` must match `EXPO_PUBLIC_EVENT_WEBSITE_URL` in the app build.

## Configuration and secrets

| Environment | File | Holds | Template |
|---|---|---|---|
| production | `/etc/hackos/hackos.env`, mode `0600` | Everything, secrets included | [`.env.example`](./.env.example) |
| staging | `/etc/hackos/hackos.env` | Settings that are not secret | [`.staging.env.example`](./.staging.env.example) |
| staging | `/etc/hackos/hackos.secrets`, mode `0600` | Secrets. Wins over the other file | [`.secrets.example`](./.secrets.example) |

These files live only on the host. Never put a real secret in the repository, a command, a CI log or
Compose output. Nothing reads a `.env` next to the Compose file, and a secrets file without a
configuration file is refused.

[`docs/operations/env-vars.md`](../docs/operations/env-vars.md) describes every variable and which
service receives it. These secrets are always required: `POSTGRES_PASSWORD`, `VALKEY_PASSWORD`,
`MINIO_ROOT_PASSWORD`, `BETTER_AUTH_SECRET` (at least 32 characters, `openssl rand -base64 32`) and
`S3_SECRET_KEY`. [`scripts/gen-secrets.sh`](./scripts/gen-secrets.sh) prints a random set.

### Change a value

`check-env.sh` validates keys, domains, tags, permissions and complete credential blocks without
printing any value. In production:

```sh
sudoedit /etc/hackos/hackos.env
/opt/hackos/check-env.sh /etc/hackos/hackos.env
/opt/hackos/services.sh production recreate api worker web
```

In staging:

```sh
sudoedit /etc/hackos/hackos.env
sudoedit /etc/hackos/hackos.secrets
/opt/hackos/check-env.sh /etc/hackos/hackos.env /etc/hackos/hackos.secrets
/opt/hackos/services.sh staging recreate api worker web
```

`recreate` interrupts those services for a moment. Changes to ports, `PROXY_TRUSTED_PROXIES` or
`EDGE_NETWORK_*` also need `proxy`. Changing `SSE_NAMESPACE` needs `api` and `worker` together
([why](../docs/api/realtime.md#one-namespace-per-environment-897)).

### Do not run Compose without the project name

`services.sh` passes the project name and the image tags that are really deployed. A plain
`docker compose -f docker-compose.yml up` uses another project name, so it starts a second stack on
the same PostgreSQL and MinIO directories, and falls back to the old `IMAGE_TAG` of the environment
file. If you need Compose for something `services.sh` does not do:

```sh
docker compose --project-name hackos-production \
  --env-file /etc/hackos/hackos.env --env-file /opt/hackos/.image-tags \
  --file /opt/hackos/docker-compose.yml ps
```

In staging, use `hackos-staging` and add `--env-file /etc/hackos/hackos.secrets` after the first file.

### Separate the Google Wallet classes (H28)

Give staging and production a different approved `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID`, also when they
share the issuer and service account. With one class, saving the event in staging overwrites the
production ticket. Repairing passes: [Wallet](../docs/features/wallet-passes.md).

## How a release reaches a host

Merging is what starts a deployment. `build.yml` runs on every push to `staging` and `main`:

1. It looks at the changed paths. `apps/api`, `apps/render` and `deploy/metrics` build `hackos-api` and
   `hackos-render`, always together and with the same tag; `apps/web`
   builds `hackos-web`; `packages/shared`, `patches`, the lockfile and the workspace manifests build
   both. Mobile and documentation build nothing.
2. It builds each image on native `amd64` and `arm64` runners and publishes
   `ghcr.io/danicallero/hackos-api` and `hackos-web` with the tag `sha-<40 hex>` of the commit, plus
   `staging-sha-<...>` or `main-sha-<...>`, which only shows the channel.

Deployments accept only `sha-<40 lowercase hex>`, never `latest` or a branch name. API and web have
separate tags, so a release can change one and keep the other.

| | Staging | Production |
|---|---|---|
| Starts by itself | Yes. `build.yml` calls `deploy-staging-arm64.yml` when the images are published, or when only the Compose file, the scripts or those workflows changed | Yes. After a successful `main` build, `release-main.yml` creates a GitHub Release. A systemd timer on the host (`hackos-auto-update.timer`, every five minutes) installs the latest one |
| By hand | Run `deploy-staging-arm64.yml` with a tag, or `build.yml` on `staging` with `api`, `web` or `both` | Run `deploy-incus.yml` ("Deploy with Incus") with a tag and a release action |
| How it gets in | A GitHub runner joins the private network and uses SSH | The timer is already on the host. The workflow needs a self-hosted runner registered in this repository with local Incus access |
| GitHub environment | `staging` | `production` |

- The timer belongs to the infrastructure repository. It refuses a release that needs a
  [planned stop](#planned-stop), and does nothing while there is a [hold](#hold-production-at-a-release).
- Both workflows copy the Compose file and scripts of the selected commit to `/opt/hackos` before
  deploying. `services.sh ... deploy` uses the ones already on the host, so it does not bring changes
  made to them.
- The staging host must have Docker, Compose and a running `cloudflared` container, or the workflow
  stops.
- Approvals and branch restrictions of both environments are set in GitHub. Workflows never receive
  application secrets. `STAGING_CD_SSH_PRIVATE_KEY` and `STAGING_CD_SSH_KNOWN_HOSTS` hold only the
  deployment key and the pinned host key.

From the host:

```sh
/opt/hackos/services.sh production deploy latest
/opt/hackos/services.sh production deploy sha-<commit> --web
/opt/hackos/services.sh staging deploy sha-<commit>
```

The options `--api` (API and worker), `--web` and `--both` choose what to replace. `--both` is the
default and needs both images to exist for that commit; a commit that changed only one has only that
one. `latest` is the latest GitHub Release in production, and the newest published commit of the
`staging` branch in staging.

### Hold production at a release

`/opt/hackos/.release-policy` stops the timer from replacing the release that is running.

| Release action | How | Effect in production |
|---|---|---|
| `promote` | `deploy latest`, `deploy sha-<commit> --promote`, or the workflow with `promote` | Deploys and removes the hold |
| `rollback` | `deploy sha-<commit>`, or the workflow with `rollback` | Deploys and holds production at that commit |

An explicit commit is a rollback unless you add `--promote`, also when it is newer. A failed
deployment holds production at the release that keeps serving (`reason=failed-release:<sha>`), so the
timer does not retry the broken one. Promote the fixed release to remove it.

### What the deployment script does

`incus-deploy.sh` (`/opt/hackos/deploy.sh` on the host) is the same for both environments:

1. Takes the lock `/opt/hackos/.deploy.lock`, shared with `services.sh` and `backup.sh`, and validates
   the environment files. In production it refuses to run if `/mnt/data` is not a mounted volume.
2. Saves the Compose file and scripts in `/opt/hackos/releases/<tag>`.
3. Pulls the selected images and checks that their revision label is the requested commit.
4. Starts PostgreSQL, Valkey and MinIO, waits for them and prepares the bucket. A changed definition
   recreates them, with a short interruption.
5. If the API image changes: checks whether it needs a [planned stop](#planned-stop), takes an S3
   backup when `BACKUPS_ENABLED=true`, and runs `migrate`.
6. Replaces `worker`, `api` and `web` [without downtime](#zero-downtime-deploys-1327).
7. Writes the deployed tags to `/opt/hackos/.image-tags` and the hold, if any.

To deploy again the tags that are running, for example after a Compose change:

```sh
HACKOS_APP_DIR=/opt/hackos /opt/hackos/deploy.sh staging current
```

## Failed releases and rollback (#1276)

- If `migrate` fails, the deployment stops with the running services untouched.
- If a new replica does not become healthy, it is removed. The old one never stopped. Services
  already replaced in that run go back to their previous tags from the images on the host, and the
  deployment ends with an error. `.image-tags` keeps the previous release.
- Migrations that ran stay applied. An older image starts on a database with newer migrations, so
  every release must keep its schema usable by the release before it
  ([how](../docs/api/schema-changes.md)).

To go back by hand, deploy the previous tag:

```sh
/opt/hackos/services.sh production deploy sha-<previous commit>
```

or run the workflow with that tag and `release_action=rollback`, which also restores the Compose file
and scripts of that commit. Going back does not undo migrations, except across a planned stop.

## Zero-downtime deploys (#1327)

A normal deployment does not interrupt anyone: no error window, no lost sessions, no page reload.

`proxy` resolves the running replicas every second. If a replica refuses a connection it tries another
for up to 30 s; a request that already reached a replica is never repeated. For `worker`, then `api`,
then `web`, the script:

1. Starts a new replica next to the old one. It gets traffic as soon as it listens.
2. Waits up to 120 s for its health check. For `api` that is `/readyz`, which needs PostgreSQL; its
   `admission` field is informative.
3. If healthy, stops the old replica, which drains first. If not, removes the new one.

The worker goes first so that a new API never queues work for an older worker. A service that was not
selected is replaced only if its Compose definition changed.

| Service | On SIGTERM | Limit |
|---|---|---|
| `api` | `/readyz` answers 503, responses carry `Connection: close`, it stops listening, finishes requests in progress and closes each SSE stream at a random moment within `SSE_DRAIN_SPREAD_MS` (5 s). After `SHUTDOWN_DRAIN_TIMEOUT_MS` (20 s) it closes what is left | 30 s |
| `web` | Stops listening and finishes requests in progress | 30 s |
| `worker` | Takes no new jobs and waits for the active ones, 25 s at most: Compose does not pass it `SHUTDOWN_DRAIN_TIMEOUT_MS` | 60 s |
| `proxy` | Finishes requests in progress (10 s). Stops only when its definition changes | 15 s |

SSE clients reconnect after 1 to 1.25 s and fetch their data again. Events of that second are not
sent again; that fetch is the recovery.

### Compatibility between releases

For a few seconds both versions serve. Each release must work with the one before it in:

- **Schema**: expand first, contract in a later release.
- **API and SSE events**: add fields and events; do not change or remove existing ones in the same
  release. A change of the SSE channel format needs all replicas stopped at once
  ([realtime](../docs/api/realtime.md)).
- **Job payloads**: the new worker accepts what the old API queued.

No replica keeps state that a user needs, so there are no sticky sessions. Sessions and idempotency
keys are in PostgreSQL; rate limits, shared caches, SSE fan-out and jobs are in Valkey. SSE connection
budgets and request admission are per process.

### Limits

- A request still running when the drain limit passes is cut. The client never saw a result, and
  critical mutations retry safely with their `Idempotency-Key`. A job cut off by the stop is retried when its
  BullMQ lock expires.
- Recreating `proxy`, PostgreSQL, Valkey or MinIO interrupts service for a moment. The external proxy
  can absorb a restart of `proxy` with `lb_try_duration`.
- `services.sh recreate` and a backup restore also interrupt service. Only `deploy` does not.
- If `proxy` is not running, `deploy` recreates `worker`, `api` and `web` and starts it, with a few
  seconds of interruption.
- The host needs free memory for one extra replica: 2 GiB for `api` or `worker`, 1 GiB for `web`.
- While two replicas overlap, their container memory gauges and the worker counters can jump between
  one and the other.

## Planned stop

Some migrations leave a schema that the previous release cannot use. They are the ones with a
`db/planned-stops/<migration>.undo.sql` file in the API image. `incus-deploy.sh` finds them and, instead
of the zero-downtime replacement:

1. Checks the data with the app running. If something does not fit, it ends and nothing has changed.
2. Turns on the maintenance screen, waits 10 s and stops `api` and `worker`.
3. Dumps the database to `/opt/hackos/planned-stops/`, migrates and starts the new release.
4. If anything fails, undoes the migration, starts the previous release and removes the screen. In
   production it also holds that release.

The production timer never does a planned stop: it refuses, and the previous release keeps serving.
**Staging does it by itself**, because the deployment after a merge is not marked as automatic.

**Before the day.** This check changes nothing. `STOP:` is something to solve first; `NOTE:` is
something the migration decides, and how:

```sh
docker exec -i hackos-production-postgres-1 sh -c \
  'psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < 1038_rooms_one_row.check.sql
```

**On the day**, with nobody judging:

1. Pause every room, and finish or return to the queue the teams that are called or inside. With one
   active, the deployment refuses.
2. In production, hold the running release first, so that the timer does not get ahead: deploy
   `sha-<current>` with `release_action=rollback`.
3. Deploy. In production, run "Deploy with Incus" with `release_action=promote`. In staging, run its
   workflow or merge.
4. Check the rooms, resume one, call a team, pause it and look at the TV screen.
5. When all is well, delete the dump in `/opt/hackos/planned-stops/`: it holds personal data.

**To go back**, use the host. The workflows would use the scripts of the old version, so they refuse.

```sh
# production
/opt/hackos/services.sh production deploy sha-<previous commit> --rollback

# staging: services.sh ignores --rollback there, so call the script
HACKOS_APP_DIR=/opt/hackos /opt/hackos/deploy.sh staging sha-<previous commit> true true rollback
```

It stops the services, dumps, rebuilds the previous schema with what was written since the migration,
and starts the old release. Without the `rollback` action it refuses.

**If it is cut halfway**, run the same deployment again: it continues where it was. If it cannot go
back either, it leaves the maintenance screen on and prints the path of the dump. Restore that with
`pg_restore --clean --if-exists` before starting the services.

## Render worker (optional, #1420)

`render` draws the campaign pieces with Chromium and FFmpeg. What it does, its protocol,
its limits and why Chrome's own sandbox is off are in
[campaign rendering](../docs/features/campaign-render.md#render-worker). It is a Compose profile:
without it, nothing here changes, not even what is pulled.

To enable it on a host:

1. In the environment file set `COMPOSE_PROFILES=render` and
   `RENDER_WORKER_URL=http://render:3002`, and `RENDER_SECRET`
   (`openssl rand -base64 32`) where the other secrets are. The API and the worker read
   the last two; without them, asking for a render answers 503.
2. Leave 2 GiB of RAM free for it, run `check-env.sh`, and deploy an API release published
   after this service existed: older ones have no `hackos-render` image.
3. Upload the brand of each edition in its event settings, section Brand
   ([edition brand](../docs/features/brand.md)): pieces are drawn with it, and it is in no repo or image.

A deployment updates it last, once the release is recorded, and an API release replaces it.
If it does not get healthy the deployment says so and still succeeds: the rest of hackOS
does not depend on it. A render in course when its container is replaced goes back to
the queue and is made again.

To disable it, stop it first and then empty `COMPOSE_PROFILES` and `RENDER_WORKER_URL`.
What is queued waits until it is enabled again or someone cancels it:

```sh
docker compose --env-file /etc/hackos/hackos.env -f /opt/hackos/docker-compose.yml \
  --profile render rm --stop --force render
```

## Service operations

Every deployment installs `/opt/hackos/services.sh`. The first argument is always the environment.
For staging, over SSH:

```sh
STAGING_USER=staging-user
STAGING_HOST=staging-tailnet-host

ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging status
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs --tail 200 api worker web
```

For production, through Incus:

```sh
PRODUCTION_INSTANCE=production-instance

incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production status
incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production logs --tail 200 api worker web
```

| Command | What it does | Uses the registry |
|---|---|---|
| `status [service ...]` | State, health and why something stopped | No |
| `logs [--follow] [--tail N] [--event-type error] [--match TEXT] [service ...]` | Event types: `error`, `warning`, `request`, `health`, or several separated by commas | No |
| `start [service ...]` | Starts stopped or paused containers. Does nothing to one that is running | No |
| `recreate [service ...]` | Recreates containers with the deployed images and the current environment files. Interrupts them | No |
| `stop [service ...]`, `shutdown` | Stops some services, or all. Data stays | No |
| `release [service ...]` | Deployed image, commit, channel and build time | No |
| `available` | Published images | Yes |
| `deploy <latest\|sha-commit> [--api\|--web\|--both] [--promote\|--rollback]` | [Deploys](#how-a-release-reaches-a-host) | Yes |
| `backups <command>` | [Backups and restore](../docs/operations/backup-restore.md). Production only | S3 |
| `superadmin <list\|create\|grant\|revoke>` | Accounts with `system:superadmin` | No |
| `shell` | A menu with all of the above. Deploying asks to type `DEPLOY` | |

Never run `docker compose down --volumes`, and never delete `/mnt/data` to update images.

### Superadmins

```sh
/opt/hackos/services.sh staging superadmin list
read -r -s SUPERADMIN_PASSWORD
printf '%s\n' "$SUPERADMIN_PASSWORD" | \
  /opt/hackos/services.sh staging superadmin create --email admin@example.org \
  --password-stdin --name Event --surname Admin
unset SUPERADMIN_PASSWORD
/opt/hackos/services.sh staging superadmin grant --email existing@example.org
/opt/hackos/services.sh staging superadmin revoke --email admin@example.org
```

Use `grant` when the account already exists. `create` and `grant` refuse a second superadmin unless you
add `--allow-existing-admin`. Every change is audited, and the last active superadmin cannot be
removed.

### Save logs on your computer

```sh
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs \
  --event-type error api > hackos-api-errors.log
```

In the menu's log view, `e` prints the commands to copy a remote file. `HACKOS_SSH_TARGET` and
`HACKOS_SSH_PORT` change the target they use.

## Render worker (optional, #1420)

`render` draws the campaign pieces with Chromium and FFmpeg. Its protocol, its limits and why Chrome's own
sandbox is off are in [campaign rendering](../docs/features/campaign-render.md#render-worker). It is a
Compose profile: without it, not even its image is pulled.

To enable it on a host:

1. In the environment file set `COMPOSE_PROFILES=render` and `RENDER_WORKER_URL=http://render:3002`, and
   `RENDER_SECRET` (`openssl rand -base64 32`) where the other secrets are.
2. Leave 2 GiB of RAM free for it, run `check-env.sh`, and deploy an API release published after this
   service existed: older ones have no `hackos-render` image.
3. Upload the brand of each edition in its event settings, section Brand
   ([edition brand](../docs/features/brand.md)): pieces are drawn with it, and it is in no repository or image.

A deployment updates it last, once the release is recorded. If it does not get healthy the deployment says
so and still succeeds, because the rest of hackOS does not depend on it. A render cut off by the change goes
back to the queue.

To disable it, stop it first and then empty `COMPOSE_PROFILES` and `RENDER_WORKER_URL`. What is queued waits
until it is enabled again or someone cancels it:

```sh
docker compose --project-name hackos-production \
  --env-file /etc/hackos/hackos.env --env-file /opt/hackos/.image-tags \
  --file /opt/hackos/docker-compose.yml --profile render rm --stop --force render
```

## Data and backups

PostgreSQL and MinIO store their data in `postgres/` and `minio/` under `HACKOS_DATA_DIR`
(`/mnt/data`), as bind mounts. In production that is the persistent Incus volume. Valkey stores
nothing on disk: the durable state of the queues is in PostgreSQL.

### Backups in AWS S3

Only production is backed up. Leave `BACKUPS_ENABLED=false` in staging: `backup.sh` refuses that
environment and the deployment would fail. Create by hand a private bucket in one region and an IAM
user only for backups:

- Block all public access and encrypt with SSE-S3. SSE-KMS charges per request and adds nothing here.
- No versioning: only the latest version of each file is kept.
- A lifecycle rule that expires `BACKUP_S3_PREFIX/production/snapshots/` after 35 days and aborts
  incomplete multipart uploads after 2. No Object Lock, no Glacier.
- An IAM policy with only `s3:PutObject`, `s3:GetObject`, `s3:ListBucket`, `s3:GetBucketLocation` and
  `s3:AbortMultipartUpload` on the bucket and prefix. Without `s3:DeleteObject`, a compromised server
  cannot delete the backups.
- An AWS budget alert of a few euros.

```text
# /etc/hackos/hackos.env
BACKUPS_ENABLED=true
BACKUP_FREQUENCY=daily # disabled, daily, weekly or monthly
BACKUP_S3_REGION=eu-west-1
BACKUP_S3_BUCKET=hackos-backups
BACKUP_S3_PREFIX=hackos
BACKUP_S3_ACCESS_KEY_ID=...
BACKUP_S3_SECRET_ACCESS_KEY=...
```

Take the first one by hand and check that it restores:

```sh
/opt/hackos/services.sh production backups create
/opt/hackos/services.sh production backups verify latest
```

The infrastructure repository installs the systemd timer from `BACKUP_FREQUENCY`. With `disabled` there
is no timer, but deployments still take a backup before migrating. Restoring, and what each command
does: [backups and restore](../docs/operations/backup-restore.md).

## Splitting Postgres onto its own host (optional, advanced)

Only if the metrics show that PostgreSQL is the bottleneck. It needs a reviewed variant of the Compose
file, not an override on a running container: a private network between the hosts, `DATABASE_URL` with
the private name of the primary, minimal firewall rules, backups and a tested restore. Recalculate the
[connection and memory budgets](../docs/operations/production-capacity.md), run the
[qualification](../docs/operations/big-event-readiness.md) on that same topology and write down how to
go back before the event.
