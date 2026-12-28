# apps/mobile

Read `.claude/reflections/lessons-mobile.md` and `docs/mobile/README.md`. Then only the
`docs/mobile/<area>.md` for your screen, and `docs/design/mobile.md` (component
contract first).

## Copy from

- Content page: `components/company-profile-screen.tsx`
- Its frame (wash, title, bar title): `components/detail-page.tsx`
- Sections and rows: `components/page-section.tsx`
- Tokens: `@/theme`

## Before you finish

1. `pnpm --filter @hackos/mobile typecheck`, `pnpm --filter @hackos/mobile test`, `pnpm lint`.
2. A visible change: screenshots in a PR comment (`docs/testing/ui-testing.md`).
