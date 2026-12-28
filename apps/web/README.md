# @hackos/web

The hackOS web frontend — Next.js (App Router) + shadcn/ui, styled with the
HackUDC landing identity through a shared edition theme. It consumes the Fastify
API (Better Auth included) and follows the same user stories (`docs/product/user-stories.md`) as the
backend, one workstream at a time.

> **The web app is its own deployable service behind Caddy.** It is never
> served by, or routed together with, the API. See the `web` service in
> `deploy/docker-compose.yml`.

## Stack

- **Next.js 16** (App Router, RSC, Turbopack), **React 19**, TypeScript.
- **Tailwind CSS v4** with CSS-variable theme tokens.
- **shadcn/ui** (new-york structure, edition CSS-variable theme) as the primitive layer.
- **Better Auth** browser client (`better-auth/react`) against the API's
  `/api/auth/*`.
- **react-hook-form + zod** for forms, **Sileo** for toasts,
  **next-themes** for light/dark, **@phosphor-icons/react** for icons,
 **qrcode.react** for locally-rendered QR codes, so QR payloads never need to
  travel to a third-party image service.
- `@hackos/shared` for the capability catalog and SSE event contract — the
  same single source the API uses.

## Local development

```sh
pnpm dev            # from the repo root: API on :3000 + web on :3001
pnpm dev:web        # web only
pnpm --filter @hackos/web build      # production build
pnpm --filter @hackos/web typecheck  # tsc --noEmit
pnpm --filter @hackos/web test       # vitest — colocated *.test.ts(x) unit tests
pnpm test:ui:browser                 # Playwright browser + responsive mobile run (root)
```

The browser UI suite lives in [`../../e2e/browser`](../../e2e/browser) and its
full setup is documented in [`../../docs/testing/ui-testing.md`](../../docs/testing/ui-testing.md).
Use accessible roles and names in browser tests. When a flow must remain stable
across the web and native clients or across locales, add a shared contract to
`@hackos/shared/ui-test-ids` and wire it to `data-testid`/`testID` at the
interactive control.

Config: `NEXT_PUBLIC_API_URL` (e.g. in `apps/web/.env.local`) is the local
development override for the API origin (default `http://localhost:3000`). In
deployment, the shared image serves `/runtime-config.js` from `API_DOMAIN` and
`WEB_DOMAIN`, so staging and production can use the same image digest. Because
the web and API are different origins, the API must trust the web origin in
**two** places:

- `CORS_ORIGINS` (API env) — browser CORS.
- Better Auth `trustedOrigins` — derived from `CORS_ORIGINS`, plus
  `http://localhost:3001` automatically in dev. Without this Better Auth 403s
  sign-in with `Invalid origin`.

To point the local web at a **deployed** API, set `NEXT_PUBLIC_API_URL` to that
host and make sure the deployment includes your web origin in `CORS_ORIGINS`
(and is running this branch, so cross-site session cookies — `SameSite=None;
Secure` in production — are enabled).

Unit tests run pure `.test.ts` suites in Node and component `.test.tsx` suites in
jsdom. `.test.ts` suites that need DOM or storage APIs are listed in
`browserTests` in `vitest.config.ts`; add new ones there.

## Must-know rules

- **Trace stories.** Reference the story id (`H7`) in commit messages and
  non-obvious comments, exactly like the API.
- **Gate by capability, never role (H8/H55).** Use `useCan(cap)` /
  `nav.ts` entries. `me.role` is illustrative display
  only. The API still enforces every route — UI gating just hides what a user
  can't use.
- **Capabilities & events live in `@hackos/shared`.** Never inline capability
  or event string literals.
- **One API entry point.** Call the backend through `lib/api.ts` (`api.get/...`):
  public reads go anonymous, private calls send credentials, and the API's
  `{ error: { code, message }}` envelope surfaces as `ApiError`. Never render
  `ApiError.message` (English server copy): use `apiErrorText`.
- **Auth through the Better Auth client.** All sign-up/in/out, verification and
  password reset go through `lib/auth-client.ts`, then `refresh()` the session.
- **Theme tokens only.** Style with semantic tokens (`bg-background`,
  `text-muted-foreground`, `border`, `text-destructive`, …) defined in
  `styles/theme.css` and mapped to Tailwind in `app/globals.css`. Never hardcode
  hex/oklch in a component. Spacing, type scale and tokens are specified in
  [`docs/design/README.md`](../../docs/design/README.md); components, sizes and motion in
  [`docs/design/ui-standard.md`](../../docs/design/ui-standard.md) (the contract). Read both
  before building screens.
- **All copy through `lib/i18n.ts`'s `t()` (i18next), in all three locales.**
  Every user-facing string is a resource entry in
  `packages/shared/locales/{en,es,gl}/{common,web}.json` with `es`, `gl`, and
  `en` — no hardcoded literals in components, no partial entries. Copy must
  never leak story IDs (`H29`) or capability keys (`queue:admin`); `pnpm
  check:copy` (part of `pnpm lint`) enforces both rules.
- **Reuse before building.** Check `components/ui` (shadcn), then
  `components/common`, then `components/layout`. Which component a screen uses is
  fixed by [`docs/design/ui-standard.md`](../../docs/design/ui-standard.md)
  (`pnpm check:patterns` enforces its bans). Feature code never imports route files.
- **Reads** go through `useLiveQuery` / `useServerResource`; no module-level caches
  or `useEffect` + `api.get`, and a failed read is never an empty list.
- **Static images:** `src/types/static-images.d.ts` carries Next's image
  declarations so a clean checkout typechecks without `next-env.d.ts`.

## Browser server state

Read [server state and realtime](../../docs/web/server-state.md) before adding or
changing any read, cache key or live update.

## Page structure

Split a page by meaning, not length. `pnpm check:pages` lists a `page.tsx` past 600
lines and fails past 680. Rules: [page structure](../../docs/web/page-structure.md).

## Topics

| Topic | Read |
| --- | --- |
| Directory layout, ownership, splitting pages, adding a module | [page-structure](../../docs/web/page-structure.md) |
| Server state, caching, viewed edition, realtime | [server-state](../../docs/web/server-state.md) |
| Theme, icons, primitives, shared widgets, buttons, sizing, drag and drop | [components](../../docs/web/components.md) |
| Page canvas, headers, tabs, settings pages, app shell, tab titles | [layout](../../docs/web/layout.md) |
| Date inputs, pickers, selects, search, validation, unsaved changes, Markdown | [forms](../../docs/web/forms.md) |
| `DataTable`, filters, Users roster, libraries | [tables](../../docs/web/tables.md) |
| Toasts, errors, access denied, skeletons | [feedback](../../docs/web/feedback.md) |
| Application review and judging (H13, H14, H36) | [applications](../../docs/web/applications.md) |
| Projects, gallery, challenge records (H16-H21, H60) | [project-screens](../../docs/web/project-screens.md) |
| Schedule, calendar, speakers (H44, H48, H59) | [schedule-screens](../../docs/web/schedule-screens.md) |
| Invitations, onboarding, profile, help desk (H61-H67) | [accounts](../../docs/web/accounts.md) |
| Home, sponsors, indexing, legal documents | [public-pages](../../docs/web/public-pages.md) |
