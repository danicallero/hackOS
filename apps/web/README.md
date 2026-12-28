# @hackos/web

The hackOS web app: Next.js 16 (App Router) with React 19, Tailwind CSS v4, shadcn/ui, Better Auth,
react-hook-form with zod, and Phosphor icons. It consumes the API and implements the stories of
`docs/product/user-stories.md`.

**The web is its own service behind Caddy.** It is never served by the API nor routed with it (`web` in
`deploy/docker-compose.yml`).

## Commands

```sh
pnpm dev                             # from the root: API on :3000 and web on :3001
pnpm dev:web                         # web only
pnpm design-system [entry…]          # the interface documentation, with the web running
pnpm --filter @hackos/web typecheck   # next typegen, then tsc --noEmit
pnpm --filter @hackos/web test       # Vitest
pnpm --filter @hackos/web build
pnpm test:ui:browser                 # Playwright (docs/testing/ui-testing.md)
```

`.test.ts` files run in Node and `.test.tsx` in jsdom. A `.test.ts` that needs the DOM or storage goes in
`browserTests` of `vitest.config.ts`.

## Configuration

| Where | API address |
| --- | --- |
| Local | `NEXT_PUBLIC_API_URL` in `apps/web/.env.local`, `http://localhost:3000` by default |
| Deployed | `/runtime-config.js`, from `API_DOMAIN` and `WEB_DOMAIN`, so staging and production use the same image |

Web and API are different origins, so the API must list the web's in `CORS_ORIGINS`. Better Auth derives its
`trustedOrigins` from it, and answers 403 `Invalid origin` without it. This also applies to a local web
against a deployed API.

## Must-know rules

- **The interface is documented in `/design-system`.** Read the entries for what you touch first, then
  [`ui-standard.md`](../../docs/design/ui-standard.md). `pnpm check:patterns` enforces its bans.
- **Gate by capability, never by role** (H8, H55): `useCan(cap)` and the entries of `lib/nav.ts`. The API
  still checks every route; the interface only hides what cannot be used.
- **Capability and event names** come from `@hackos/shared`, never inline.
- **One way to the API:** `lib/api.ts`. Public reads go anonymous, private ones with credentials, and errors
  arrive as `ApiError`. Never render `ApiError.message`; use `apiErrorText`.
- **Reads** go through `useLiveQuery` or `useServerResource` ([server state](../../docs/web/server-state.md)).
- **Accounts:** sign-up, sign-in, verification and password reset go through `lib/auth-client.ts`, then
  `refresh()` the session.
- **Theme tokens only**, from `styles/theme.css`. No hex or oklch in a component.
- **Copy** goes through `t()` of `lib/i18n.ts`, with `es`, `gl` and `en` in `packages/shared/locales/`
  ([copy](../../docs/design/README.md#copy-and-localization)).
- **Reuse before building:** `components/ui`, then `components/common`, then `components/layout`. Shared code
  never imports route files.
- `src/types/static-images.d.ts` repeats Next's image types, so a clean checkout typechecks without
  `next-env.d.ts`.

## Topics

| Topic | Read |
| --- | --- |
| Directory layout, ownership, splitting pages, adding a module | [page-structure](../../docs/web/page-structure.md) |
| Reads, cache, live updates, viewed edition | [server-state](../../docs/web/server-state.md) |
| Shared components, avatars, drag and drop | [components](../../docs/web/components.md) |
| Page canvas, headers, views, settings pages, tab titles | [layout](../../docs/web/layout.md) |
| Dates, pickers, search, validation, unsaved changes, Markdown | [forms](../../docs/web/forms.md) |
| `DataTable`, server pages, filters, libraries | [tables](../../docs/web/tables.md) |
| Toasts, errors, retry, skeletons | [feedback](../../docs/web/feedback.md) |
| Applications, projects, schedule, companies, logistics, accounts, public pages | [screens](../../docs/web/screens.md) |
| Onboarding and social sharing | [onboarding](../../docs/web/onboarding.md) |
| Help desk (H61-H67) | [help-desk](../../docs/web/help-desk.md) |
| Theme, tokens, overlays, shortcuts, accessibility, branding | [design/web](../../docs/design/web.md) |
| Destinations and who sees them | [navigation](../../docs/design/navigation.md) |
