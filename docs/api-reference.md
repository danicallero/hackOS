# API reference — module and convention overview

The map of `apps/api`: what each module owns and the rules all modules share.
Read the page under [`api/`](./api/) for the module or topic you touch.
Route request/response shapes are not written here: they are generated from each
route's Zod schema and served at `/documentation` (Swagger UI).

Functional source of truth: [`plan/historias-hackos.md`](../plan/historias-hackos.md).
Hard invariants: [`plan/07-datos-relevantes-ers.md`](../plan/07-datos-relevantes-ers.md).
Both win over this page.

Elsewhere: local setup in the root [`README.md`](../README.md) (`pnpm infra:up`,
migrations, seeding, running the apps), deployment in
[`architecture.md`](./architecture.md), retries and the outbox in
[`background-workers.md`](./background-workers.md), the policy of every route in
[`access-control-route-ledger.md`](./access-control-route-ledger.md) (generated).

## Shape of the system

Fastify 5 + `fastify-type-provider-zod`, raw parameterized SQL via `pg` (no ORM,
`architecture.md` §8), Better Auth sessions, BullMQ + Valkey for background work
and realtime fan-out, S3-compatible storage (MinIO) for files. Postgres is the
only durable source of truth; Valkey and in-memory SSE subscriber lists are
disposable (`architecture.md` §4). API and worker ship as one image
(`apps/api/Dockerfile`); the worker runs `dist/worker.js` and opens no HTTP
listener.

## Modules

Each domain is `apps/api/src/modules/<domain>/`; domains with routes or workers export
`register<Domain>Module(app)`, registered with one alphabetical line in
`src/modules/index.ts`. Shared domain functions need no registration. A module owns its routes and DB access (no cross-module
raw SQL: call the other module's exported function) and registers any background
work with `registerWorker(name, processor)` at import time (`lib/queues.ts`).

| Module | Stories | Page |
|---|---|---|
| access | | Role authority and audience helpers |
| account | H1-H10 | [identity](./api/identity.md#identity-h1h10) |
| account-removal | H54 | [account deletion](./account-deletion.md) |
| applications | H11-H15, H27 | [applications](./api/applications.md) |
| brand | #2138, H53 | [brand](./brand.md) |
| campaigns | #1420, H53 | [campaigns](./campaigns.md) |
| certificates | #1083 | [reporting](./api/reporting.md#certificates-1083) |
| challenges | H44, H74 | [sponsors](./api/sponsors.md#challenges-h44-h74) |
| diary | #935 | [identity](./api/identity.md#diary-935) |
| directory | #934 | [identity](./api/identity.md#directory-934) |
| editions | H8, H53 | [identity](./api/identity.md#editions-multi-edition--h8-h53) |
| event | H45, H47 | [logistics](./api/logistics.md#event-h45-h47) |
| exports | H54, H56 | [reporting](./api/reporting.md#exports-h54-h56) |
| form-libraries | H11, H16 | [applications](./api/applications.md#form-libraries) |
| github | | [projects and queue](./api/projects-and-queue.md#github) |
| helpdesk | H61-H67 | [projects and queue](./api/projects-and-queue.md#helpdesk-h61h67) |
| identity | H1-H10 | [identity](./api/identity.md#identity-h1h10) |
| live-activities | #966, H38 | [notifications](./api/notifications.md#live-activities-966--h38-h25-h26-h59-h19-h22) |
| logistics | H22-H28, H59 | [logistics](./api/logistics.md#logistics-h22h28-h59) |
| notifications | H50-H53 | [notifications](./api/notifications.md#notifications-h50h53) |
| onboarding | H2, H15 | [identity](./api/identity.md#onboarding-hackudc-2027-onboarding) |
| projects | H16-H21, H60 | [projects and queue](./api/projects-and-queue.md#projects-h16h21-h60) |
| queue | H29-H42 | [projects and queue](./api/projects-and-queue.md#queue-h29h42) |
| realtime | #892 | [realtime](./api/realtime.md) |
| reminders | | [background workers](./background-workers.md) |
| reports | H18 | [projects and queue](./api/projects-and-queue.md#reports-h18) |
| rsvps | | [logistics](./api/logistics.md#rsvps) |
| sponsor-access | | [sponsors](./api/sponsors.md) |
| sponsors | H43-H46, H58, H68-H74 | [sponsors](./api/sponsors.md) |
| statistics | H27 | [reporting](./api/reporting.md#statistics-h27) |
| telemetry | #544 | [reporting](./api/reporting.md#telemetry-544) |
| translation-review | H50 | [translations](./translations.md) |
| translations | H50 | [translations](./translations.md) |
| wallet | H28 | [logistics](./api/logistics.md#logistics-h22h28-h59) |

## Cross-cutting conventions

A route or PR that does not follow one of these is the exception to flag.

### Capability-based authorization (H8)

Guard with `requireCapability(CAPABILITIES.X)` / `requireAnyCapability(...)`
(`lib/capabilities.ts`), never a role. Names live in
[`packages/shared/src/capabilities.ts`](../packages/shared/src/capabilities.ts).
Every route declares a `RouteAccessPolicy`; hiding a control in the UI is never
the access check, and `public` is an explicit, audited allowlist entry.
Details: [access](./api/access.md).

### Edition scope (multi-edition)

Event data carries `event_key`; the `X-Edition` header picks the viewed edition;
closed editions are read-only. Read
[edition scope](./api/access.md#edition-scope-multi-edition) before adding event
data or a mutating route.

### Primary-email verification boundary (H1–H3)

Unverified accounts may sign in, but authenticated, capability and contextual
mutations require a verified primary email by default
([details](./api/access.md#primary-email-verification-boundary-h1h3)).

### Errors

Throw `AppError` subclasses (`runtime/errors.ts`); never swallow a failure or return
silent success. Clients branch on `details.code` (names in
`packages/shared/src/error-reasons.ts`) and never show `message`. Classes, shape
and reason copy: [errors](./api/errors.md).

### Updates keep what they leave out

A `PUT` or `PATCH` body never has a Zod `.default(...)`: an omitted field keeps its
stored value, and `null` or an empty list clears it. Defaults belong to the create
schema. `.partial()` does not remove them, so declare the shared fields without
defaults and add them only for creation, as `notifications/schemas.ts` does.
`test/update-defaults.test.ts` fails on a new one.

### Audit (H53)

Any sensitive mutation calls `audit(client, { actorId, entityType, entityId,
action, before?, after? })` (`lib/audit.ts`) **inside the same transaction** as
the domain write, never after commit. Reading the trail needs `audit:read`
(`GET /api/audit`: rows carry `actor_id`, null for system writes, plus
`actor_name`/`actor_surname`/`actor_email` joined from `users`; `search`
matches names of people and things). Policy and action catalog: [Audit trail](./audit-trail.md).

### Concurrency & idempotency (`plan/07` §2)

State transitions (queue actions, confirmations, badge/ticket mutations,
role edits) run inside `withTransaction` with `SELECT ... FOR
UPDATE` on the row(s) being transitioned, so exactly one concurrent request
wins and the others see the post-transition state, not a race. Critical
mutations additionally carry `preHandler: idempotencyGuard` (`lib/idempotency.ts`):
the same `Idempotency-Key` + same body replays the stored response instead of
re-executing; the same key with a *different* body is a 409; a concurrent
in-flight duplicate is a 409 with a retry hint. A 5xx, 408, 409, 425 or 429
response is not stored, so the same key runs again (account removal routes
store the 4xx ones). This is what lets a mobile
scanner replay its offline queue after reconnecting without double-scanning.
The complete route classification and durable-side-effect boundary are in
[`idempotency-matrix.md`](./idempotency-matrix.md).

### Realtime (SSE)

Publish with `broadcast(topic, EVENT, data)` (`lib/sse.ts`), event names from
[`packages/shared/src/events.ts`](../packages/shared/src/events.ts). Transport,
topics and the shared read cache: [realtime and caching](./api/realtime.md).

### Background work

Background work uses two patterns. Repeatable BullMQ ticks drain durable
Postgres tables such as `notification_outbox`, due confirmations, scheduled
reveals, room queues, and schedule reminders. Event-driven BullMQ jobs carry
explicit payloads for account-removal retries, data-subject requests, wallet sync, and queue participant invalidations. Each processor
defines its own idempotency/retry behavior; see
[`background-workers.md`](./background-workers.md) for the complete map.

### Trilingual copy (i18n)

Anything a user reads — UI strings and outbound notification templates alike
— ships with `es`/`gl`/`en` at minimum; `pnpm check:copy` enforces that no
i18n entry is missing a language and that no story id or capability key
leaks into user-facing text.

## Exploring the live API

- `/documentation`: Swagger UI from every route's Zod schema, the authoritative
  request/response reference.
- `pnpm --filter @hackos/api route-policy:audit`: regenerates the route ledger.
- `apps/api/test/helpers.ts`: `useTestApp()` (per-test database/Valkey reset,
  lazy `getApp`), `truncateAll()`, `createUser()`,
  `createUserWithCapabilities([...])`, `asUser(id)` for `app.inject()`. Tests run
  against real Postgres/Valkey, no mocks.
