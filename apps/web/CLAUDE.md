# apps/web

Read `.claude/reflections/lessons-web.md`, `apps/web/README.md` and
`docs/ui-standard.md`. Then only what the change needs from
`docs/design-web.md` (use its index; TV: `docs/design-tv.md`) and `docs/web/`.
Live components: `/design-system`.

## Copy from

- List page: `src/app/(app)/announcements/page.tsx`
- Shared components: `src/components/common/`; never fork one.

## Before you finish

1. `pnpm --filter @hackos/web typecheck`, `pnpm --filter @hackos/web test`, `pnpm lint`.
2. A changed shared component: its `/design-system` page is current.
3. A visible change: screenshots in a PR comment (`docs/ui-testing.md`).
