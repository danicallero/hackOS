# apps/api

Read `docs/api-reference.md` (rules and module map), then only the
`docs/api/<area>.md` for your module. Conventions: root `CLAUDE.md`.

## Copy from

- Route with capability, idempotency, audit and transaction:
  `src/modules/notifications/routes/announcements.ts`
- State transition with row locks and broadcast: `src/modules/queue/transitions.ts`
- Test setup: `test/helpers.ts`

## Before you finish

1. Happy path, business error, and concurrency or idempotency tests.
2. `pnpm --filter @hackos/api test` and `pnpm lint`.
3. Route `summary`/`description` and the `docs/api/` file are current.
