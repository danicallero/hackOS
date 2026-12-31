# apps/web

Read the `/design-system` entries for what you touch first
(`pnpm design-system [entry…]`, with the web app running): it is the documentation
of the interface. Then `.claude/reflections/lessons-web.md`,
`apps/web/README.md` and `docs/design/ui-standard.md`, and only what the change needs from
`docs/design/web.md` (use its index; TV: `docs/design/tv.md`) and `docs/web/`
(topics in `apps/web/README.md`).

## Copy from

- List page: `src/app/(app)/announcements/page.tsx`
- Shared components: `src/components/common/`; never fork one.

## Before you finish

1. `pnpm --filter @hackos/web typecheck`, `pnpm --filter @hackos/web test`, `pnpm lint`.
2. `pnpm test:ui:browser screen-coherence.spec.ts --project=chromium`: every page, as drawn.
3. A changed component or usage rule: its `/design-system` entry says so, with a do/don't example.
4. A visible change: screenshots in a PR comment (`docs/testing/ui-testing.md`).
