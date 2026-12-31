# API reference

What each module of `apps/api` owns and the rules they all share. Request and response shapes are not
written here: `/documentation` (Swagger UI) shows them from the Zod schema of each route.

[User stories](../product/user-stories.md) say what the product must do and
[the invariants](../product/rules.md) what must never break. Both win over these pages.
[Architecture](../architecture.md) has the services and the order in which modules may depend on each
other.

## Modules

Each domain is a folder `apps/api/src/modules/<domain>/`. If it has routes or workers it exports
`register<Domain>Module(app)`, with one line in `src/modules/index.ts`, in alphabetical order. A module
owns its routes and its tables: another module calls its exported functions and never writes SQL on
them.

| Module | Stories | Page |
|---|---|---|
| access | H8 | [Authorization](./access.md) |
| account, identity | H1-H10 | [Identity](./identity.md) |
| account-removal | H54 | [Account deletion](../features/account-deletion.md) |
| applications | H11-H15, H27 | [Applications](./applications.md) |
| brand | #2138 | [Brand of the campaign pieces](../features/brand.md) |
| campaigns | #1420, H53 | [Campaigns](../features/campaigns.md) |
| certificates | #1083 | [Certificates](../features/certificates.md) |
| challenges | H44, H74 | [Sponsors](./sponsors.md#challenges-h44-h74) |
| diary | #935 | [Event diary](../features/diary.md) |
| directory | #934 | [Public profile](../features/public-profile.md) |
| editions | H8, H53 | [Editions](../features/editions.md) |
| event | H45, H47 | [Event settings](../features/event-settings.md) |
| exports | H54, H56 | [Exports](./reporting.md) |
| form-libraries | H11, H16 | [Form libraries](../features/form-libraries.md) |
| github | H18 | [GitHub activity](./github-activity.md) |
| helpdesk | H61-H67 | [Help desk](../features/help-desk.md) |
| live-activities | #966 | [Live Activities](../features/live-activities.md) |
| logistics | H22-H28, H48 | [Logistics and schedule](./logistics.md) |
| notifications | H50-H53 | [Notifications](../features/notifications.md), [audit trail](./audit-trail.md) |
| onboarding | H2, H15 | [Onboarding](../features/onboarding.md) |
| projects | H16-H21, H60 | [Projects](../features/projects.md) |
| queue | H29-H42 | [Judging](./judging.md) |
| realtime | #892 | [Realtime](./realtime.md) |
| reminders | H51, H52 | [Background workers](./background-workers.md) |
| reports | H18 | [Content reports](../features/content-reports.md) |
| rsvps | #933 | [RSVPs](../features/catering-rsvp.md) |
| sponsor-access, sponsors | H43-H46, H58, H68-H74 | [Sponsors](./sponsors.md) |
| statistics | H27 | [Statistics](../features/statistics-dashboard.md) |
| telemetry | #544 | [Realtime metrics](./realtime.md#limits-and-metrics) |
| translation-review, translations | H50 | [Translations](../features/translations.md) |
| wallet | H28 | [Wallet passes](../features/wallet-passes.md) |

## Rules every module follows

### Permissions (H8)

Guard with `requireCapability(CAPABILITIES.X)` or `requireAnyCapability(...)`, never a role. Every route
declares a `RouteAccessPolicy`, and [`route-policy.md`](./route-policy.md) lists them all; regenerate it
with `pnpm --filter @hackos/api route-policy:audit`. Hiding a control on screen is not a check. Mutations
also need a verified primary email unless the route says otherwise. Details: [authorization](./access.md).

### Editions

Event data carries `event_key`, the `X-Edition` header picks the edition, and a closed one is read-only.
Read [edition scope](./access.md#edition-scope) before adding event data or a route that writes.

### Errors

Throw a subclass of `AppError`; never swallow a failure or answer success without doing the work. Clients
decide on `details.code` and never show `message`. See [errors](./errors.md).

### Updates keep what they leave out

The body of a `PUT` or `PATCH` never has a Zod `.default(...)`: a field that is not sent keeps its value,
and `null` or an empty list clears it. Defaults belong to the schema that creates. `.partial()` does not
remove them, so declare the shared fields without defaults and add them only for creation, as
`notifications/schemas.ts` does. `test/update-defaults.test.ts` fails on a new one.

### Audit (H53)

A mutation that somebody could ask about later calls `audit(client, …)` inside the same transaction as the
write, never after it. What to record and what to leave out: [audit trail](./audit-trail.md).

### Concurrency and idempotency

State transitions run in `withTransaction` with `SELECT … FOR UPDATE`, so exactly one request wins
([invariants](../product/rules.md)). Critical mutations add `preHandler: idempotencyGuard`: the same
`Idempotency-Key` with the same body gets the stored answer. Which routes need it and what happens in each
case: [idempotency](./idempotency-matrix.md).

### Realtime

`broadcast(topic, EVENT, data)` after the commit, with names from `packages/shared/src/events.ts`. See
[realtime](./realtime.md).

### Background work

`registerWorker(name, processor)` when the module is imported. Every worker and how it retries:
[background workers](./background-workers.md).

### Text in three languages

Everything a person reads, on screen or in a message, exists in `es`, `gl` and `en`. `pnpm check:copy`
fails when one is missing or when a story id or a capability key would reach the reader.

## Other pages

[Rate limiting](./rate-limiting.md), [request admission](./request-admission.md),
[database](./database-schema.md), [changing the schema](./schema-changes.md) and
[testing](../testing/README.md).
