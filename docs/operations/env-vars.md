# Environment variables

Every variable of the deployed runtime: where to write it, its default and which process receives it.
[`deploy/docker-compose.yml`](../../deploy/docker-compose.yml) hands them to the containers and
`apps/api/src/config.ts` validates them when the API and the worker start. How to change one on a
host: [`deploy/README.md`](../../deploy/README.md#change-a-value).

## Files

| File | Use |
|---|---|
| [`deploy/.env.example`](../../deploy/.env.example) | Template of the production file: one `/etc/hackos/hackos.env`, secrets included |
| [`deploy/.staging.env.example`](../../deploy/.staging.env.example) | Template of staging's `/etc/hackos/hackos.env`, without secrets |
| [`deploy/.secrets.example`](../../deploy/.secrets.example) | Template of staging's `/etc/hackos/hackos.secrets`. Wins over the other file |
| [`.env.example`](../../.env.example) | Overrides for the API on your computer |
| [`apps/mobile/.env.example`](../../apps/mobile/.env.example) | Public values compiled into the mobile app |

In the tables, "secret" marks a value that goes in the secrets file in staging. An empty default
means that the feature stays off or uses its fallback. `true` and `false` are the only values of a
switch.

[`check-env.sh`](../../deploy/scripts/check-env.sh) checks the required values, the format of the
main ones and the blocks that must be complete, without printing any value. Every deployment runs it.

## Required

The deployment stops when one of these is missing or still says `CHANGE_ME`.

| Variable | Use |
|---|---|
| `IMAGE_TAG` | Release to run: `sha-` and the 40 lowercase characters of the commit |
| `API_DOMAIN`, `WEB_DOMAIN` | Public host names, without a scheme. Compose builds `BETTER_AUTH_URL` and `WEB_URL` from them |
| `CORS_ORIGINS` | Allowed browser origins, separated by commas. Must include `https://${WEB_DOMAIN}` |
| `POSTGRES_USER`, `POSTGRES_DB` | Database user and name |
| `POSTGRES_PASSWORD` | Secret |
| `VALKEY_PASSWORD` | Secret |
| `MINIO_ROOT_USER` | MinIO administrator. Reaches only `minio`, `minio-init` and the backup client |
| `MINIO_ROOT_PASSWORD` | Secret |
| `S3_ACCESS_KEY` | Account the application uses in MinIO. `minio-init` creates it and limits it to the bucket |
| `S3_SECRET_KEY` | Secret |
| `BETTER_AUTH_SECRET` | Secret. Signs sessions, removal PINs, TV ids and the GitHub state |
| `MAIL_FROM_ADDRESS` | Sender of the notifications |
| `SMTP_HOST` | SMTP relay |

With `NODE_ENV=production` the API and the worker do not start when `BETTER_AUTH_SECRET` is empty,
shorter than 32 characters, the development value, a placeholder or almost a single repeated
character (#537). Generate it with `openssl rand -base64 32`.

`S3_PUBLIC_URL` is not checked when empty, but production needs it: without it the logo URLs have no
host.

## Network, storage and images

| Variable | Default | Use |
|---|---|---|
| `PUBLISH_BIND_ADDRESS` | `0.0.0.0` | Address of the published ports. `127.0.0.1` when the TLS proxy runs on the same host |
| `API_PUBLISH_PORT`, `WEB_PUBLISH_PORT`, `WORKER_METRICS_PUBLISH_PORT` | `3000`, `3001`, `9464` | Host ports. The `proxy` service publishes them, not the replicas (#1327) |
| `S3_PUBLISH_PORT` | `9000` | Host port of the MinIO S3 API |
| `PROXY_TRUSTED_PROXIES` | `private_ranges` | Ranges, separated by spaces, from which `proxy` accepts `X-Forwarded-For`. Must include the TLS proxy, or every request shares its address in rate limits and audit |
| `EDGE_NETWORK_NAME` | `hackos-edge` | Docker network of a tunnel on the same host |
| `EDGE_NETWORK_EXTERNAL` | `false` | `true` when that network already exists. `proxy` joins it as `api` and `web`, and `minio` with its own name |
| `HACKOS_DATA_DIR` | `/mnt/data` | Absolute path of the persistent volume, with `postgres/`, `minio/` and `maintenance/` |
| `S3_BUCKET` | `hackos` | Bucket that `minio-init` creates |
| `S3_REGION` | `us-east-1` | Region the S3 client signs with |
| `S3_PUBLIC_URL` | empty | Public HTTPS base of the company logos. It does not create the route ([ingress](../../deploy/README.md#network-and-ingress)) |
| `API_IMAGE_TAG`, `WEB_IMAGE_TAG` | `IMAGE_TAG` | Tag of each image. The deployment script sets them; do not write them in the host file |
| `ANDROID_APP_CERT_SHA256` | empty | SHA-256 fingerprints of the Android signing certificates, separated by commas, for `/.well-known/assetlinks.json` ([app links](../../deploy/README.md#app-links-for-company-tags-935)) |

## API and worker

| Variable | Default | Process | Use |
|---|---|---|---|
| `LOG_LEVEL` | `info` | both | Pino level |
| `DB_POOL_MAX` | `24` | both | Connections of each process. Read [when to change it](./production-capacity.md#db_pool_max) first |
| `DB_IDLE_TIMEOUT_MS` | `30000` | both | Closes an idle connection |
| `DB_CONNECTION_TIMEOUT_MS` | `10000` | both | Longest wait for a connection |
| `DB_STATEMENT_TIMEOUT_MS` | `30000` | both | Longest statement |
| `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS` | `30000` | both | Longest idle transaction |
| `SSE_NAMESPACE` | `production` | both | Prefix of the Valkey channels. The same in the API and the worker, and a different one in each environment that shares a Valkey ([why](../api/realtime.md#one-namespace-per-environment-897)) |
| `SSE_MAX_CONNECTIONS_GLOBAL` | `2000` | API | Open streams per process |
| `SSE_MAX_CONNECTIONS_PER_TOPIC` | `500` | API | Streams per topic |
| `SSE_MAX_CONNECTIONS_PER_CLIENT` | `20` | API | Streams per client |
| `SSE_WRITE_TIMEOUT_MS` | `5000` | API | Time a slow client has to read before it is disconnected |
| `SHUTDOWN_DRAIN_TIMEOUT_MS` | `20000` | API | Time to finish requests when a replica stops (#1327). Compose does not pass it to the worker, which uses the default plus 5 s |
| `SSE_DRAIN_SPREAD_MS` | `5000` | API | Window over which a stopping replica closes its streams. Both together must stay under the 30 s `stop_grace_period` |
| `REQUEST_ADMISSION_MAX_CONCURRENT` | `96` | API | Requests admitted at once. Without Compose, four times `DB_POOL_MAX` ([admission](../api/request-admission.md), #1367) |
| `REQUEST_ADMISSION_MAX_WAIT_MS` | `10000` | API | Longest wait for admission. After it, `503` with `Retry-After` |
| `REQUEST_ADMISSION_MAX_HOLD_MS` | `300000` | API | Longest a request holds its slot. After it the slot is released and the log names the route |
| `RATE_LIMIT_SCAN_MAX`, `RATE_LIMIT_SCAN_WINDOW_SECONDS` | `120`, `60` | API | Scans per staff account and window ([rate limiting](../api/rate-limiting.md#scanner-capacity-560)) |
| `RATE_LIMIT_SNAPSHOT_MAX`, `RATE_LIMIT_SNAPSHOT_WINDOW_SECONDS` | `20`, `60` | API | Scanner snapshots per staff account and window |
| `NOTIFICATION_OUTBOX_BATCH_SIZE` | `100` | worker | Messages the dispatcher takes per tick, from 1 to 500 |
| `CAMPAIGN_EMAIL_PER_MINUTE` | `300` | worker | Campaign emails a minute, for all the workers together. Always below what the relay accepts (#1420) |

## Mobile app

| Variable | Default | Process | Use |
|---|---|---|---|
| `MOBILE_APP_SCHEME` | `hackos` | both | URL scheme of the app |
| `MOBILE_MIN_BUILD` | `0` | both | Oldest build accepted when a build does not name its platform. Below it the API answers `426 upgrade_required`. `0` accepts all |
| `MOBILE_MIN_BUILD_IOS`, `MOBILE_MIN_BUILD_ANDROID` | `MOBILE_MIN_BUILD` | both | Oldest build of each store, for builds that send `X-HackOS-Platform` ([minimum build](../mobile/release.md#minimum-supported-build)) |
| `LOG_EXPO_PUSH_TICKETS` | `false` | both | Logs the push tickets and receipts |
| `LOG_EXPO_PUSH_TOKENS` | `false` | API | Logs token registration |
| `LOG_EXPO_PUSH_UNSAFE_DEBUG` | `false` | both | Logs token data and whole Expo answers. Only for a short debugging session |

## Mail

The API receives only the four sender variables (`MAIL_FROM_*`, `MAIL_AUTH_FROM_*`), to tell
applicants which address the decision will come from, and `MAIL_SES_EVENTS_TOPIC_ARN`. The rest reach only the worker.
Production setup: [email with Amazon SES](./email-ses.md).

| Variable | Default | Use |
|---|---|---|
| `MAIL_PROVIDER` | `smtp` | The only accepted value |
| `MAIL_FROM_NAME` | `hackOS` | Name of the sender |
| `MAIL_AUTH_FROM_ADDRESS`, `MAIL_AUTH_FROM_NAME` | `MAIL_FROM_*` | Sender of account and admission mail |
| `MAIL_REPLY_TO` | empty | `Reply-To` of every message |
| `MAIL_SES_CONFIGURATION_SET` | empty | Amazon SES configuration set |
| `MAIL_SES_EVENTS_TOPIC_ARN` | empty | SNS topic where that set publishes deliveries, bounces and complaints. Also for the API, which receives them. Needs `MAIL_SES_CONFIGURATION_SET`. Without it, a campaign says that there is no data from the provider ([setup](./email-ses.md#9-results-of-the-campaigns)) |
| `SMTP_PORT` | `587` | |
| `SMTP_SECURE` | `false` | `false` for STARTTLS (587), `true` for TLS from the start (465) |
| `SMTP_REQUIRE_TLS` | `true` | Refuses a STARTTLS relay that cannot encrypt. No effect with `SMTP_SECURE=true` |
| `SMTP_TLS_SERVERNAME` | empty | Name on the relay's certificate when `SMTP_HOST` is a private address |
| `SMTP_USER`, `SMTP_PASS` | empty | Secret. Only for a relay that authenticates |

The code accepts either sender address and uses it for both, but `check-env.sh` always requires
`MAIL_FROM_ADDRESS`. The production worker sends no mail when neither exists.

## Wallet (H28)

API and worker receive the whole block, because the worker pushes pass updates. Without the signing
values, the Wallet routes answer `503`. How the values are used and which ones the web editor
overrides: [Wallet](../features/wallet-passes.md).

| Variable | Default | Use |
|---|---|---|
| `APPLE_PASS_CERTIFICATE_PEM`, `APPLE_PASS_KEY_PEM`, `APPLE_WWDR_CERTIFICATE_PEM` | empty | Secret. All three or none |
| `APPLE_PASS_KEY_PASSPHRASE` | empty | Secret. Only if the key has one |
| `APPLE_PASS_TYPE_IDENTIFIER`, `APPLE_TEAM_IDENTIFIER` | empty | Apple identifiers |
| `APPLE_PASS_ORGANIZATION` | `hackOS` | Organization shown on the pass |
| `APPLE_APNS_ENVIRONMENT` | `production` | `production` or `sandbox`. Live Activities use it too |
| `APPLE_PASS_APP_STORE_ID` | empty | Numeric App Store id, to link the pass to the app |
| `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL` | empty | All or none, together with the key below |
| `GOOGLE_WALLET_PRIVATE_KEY_PEM` | empty | Secret |
| `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` | empty | Approved class. [A different one in each environment](../../deploy/README.md#separate-the-google-wallet-classes-h28) |
| `GOOGLE_WALLET_LOGO_URL`, `GOOGLE_WALLET_HERO_IMAGE_URL`, `GOOGLE_WALLET_WIDE_LOGO_URL` | empty | Public HTTPS images that Google downloads |
| `GOOGLE_WALLET_BACKGROUND_COLOR` | `#a3d5ff` | |
| `WALLET_FOREGROUND_COLOR`, `WALLET_LABEL_COLOR` | `#fafafa`, `#030846` | |
| `WALLET_WEBSITE_URL` | `https://os.hackudc.com` | |
| `WALLET_SHOW_DIRECTIONS`, `WALLET_SHOW_SCHEDULE` | `true` | |
| `WALLET_SCHEDULE_URL` | empty | |
| `WALLET_ANDROID_PACKAGE_NAME`, `WALLET_ANDROID_STORE_URL` | `com.hackudc.os` and its Play page | |
| `WALLET_APPLE_OPTIONS_JSON`, `WALLET_GOOGLE_CLASS_OPTIONS_JSON`, `WALLET_GOOGLE_OBJECT_OPTIONS_JSON` | `{}` | Extra options. Each must be a JSON object |

Write every PEM as the base64 of the file, on one line.

## Live Activities (#966)

API and worker receive them. `APNS_KEY_ID` and `APNS_AUTH_KEY_P8` go together and need
`APPLE_TEAM_IDENTIFIER`. Without them iPhones receive no updates and Android still does. See
[Live Activities](../features/live-activities.md).

| Variable | Default | Use |
|---|---|---|
| `APNS_KEY_ID` | empty | Id of the APNs key |
| `APNS_AUTH_KEY_P8` | empty | Secret. Base64 of the `.p8` file |
| `APNS_BUNDLE_ID` | `com.hackudc.os` | Bundle of the app |
| `LIVE_ACTIVITY_LEAD_MINUTES` | `15` | How long before a schedule item it appears |
| `LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES` | `180` | The same before the deadline, only while the event has no hacking start |
| `LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES`, `LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES` | `60` | Before and after accreditation |

The minutes are starting values: what the event settings store wins.

## GitHub, translation and test accounts

Only the API receives them.

| Variable | Default | Use |
|---|---|---|
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID` | empty | GitHub App. With any of the six missing, linking repositories is off ([setup](../api/github-activity.md#setup)) |
| `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY_PEM`, `GITHUB_WEBHOOK_SECRET` | empty | Secret. The key is a PEM or its base64 |
| `TRANSLATE_PROVIDER` | `google` | `google` or `libretranslate` ([translations](../features/translations.md)) |
| `GOOGLE_TRANSLATE_API_KEY`, `LIBRETRANSLATE_API_KEY` | empty | Secret |
| `LIBRETRANSLATE_URL` | empty | |
| `REVIEW_FIXTURE_PASSWORD` | empty | Secret, at least 8 characters. Password of the store reviewers' accounts |
| `REVIEW_FIXTURE_DELETION_PIN` | empty | Secret, 6 digits. Removal PIN that only those accounts accept (H54) |

## Campaigns (#1420)

API and worker receive them, except the first and the last. Everything here is optional.

| Variable | Default | Use |
|---|---|---|
| `COMPOSE_PROFILES` | empty | `render` starts the [render worker](../../deploy/README.md#render-worker-optional-1420). Without it Compose does not pull its image |
| `RENDER_WORKER_URL` | empty | `http://render:3002` with that profile. Without it, asking for a render answers `503` |
| `BRAND_DIR` | empty | Folder with the [brand of the pieces](../features/brand.md). Empty uses the one of HackUDC, in the API image. `/run/hackos/brand` is a read-only mount of `$HACKOS_DATA_DIR/brand`. If a file in it cannot be used, `api` and `worker` do not start |
| `RENDER_SECRET` | empty | Secret, at least 32 characters. Shared with the render worker. Required with either of the two above |
| `ZERNIO_API_KEY` | empty | Secret. Publishes on social networks, together with the next one. Without them, nothing is scheduled or published |
| `ZERNIO_PROFILE_ID` | empty | Profile of this environment. In Zernio it must be named exactly like `WEB_DOMAIN`, or hackOS refuses to publish, so the values of production do nothing in staging ([provider](../features/campaigns/social-provider.md)) |
| `ZERNIO_WEBHOOK_SECRET` | empty | Secret. Needs the two above |
| `DISCORD_BOT_TOKEN` | empty | Secret. The bot of this environment. With it the worker keeps the bot online. Without it, campaigns do not offer Discord ([setup](../features/campaigns/discord.md)) |
| `DISCORD_CLIENT_SECRET` | empty | Secret, of the same application. Without it, nobody can link a Discord account, for the roles or for the public profile (H43) |
| `RENDER_TIMEOUT_SECONDS` | `300` | Longest render, from 1 to 3600. Only for `render` |

`ZERNIO_API_URL` and `DISCORD_API_URL` point to a fake provider in development. Compose does not pass
them, and in production the API does not start with another address.

## Backups

Only the host script `backup.sh` reads them. No application container receives them, and
`BACKUPS_ENABLED` must stay `false` in staging. See
[Backups in AWS S3](../../deploy/README.md#backups-in-aws-s3) and [restore](./backup-restore.md).

| Variable | Default | Use |
|---|---|---|
| `BACKUPS_ENABLED` | `false` | `true` also takes a backup before each migration |
| `BACKUP_FREQUENCY` | `disabled` | `disabled`, `daily`, `weekly` or `monthly`, for the infrastructure timer. Needs `BACKUPS_ENABLED=true` |
| `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET` | empty | Required with backups on |
| `BACKUP_S3_PREFIX` | none; `hackos` in the template | Required with backups on |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | empty | Secret. IAM key without `s3:DeleteObject`. Required with backups on |
| `BACKUP_STATUS_METRICS_FILE` | empty | Where `backup.sh production status` writes its metrics for node_exporter ([observability](./observability.md)) |

## Values that Compose fixes

Writing these in the host file has no effect.

| Variable | Value | Process |
|---|---|---|
| `NODE_ENV` | `production` | `api`, `worker`, `migrate` |
| `WORKERS_INLINE` | `false` | `api`, `worker` |
| `DATABASE_URL` | Built from `POSTGRES_*` | `api`, `worker`, `migrate` |
| `VALKEY_URL` | Built from `VALKEY_PASSWORD` | `api`, `worker` |
| `BETTER_AUTH_URL`, `WEB_URL` | `https://` and the domains | `api`, `worker` |
| `S3_ENDPOINT` | `http://minio:9000` | `api`, `worker` |
| `TRUST_PROXY` | `true` | `api` |
| `MAINTENANCE_DIR` | `/run/hackos/maintenance` | `api` |
| `METRICS_PORT` | `9464` | `worker` |
| `APP_ENVIRONMENT`, `APP_RELEASE` | Compose project name and API tag, stamped on each log line | `api`, `worker` |
| `MINIO_BROWSER` | `off` | `minio` |

`PORT`, `HOST` and `METRICS_HOST` keep the defaults of `config.ts` (`3000`, `0.0.0.0` and `0.0.0.0`).

`MAINTENANCE_DIR` is a read-only mount of `$HACKOS_DATA_DIR/maintenance`. While a restore or a
planned stop keeps `state.json` there, the API answers `503 maintenance_in_progress` to everything
but its health checks and `GET /api/public/maintenance`. Without the variable, as in development,
the check is off.

`render` receives only `RENDER_SECRET` and `RENDER_TIMEOUT_SECONDS`. `web` receives only `API_DOMAIN`, `WEB_DOMAIN` and `ANDROID_APP_CERT_SHA256`. `migrate` receives only
`NODE_ENV`, `DATABASE_URL` and `BETTER_AUTH_SECRET`. Memory limits are not variables
([capacity](./production-capacity.md)).
