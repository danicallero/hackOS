# Architecture

How hackOS runs: its services, where each thing lives, in which order the API modules depend on each
other, and why it is like this. How to deploy it is in [`deploy/README.md`](../deploy/README.md), and
each part of the API in its [reference](./api/README.md).

| Path | What | Built with |
|---|---|---|
| `apps/api` | API and background work | Fastify 5, BullMQ, SQL with `pg`, Better Auth |
| `apps/web` | Web app, public pages and venue screens | Next.js 16 |
| `apps/mobile` | App for participants and staff | Expo Router |
| `apps/render` | Renders campaign images and videos, from the command line or as a service | HyperFrames |
| `packages/shared` | What they share: permissions, events, errors, texts and calculations | TypeScript |

## Services

```mermaid
flowchart TB
    clients[Browsers, screens and phones] --> tls[External proxy, TLS]

    subgraph compose[Compose project]
        proxy[proxy, Caddy]
        web[web, Next.js]
        api[api, Fastify]
        worker[worker, BullMQ]
        pg[(postgres)]
        vk[(valkey)]
        minio[(minio)]
    end

    tls --> proxy
    tls -->|public logos| minio
    proxy --> web & api
    api --> pg & vk & minio
    worker --> pg & vk & minio
    worker --> render[render, optional]
    api & worker --> ext[Email, push, Wallet, GitHub, translation, Discord and social networks]
```

`deploy/docker-compose.yml` is the same in staging (ARM64) and production (x86_64), with images already
built.

| Service | Does |
|---|---|
| `proxy` | The only one that publishes the web, the API and the worker metrics. It finds the running copies by itself, so an old and a new one live together during a [deployment](../deploy/README.md#zero-downtime-deploys-1327) |
| `api` | HTTP and SSE. Keeps nothing of its own |
| `worker` | [Background work](./api/background-workers.md), and the connection that shows the Discord bot as online. Same image; it only serves metrics |
| `web` | Next.js. It gets public addresses and no secrets, and the browser calls the API directly |
| `postgres` | All the data |
| `valkey` | Queues, realtime events, limits and short caches. Without persistence |
| `minio` | Uploaded files, through S3 |
| `migrate`, `minio-init`, `metrics-init` | Run once and finish: migrations, storage and a metrics tool |
| `render` | Optional, off by default. Draws the pieces of the [campaigns](./features/campaign-render.md#render-worker) with Chromium and FFmpeg, one at a time, for whoever has `RENDER_SECRET`. No other credential and no data |
| `backup-sync` | Only for [backups](./operations/backup-restore.md) |

**One image for `api`, `worker` and `migrate`**, with a different command, so that whoever queues a job and
whoever runs it always have the same code. In development the worker runs inside the API
(`WORKERS_INLINE`).

**One installation holds every [edition](./features/editions.md) of an event.** Another organization needs
its own, with its own project, data and secrets.

## Networks

| Network | Who | Way out |
|---|---|---|
| `private` | The databases, MinIO, `api`, `worker` and what prepares them | None |
| `egress` | `proxy`, `web`, `api`, `worker` and `backup-sync` | Internet |
| `render` | `api`, for previews, `worker` and `render` | None |
| `edge` | `proxy` and `minio` | An existing tunnel network, optional |

- Postgres and Valkey publish no port. MinIO only publishes S3, never its console.
- Services call each other by name (`postgres:5432`, `valkey:6379`, `minio:9000`).
- In MinIO only `enterprises/`, the logos, is public. `uploads/`, `profiles/`, `campaigns/` and `brand/` are
  only read through the API, which checks who asks.
- **`api` and `worker` have fixed DNS servers.** Docker copies the host's when it creates the container. If
  they were wrong at that moment, names inside kept working while push and email failed without a clear
  error (H51).

## Where the data is

**Postgres is the only truth.** The rest can be rebuilt.

| Store | Holds | If it is lost |
|---|---|---|
| Postgres | Everything, including the messages to send, the audit trail and the sessions | Restore the [backup](./operations/backup-restore.md) |
| Valkey | Queue timing, events, rate limits, short caches and what the screens show | It fills up again. Jobs that were only there are lost |
| MinIO | Files and logos | Restore the backup. The database keeps pointing at the missing files |

So a pending message is a row, and BullMQ only says when to look at it. Valkey never evicts keys
(`noeviction`), because BullMQ would lose jobs: when it fills up, writes fail (#1367).

What each table holds is in [the database](./api/database-schema.md).

## API dependency order

A file only imports from its own layer or from one below. Modules of the same layer may use each other,
never in a circle.

| Layer, highest first | Folders | Owns |
|---|---|---|
| Administration | `editions`, `event`, `translation-review` | Configuring or reviewing everything else |
| Journeys | `account`, `campaigns`, `certificates`, `diary`, `exports`, `live-activities`, `onboarding`, `reminders`, `reports`, `statistics` | A screen, job or file made from several domains |
| Domains | `account-removal`, `applications`, `brand`, `challenges`, `directory`, `helpdesk`, `logistics`, `projects`, `queue`, `realtime`, `rsvps`, `sponsors` | The rules of the hackathon |
| Services | `identity`, `notifications`, `translations`, `wallet` | Sign-in, messages, translation and passes |
| Foundations | `access`, `form-libraries`, `github`, `sponsor-access`, `telemetry` | Permissions and independent pieces |
| Platform | `src/db`, `src/lib` | No domain rules and no module imports |
| Runtime | `src/runtime` | What the database layer needs |

`pnpm check:architecture` checks it, and fails for a new module until it has a layer in
`scripts/check-architecture.mjs`. It checks the web and the app too.

Inside `packages/shared` import other files by the package name (`@hackos/shared/event-time`). Node needs
an extension in a relative path, and the web and mobile bundlers do not find it with one. An `import type`
can be relative.

## Growing

- **`api` and `worker` can have several copies.** Realtime goes through Valkey, so any copy serves any
  screen, and jobs lock their rows, so two workers never take the same one. The normal setup is one of
  each.
- **Postgres is the limit.** Each copy opens up to `DB_POOL_MAX` connections, and two versions live together
  while deploying. Do the sum before adding one
  ([capacity](./operations/production-capacity.md#database-connections)).
- More workers do not make a message leave earlier if the wait comes from the time between two passes.
- There is a single primary database, because the locks that decide who wins depend on it.
- MinIO can be replaced by another S3 with `S3_ENDPOINT` and `S3_PUBLIC_URL`.

When there is too much load, the event's operations go first
([request admission](./api/request-admission.md)). Before a large event follow
[the checklist](./operations/big-event-readiness.md).

## Decisions

| Decision | Why |
|---|---|
| SQL without an ORM | The rules of the event depend on locks (`FOR UPDATE`, `SKIP LOCKED`, advisory), and they have to be visible |
| Permissions by capability (H8) | A change of role applies at once, without installing the app again (H55) |
| Events without data, and the client reads again | Nothing leaks through a stream, and an event lost only delays a screen ([realtime](./api/realtime.md)) |
| Almost no cache of reads | Only what everybody asks for at once, for a few seconds ([shared cache](./api/realtime.md#shared-read-cache-h18-h45-h47)) |
| The email server is a deployment setting (H52) | It is checked on starting. Nobody can break it from a screen |
| Wallet is optional, but never by halves (H28) | With some credential missing the API does not start. Without any, it answers 503 |
| The web is one more client | It uses the public API, without a private way in |
| Reads of `/api/public/*` accept any origin | Other sites can show the programme or the sponsors. Only the origins in `CORS_ORIGINS` can send a session |
