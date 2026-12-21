# @hackos/web

The hackOS web frontend — Next.js (App Router) + shadcn/ui, styled with the
HackUDC landing identity through a shared edition theme. It consumes the Fastify
API (Better Auth included) and follows the same user stories (`plan/historias-hackos.md`) as the
backend, one workstream at a time.

> **The web app is its own deployable service behind Caddy.** It is never
> served by, or routed together with, the API. See the `web` service in
> `deploy/docker-compose.yml`.

Views that share one header (Home, Sponsor logistics) keep it in their route
`layout.tsx` with an `UnderlineNav` in its `nav`. To put a view's buttons on that title
row, wrap them in `HeaderActions`; a `PageHeader` rendered inside such a host
does this for its own actions, and drops its `state` and `meta`.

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

Realtime readers share one authenticated fetch/SSE transport per tab through
`lib/sse-broker.ts`, with canonical identity owned by `SessionProvider` and
100 ms scope-union coalescing. `useEventSource`, `useLiveReload` and `useLiveQuery` take a
`REALTIME_SCOPES` value (`domainScope(topic)` / `reviewScope(id)` for the
parameterized ones), never a stream URL; recovery and sequence gaps stay scope-specific. Public TV uses one
payload-free stream. See [realtime transport](../../docs/realtime-transport.md)
for the contract, bounds, revocation and migration behavior.

## Indexing

Only public information is indexed: home (`/`), `/timetable`, `/privacy`, `/terms`
and the public gallery (`/gallery`, open to anonymous viewers while the gallery
audience is public), plus `/llms.txt` (`app/llms.txt/route.ts`) describing them
and the read-only public JSON for assistants. Everything else is out: the root
layout sets `robots` metadata, `next.config.ts` sends `X-Robots-Tag: noindex`
on every route outside that list (static icons and generated images included),
`app/robots.ts` disallows all but the list, and the API
sends the same header on every response (photos, CVs, project files, wallet
images, certificates). Whatever is served from the public S3 host (company logos,
and any future public prefix such as gallery images) never passes through the API,
so the Caddy block of that host adds the header (`deploy/README.md`).
Images are never indexed (`noimageindex`). Adding a public page to the index means
updating the three places together: `robots.ts`, the `headers()` pattern and the page's
`INDEXABLE_ROBOTS` metadata.

## Edition theme

`src/styles/theme.css` is the visual source of truth: the HackUDC 2027 palette,
Inter/Arvo font roles, semantic light/dark colors, control/surface geometry,
and title scale. `src/app/globals.css` imports it and exposes the standard
shadcn/Tailwind utilities; every management page inherits it through the root
layout. Buttons use `rounded-button`, fields use `rounded-control`, navigation
uses `rounded-frame`, and shared headings use `font-display` via the type classes.
New visitors follow the system appearance; saved light/dark/system preferences survive.

For the next edition, update the theme and font assets/loaders rather than
restyling pages. The source landing, token mapping and step-by-step edition
workflow are in [`docs/DESIGN.md` §2](../../docs/DESIGN.md#edition-standard-hackudc-2027).
`/design-system` is the reference site: Foundations (principles, colour, spacing, radius,
shadow, layers, type, opacity, motion, empty-state art) read live from the
stylesheet, one page per component with a fixed anatomy, and Patterns that
build each v2 template (index, record, inbox, settings, dashboard, live
console) from the shared primitives with synthetic data, without requiring a
signed-in account. Entries are registered in `registry.ts` (components grouped by purpose) and
deep-link with `?view=<id>`. Below `lg`, the navigation and its search start in a collapsed Browse disclosure that closes on selection. Every shared component needs an entry or an
allowlist reason in `design-system/coverage.test.ts`; docs render the real
components and follow the Primer-style page anatomy in `docs/DESIGN.md`.
Use its language/theme controls to check both schemes and all three locales.
The shadcn CLI's zinc scaffolding preset in `components.json` does not own the
active edition; preserve the shared token contract when installing primitives.

Icons use Phosphor's native `*Icon` exports. Import individual modules from
`@phosphor-icons/react/dist/csr/<Name>` in client files or `/dist/ssr/<Name>` in
server-compatible files, preserving `size-*` and semantic color utilities.
`Providers` sets client defaults to `regular`, 24 px and `currentColor`; server
icons use the library's regular weight without React context. `components.json`
also selects `phosphor`, so new shadcn primitives follow the same convention.
See the [web icon standard](../../docs/DESIGN.md#web-icon-standard) for details.

## Search

Every web text search uses `normalizeSearchText` from `src/lib/search-text.ts`
on both the query and the text being matched. Server-side substring searches use
parameterized SQL in the form `unaccent(column) ILIKE unaccent($n)` (with
`likeContains` for the bound pattern), so case and accents do not affect results.

## Browser server state

`lib/server-state.ts` is the small shared policy for authenticated read models,
not a second session or reconnect system. `SessionProvider` sets its identity
boundary; each resource key then has one in-flight request and a short-lived
cached response. Callers pass `AbortSignal` through to API reads and invalidate
the exact key after a successful mutation or matching SSE signal. A confirmed
sign-out, like an identity change, drops every old entry and ignores a late
old-cookie profile response; `useLiveQuery` retains its bounded one-trailing-
refetch behavior for SSE bursts. The cache is only a browser deduplication
layer: API reads remain the authoritative Postgres projection.

Browser JSON GETs have a 12-second deadline that covers both response headers
and the body. Coalesced reads share that deadline and a retry starts a fresh
request. The deadline is shorter than the live-query fallback poll so a stuck
initial load can show an error before the next poll.

### Viewed edition

`lib/viewed-edition.ts` holds the edition this tab views (`null` = the current edition), in memory only, so every load and sign-in starts in the latest active edition. `lib/api.ts` sends `X-Edition` on JSON, upload and download requests only for a non-current edition and never shares an in-flight GET across a switch. `setViewedEdition` drops every cached read (`invalidateAllServerState`) and `SessionProvider` refetches `/api/me`, so capabilities and navigation follow the edition. `hooks/use-editions.ts` reads `/api/me/editions`; the account-menu selector and the closed-edition shell notice (`EditionNotice`) build on it. Realtime streams cannot carry the header and stay user-scoped.

### One read pattern (#1003)

Every authenticated read goes through `lib/server-state.ts`: use
`useLiveQuery(fetcher, stream, events, { resourceKey })` when SSE events should
refresh it, or `useServerResource(key, fetcher)` for a plain read (dictionaries,
meal plan). `resourceKey` is required and must contain every parameter the
fetcher uses; entries are scoped to the signed-in identity, dropped on identity
change, shared by concurrent readers and reused for 30 seconds. A caller's own
`refetch()`/`reload()` bypasses the cached value. When a change also
reaches views that are not mounted (a list behind its detail page), call
`expireServerStatePrefix(prefix)`: those entries stay paintable but their next
read goes to the API. One endpoint, one key: the public event, challenge and application feeds
have their keys and fetchers in `lib/public-content.ts`; reading the same URL
under another key (or raw `api.get`) makes a second request on the same page
(#1227, enforced by `public-content.test.tsx`). The member's project list and invitations are one entry
(`MY_PROJECTS_KEY`, read by `fetchMyProjects`), dropped by
`invalidateProjectReads`, which every project mutation already calls. The diary
has two entries, the people list shared with a person's page and the sponsor
collection (`lib/diary.ts`). A local edit writes its response into the relevant
read model. Diary scans invalidate both entries. The collection also refreshes
on sponsor-domain events, including changes to stand availability. Venue-screen
announcements and the public schedule have shared readers in
`lib/public-content.ts`. TV control and its draft preview share reads in
`lib/tv.ts`. A control-page remount reuses fresh data. TV events and Retry
force a read, and control mutations store the response. The embedded `/tv`
mirror is a separate document with its own kiosk reads and invalidation
lifecycle (#1495).

Event settings and the shirt size manager share one settings resource.
Settings forms keep their draft separate from cached server data. Successful
saves update the relevant snapshot, and content events refresh event settings
and notification automation. Device revocation refreshes the session list.
Invitation and membership reads refresh after their mutations and on the
existing identity or sponsor signals. Grant rule changes refresh the edited
role and invalidate the all-roles view. For reads with no matching domain
signal, changes made in another browser are picked up when the cache expires
and the screen is reopened (#1503).

Do not add module-level
caches or `useEffect` + `api.get` reads, and never turn a failed read into an
empty or hard-coded list: expose `error` and render `ContextualError` with a
retry.

`useServerResource` returns `data`, `error`, `loading` and a stable `reload`
callback (plus `mutate` for a mutation response). It only applies a result to
the mounted resource key, so a late response cannot replace a newer parameter's
data or update an unmounted component. `reload()` invalidates the exact key;
when there is no data it returns to the loading state, while an existing result
stays visible during refresh. Use it for one-resource reads with a complete key.
A page that owns its own loader (form state it must not clobber, optimistic
local rows) keeps a `load()` callback and adds `useLiveReload(scope, events,
load)`, which calls it once per debounced burst of events; there is no nonce to
thread through an effect.

The food-intolerance dictionary follows this shared pattern through
`useFoodIntolerances()` for mounted readers and `getFoodIntolerances()` for
one-shot reads. The libraries managers (universities, degrees, intolerances) read through
`useLibraryList`, a `useLiveQuery` over the logistics domain; an edit calls its
`refetch()`, which bypasses the cached value. The schedule editor and event settings subscribe to the content stream
and merge new server values into open forms while keeping fields the user has
changed.

### Cached-first reads (stale-while-revalidate)

A remount must not flash a loading state for data the user already saw.
`peekServerState(key)` returns the last settled value (up to five minutes old,
even past the 30 s reuse window) and never starts a request;
`revalidateServerState(key, fetcher)` always reads the API, joins an in-flight
read and replaces the cache. The previous value stays peekable while the new
read runs and is dropped by `invalidateServerState` or an identity change.
`useServerResource` and `useLiveQuery` paint the peeked value on their first
render (no `loading`) and revalidate in the background; if that revalidation
fails the painted data stays and no error replaces it. Pages that still own a
hand-written loader (challenges, enterprises, applications, schedule)
seed their state from `peekServerState` and load through
`revalidateServerState`. `lib/list-resources.ts` holds
each main list's key and request so the page and the navigation warm-up
(`warmRoute`, called from sidebar links on hover/focus and gated by the viewer's
capabilities) share one cache entry. Tests that mount a cached page must call
`resetServerStateForTests()` in `beforeEach`.

### Background refresh failures

A failed background refetch must not look like a failed first load (event-day
429s would blank the screen). `useLiveQuery` applies this itself: once data is
painted, a failed refetch keeps `data`, flips `stale` on and retries with
exponential backoff (5 s doubling to 60 s) until a read succeeds. Render
`StaleDataNotice` from `stale`, and show `ContextualError` (or "not found") only
when `data` is null or `isNotFoundError(error)` (from `@/lib/api`; a 404 is
definitive even over loaded data). Keep user-local state such as selections and
reconcile it against new rows with the "adjust state while rendering" pattern
(never clear it). No toast per failed refetch.

## Toasts

Use `@/lib/toast` rather than importing Sileo directly. Toasts live in the
top-right and are compact by default; nonessential supplementary `description`
content expands on hover/focus. Action toasts open expanded, with enough time to
discover and use the action on touch and keyboard too. Any title that exceeds
the available header width (measured with the
app font and current viewport) becomes a description beneath a short localized
action/event title defined at the call site. It expands on arrival and stays open
while temporary feedback is visible, with eight seconds to read it. Existing descriptions and actions
are preserved, and explicit duration/autopilot options take precedence. This also
applies to loading, custom-icon, and promise feedback. Descriptions wrap long
words and links so the full explanation stays inside the surface. Their surface
is intentionally inverted (light toast on dark UI, dark toast on light UI), with
state colors tuned for that surface.

Never render `ApiError.message` (English server copy): use
`apiErrorText(err, t, t("couldNotX"))` from `@/lib/api-error-text`, which
resolves the error reason to localized copy first (`pnpm check:api-error-messages`
enforces it). See `docs/api-reference.md` § Errors.

Define a concise localized heading for every toast (usually two or three words).
Errors use `toast.error(message, t("addChallengeLabel"))`, or `{ title: … }`
alongside extra options only for an explanation that needs a separate heading.
The string shorthand defines the compact heading used if the error is long;
brief errors remain a single line. Success/info/warning feedback likewise
uses `{ compactTitle: … }`: short confirmations remain compact, while long text
expands under that contextual heading. `toast.promise` accepts `compactTitle` at
the operation level; failed promises retain the actual server error, expanding
under that heading only when the message is long.
`showErrorToast` accepts the same heading in its options. Avoid generic titles
such as “Action failed” and long titles that combine the action with its reason.

The adapter also exposes Sileo's richer flows:

- `toast.promise(...)` for operations with loading, success and error states.
- `toast.loading(...)` for a long-running operation that must remain visible.
- `toast.action(...)` for an intentional action-state toast.
- `toast.icon(...)` when a contextual custom icon communicates better than a
  status icon.
- `action`, `description`, `icon`, `position`, `duration: null`, and `styles`
  for context-specific feedback.

Routine success/info messages use short defaults (2.4s/2s) so live queue
updates do not pile up; errors, warnings and actions stay visible longer. The
adapter keeps at most three temporary toasts per position, protects persistent
loading work, and coalesces identical plain feedback without restarting its
timeline. A blocking queue-call error opens with its explanation already
visible, while each notification keeps its own Sileo timeline when another
toast arrives.

Use an action only when it has a real consequence (for example, Undo). Keep
critical failures inline with a retry path; a toast should confirm or guide,
not be the only error surface.

Application review's desktop file viewer uses `review-file-docking` and
`review-file-viewer` over the same dnd-kit sensors and shared `DragHandle`,
drop animation and reduced-motion hook used by Statistics. The dragged overlay
preserves the panel's measured dimensions; dock preview moves the adjacent
modal before drop, cancellation restores placement, and keyboard docking keeps
focus within the review. Empty file fields still retain their viewer slots.

## Application review layout (H13/H14)

The modal keeps candidate navigation beside the close button on mobile. At
360 px and below, identity starts underneath those controls. Mobile names stay
on one line with ellipsis; the full title remains accessible. Its
action row measures the available space after application state. It renders
only authorized actions and shows decision, edit/save, copy-link and Export
answers directly when they fit;
More actions contains only the commands that overflow. Resizing or changing
permissions recalculates the row without reducing touch targets. The list's
Export action retains its visible mobile label and existing data/attachment menu.

The scrolling score row shows the average, followed by the Reviewed by you
indicator when present. On mobile, permitted review access aligns to the right.
This row scrolls away with the answers rather than covering them with a
separate sticky band. Answer sections use open spacing and quiet
separators; the mobile review composer follows the same layout. Floating
review/file tools remain available on desktop.

## Application review selection and search (H13/H14)

The Responses search matches applicant names, email addresses and visible review
notes. The API returns only the caller's own review unless they hold
`applications:manage`; managers can search all returned reviewers' notes.
`applications:review` or `applications:decide` alone does not expose other
reviewers' notes. Aggregate scores remain visible to reviewers.

Users with `applications:decide` can select by average score using greater than,
less than or equal to a numeric threshold. This replaces the selection across
all pages of the current workspace and active filters/search. Comparisons use
the full average rather than its rounded display; unscored responses are excluded.
Selection alone does not apply a decision.

## Collaborative judging saves (H36)

The live judging form saves locally edited fields; submission also includes
displayed defaults for unanswered non-text criteria. Untouched notes and
text answers do not require an editing lease or overwrite another judge's
answers. Unsaved text retains its lease on blur; saving refreshes the lease,
then releases fields that are no longer focused after their edits commit.
Edits made during a save remain pending for the next autosave. A failed save
keeps those edits and displays one inline error; Save draft or Submit review
retries it. Autosave resumes after another edit or a successful retry.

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
full setup is documented in [`../../docs/ui-testing.md`](../../docs/ui-testing.md).
Use accessible roles and names in browser tests. When a flow must remain stable
across the web and native clients or across locales, add a shared contract to
`@hackos/shared/ui-test-ids` and wire it to `data-testid`/`testID` at the
interactive control.

Config: copy `.env.example` → `.env.local`. `NEXT_PUBLIC_API_URL` is the local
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

## Directory layout

```
src/
  app/
    (auth)/            unauthenticated flows — centered card shell (H1–H5)
      login, signup, forgot-password, reset-password, verify-email,
      claim-account, applications (public application form)
    (app)/             authenticated shell — sidebar + workspace bar, AuthGuard
      personal area (my-applications, my-project, my-queue, inbox,
      schedule, settings/profile — Home is the event overview and sign-in
      landing destination) · staff workspaces (applications, projects,
      challenges, enterprises, queue, judging, logistics, announcements,
      timetable, tv, users, permissions, audit, settings/event) — one
      directory per module, gated by capability
    (popup)/           standalone windows opened via `window.open`/Document
      Picture-in-Picture out of the app shell (review-popup) — AuthGuard, but
      no sidebar/top bar; the window itself is the whole surface
    layout.tsx         root: fonts + <Providers>
    page.tsx           public landing; signed-in app entry opens /event
  components/
    ui/                shadcn primitives — generated structure + shared tokens
    auth/              AuthCard shell and the shared sign-in/sign-up/claim fields
                       (email, password, name, language, form error) — new
                       unauthenticated forms compose these instead of copying them
    common/            reusable app widgets (the shared library, below)
    layout/            app shell pieces (sidebar, user menu, guards, banners)
    public/            surfaces rendered outside the authed shell (schedule
                       timeline, countdown, PublicScheduleView) — when a page
                       exists in both an authed and a public shell, the module
                       lives here and each route keeps only its shell
    providers.tsx      theme + session + tooltip + toaster
  lib/
    api.ts             fetch wrapper: anonymous public reads + credentialed private calls → ApiError
    auth-client.ts     Better Auth browser client
    session.tsx        SessionProvider + useSessionContext/useMe/useCan
    nav.ts             sidebar model: PERSONAL_NAV + capability-gated
                       WORKSPACES — extend per module (docs/navigation.md)
    i18n.ts            i18next wrapper — copy lives in packages/shared/locales (see Conventions)
    tones.ts           semantic tone → theme-token class mapping
    types.ts           API DTOs (Me, …)
    env.ts, utils.ts   config + cn()
    <domain>.ts        per-domain helpers/models (queue.ts, projects.ts,
                       logistics.ts, judging-workspace.ts, …) with colocated
                       *.test.ts(x) run by `pnpm --filter @hackos/web test`
```

### Route and shared ownership (#1145)

`app/` owns route entrypoints, redirects and feature-specific assembly. Reused
views belong in domain folders under `components/`; reusable hooks belong in
`hooks/`; models, formatting, answer rules and browser storage belong in `lib/`.
Shared components, hooks and models must not import route files, including erased
type imports. Routes consume shared owners directly; do not leave forwarding
modules in the old route directory or import another route's `page.tsx`.

Examples: application models/workflow and form helpers live in `lib/`, while the
project/application question builder lives in `components/forms/`. Profile photo
and public-profile controls live in `components/profile/`; the project draft hook
lives in `hooks/use-project-draft.ts`. Queue route shells render
`components/queue/room-management.tsx`; the legacy judging-window redirect stays
in the `/queue/rooms` route. Event settings own the project-form and judging-window
editors.

Profile settings, onboarding and moderation reuse the visibility/text field groups
in `components/profile/public-profile-form.tsx`, with layout classes supplied by
each surface. Room and schedule text/time cells share `useInlineEditState` for
draft synchronization and focus; validation and save errors stay with each cell.

Move existing tests alongside extracted owners and update every consumer and test
mock. Keep route-local helpers in place when they are only used by that feature.

## The component library — reuse, don't recreate

Three layers, most-specific wins. **Before building UI, check these in order
and reuse what exists.** Add to the shared layers rather than duplicating.

### 1. Primitives — `components/ui/*` (shadcn)

Generated by the shadcn CLI; behavior and structure remain vendored. Add more with:

```sh
pnpm dlx shadcn@latest add <name> -y
```

Layout spacing uses tokens, not scale utilities: `space-y-(--page-section-gap)`
between page sections (`PageLayout` already applies it), `space-y-(--space-within-section)`
inside one, `gap-(--space-related)` between related controls. `pnpm check:patterns`
rejects `space-y-`/`gap-` 5, 6, 8, 10, 12, 1.5, 2.5 and arbitrary values in `app/` and
`components/` (the TV and design-system surfaces and the wordmark are exempt); see
`docs/DESIGN.md` §2.

The maintained exception is the token-backed visual contract: default control
geometry and interaction states in this directory may be aligned with
`globals.css` when a shadcn update would otherwise reintroduce visual drift.
Never add domain behavior here. If a primitive needs a project-specific
composition or behavior variant, wrap it in `components/common/`.

### 2. Shared widgets — `components/common/*`

App-level building blocks used across every screen. Reuse these instead of
re-implementing. Each is a **single canonical component configured by props**
— never fork a second version. Representative primitives and widgets with
variations are previewed at `/design-system` in the running app.

Person, company, activity and project pages are built from `page-section.tsx`
(`PageSection`, `RowList`, `PageRow`, `LimitedSection`): flat sections and
hairline rows, never cards (`docs/DESIGN.md` §12). A record page (T2) wraps
them in `RecordLayout` (`record-layout.tsx`, with `KeyFacts` and the
`UnderlineNav` for its views) beside a `PropertyList` (`property-list.tsx`),
the only place a single field is edited in place. `PageHeader` accepts `titleState` for state beside the heading. Text values edit in their row, with a persistent save icon and Enter to save single-line fields; multiline fields preserve newlines. Inboxes (T3) use
`SplitView` (`split-view.tsx`).

Date and time inputs (`DateTimeInput`) and every formatter in `lib/datetime.ts`
work in the **event's** timezone (`GET /api/me` `eventTimezone`, published by
`SessionProvider` to `lib/event-time.ts`), not the browser's. Convert with
`toDatetimeLocal` / `fromDatetimeLocal` (DST-safe, from
`@hackos/shared/event-time`); never `new Date(localString)` or
`getHours()` on a typed value. When the browser sits in another zone,
`DateTimeInput` and the schedule's time columns add a terse zone name.

Which component a screen uses is fixed by [`docs/ui-standard.md`](../../docs/ui-standard.md)
(the contract; `pnpm check:patterns` enforces its bans). Key components:
`PageHeader`, `ListToolbar`, `PageSection`/`RowList`/`PageRow`, `Surface`
(`components/ui/surface.tsx`), `RowGroup`/`Row` (`form-rows.tsx`), `FormActions`,
`KpiStrip`, `ChartPanel`, `StatusBadge`, `CountChip`,
`EmptyState`, `DataTable`, `UnderlineNav`, `SegmentedControl`, `Modal`, `AlertModal`,
`InlineConfirm` (the confirmation for an action started inside a dialog or
side panel), `Alert` (inline
notice; `destructive`/`warning`/`success` variants share one tint, never
hand-roll tinted boxes), `ContextualError`,
`FullPageError`,
`AccessDenied`, `Spinner`, `SubmitButton`, `PasswordInput`,
`QrCode`, `MultiSelect`, `TemplateFieldControl`, `FileUploadField`, `UserPicker`,
`EntityCombobox`, `ActionGroup`, `IconButton`, `UserAvatar`,
`SponsorSheet` (company planning sheets, `docs/sponsors.md`),
`WritingLanguageMenu`.

Trilingual writing fields use `WritingLanguageMenu` to select one locale at a
time. Filled locales carry a marker, and the active locale carries a check.
Use the shared menu instead of adding a separate expandable translation grid.

The schedule's fixed-layout table sets its minimum width to the sum of its
visible column widths, including selection/actions for editors. Avoid intrinsic
`min-width: max-content` with percentage-width fixed tables: Firefox can inflate
columns and push their content outside the viewport (H59). The browser regression
in `e2e/browser/schedule-layout.spec.ts` covers geometry, resizing and scrolling.

`UserAvatar` renders a person's account photo from the authenticated
`/api/users/:id/photo` route (`Me.image`, `UserListItem.image`). Text-first
surfaces (sidebar account row, user tables) render it only when a photo exists;
`showInitials` is for the photo editor, where the picture is the subject.

`PageLayout` is the authenticated page canvas: `content` (1280 px), `reading`
(896 px) for focused form/text workflows, and `workspace` only for genuinely
wide operational data. Users, application management and user/enterprise detail
use the 1280 px content canvas. Event settings and profile use the 1280 px content canvas; compact Libraries
catalogs use the 896 px reading canvas. The reading canvas starts on the content
canvas's left edge; nothing is centred. A full route does not
imply unlimited width. Mixed record pages keep their table tabs in this canvas;
constrain only their text/form blocks when needed.
Use one `PageHeader` (sibling views as `UnderlineNav` in its `nav`), then
`ListToolbar` and content. `UnderlineNav` is the only view switcher: links for
routes and `?tab=` views, or `value`/`onValueChange` inside a `Tabs` root for
in-page panels.
`PageHeader` takes `primaryAction` (the page's create action, never in the
toolbar) and at most two `secondaryActions`, the rest in a `⋯` menu. A record's
`BackLink` is its `context`; every destination reserves that row, so the `h1`
sits at the same height on every page.
`ListToolbar` provides the Users composition on one row: a 320–400 px `SearchField`,
the labelled `FilterMenu` button with its applied chips, then trailing actions. `SearchField` owns
its label, icon and clear control. Pages keep filtering and query semantics.
Keyboard shortcuts (⌘K quick search, ⌘S save, `/` list search, ⌘B sidebar)
live only in `src/lib/shortcuts.ts` and are handled by `CommandPalette`;
`SearchField` and `FormActions` opt in automatically. Show a shortcut with
`ShortcutTooltip` (label + chip on hover/focus, sets `aria-keyshortcuts`) or
`ShortcutKbd` (the chip alone) from `components/common/shortcut-hint.tsx`,
never a hand-written string. Rules: `docs/DESIGN.md` §9.
`PageToolbar` is a labeled region for specialized search/filter/view controls.
`RadioGroup`/`RadioOption` (ui/radio-group) is the single-answer choice: plain, inline or card options; no raw radios.

`SegmentedControl` switches the representation of the same data (2–4 options,
never navigation): `width="full"` stretches it and `width="content"` fits it
beside other controls. Preserve the specialized fixed judging
workspace and
role tree/editor layout.

Tabs that select client-rendered panels on the same route use `useUrlTab`.
It updates `?tab=` through the browser History API, which Next synchronizes
with `useSearchParams` without fetching a new server component payload.
`UnderlineNav` links to a view of the same route (`hrefFor` from `useUrlTab`,
an object's `?view=`) switch the same way, with `replace`: the title, the view
row and the record stay mounted instead of falling back to the route's loading
state. Links to another route navigate normally; modified clicks open a tab.

Settings pages use `SettingsLayout` (section nav + one section) with
`AnnotatedSection`s of `RowGroup` rows; a form saves through
`ContextualSaveBar`, shown only while dirty. Other forms keep `FormActions`
per save scope (`.form-action-footer` for a long one) and `SaveStatus`. Panel footers
are fixed outside their scroll body; short forms remain in normal flow.
Shared geometry is in `styles/surfaces.css`; the full decisions and exceptions
are in `docs/DESIGN.md` §4b, with interactive examples in `/design-system`.

Shared page, section, modal and panel headers use `heading-row` to align
visible title capitals with icons and `type-meta` counters. Useful section icons stay in the title row, independently of descriptions;
icons that merely decorate or repeat a heading are omitted.

`StatusBadge` uses the shared `StatusDot` presentation: a quiet label with a
semantic marker (the tone dot, or an `icon` in its place), without pill borders
or tinted backgrounds. A state always keeps its marker. Static roles,
identifiers and other metadata remain ordinary text. A count beside a label
(nav item, tab) is a `CountChip`.

`PageSection` is the only titled section (open heading, hairline rows);
`Surface` is the only bordered box, for an independent object (a stat panel, a
judging pane, a ticket). Prefer not to nest a box in a box (advice, not a hard
rule; sometimes it helps). Wallet separates Fields,
Appearance, Images and Delivery by their distinct save/action owners. Forms put
save status at the leading edge and secondary actions then Save at the trailing
edge of the owning footer, and use the shared Sileo toast after saving. Inbox preferences
use category rows with channel menus; mandatory queue delivery stays read-only, with a lock in the menu-caret gutter.
Password changes open a focused modal from the profile section. Static metadata is
text, not a badge.

Settings → Libraries shares `LibraryTable` and `LibraryToolbar` (search and add in one
row) across its catalogs. A name is renamed in place (`libraryNameColumn`); merge and
delete are in the row menu; only dietary restrictions, with three languages, open an editor. `LibraryAddButton` adapts its label to container width (full label,
short add label, then icon only) without forcing a second row. Keep filtering
with the owning manager: universities/degrees query the API, dietary restrictions
filter the loaded trilingual catalog.

The Users roster groups export, invitations and review accounts in an outlined
actions menu at the far right of its header. Search, filters and visible fields
share a separate toolbar. Filters allow multiple selections and match any selected
criterion; removable chips scroll horizontally below search. The counter totals
selected criteria, not categories. Its visible-field picker is called Columns on
desktop and Tags on mobile. Mobile entries keep the name as their drill-down
title and render each selected remaining field as a labeled tag, using the same
column selection as the table (including presence when authorized).

`MarkdownField` is the editor for authored descriptions: a minimal format bar,
a Write/Preview toggle rendering through `Markdown`, and the editing rules the
mobile app uses (`@hackos/shared/markdown-edit`). One-line summaries of such text
use `plainPreview` from the same module, never the raw Markdown.

`SidePanelEditor` is the focused-record counterpart to `Modal`: it opens a
right-side editor over the current workspace, with a fixed title/actions area
and independently scrollable form body. Use it for a single record's details;
keep blocking confirmations in `Modal` and deep, bookmarkable workflows on a route.

### Button states

All six `Button` variants (`default`, `secondary`, `outline`, `ghost`,
`destructive`, `link`) consume the interaction tokens in `styles/theme.css`
through `styles/buttons.css`. The same styles cover `IconButton`,
`SubmitButton`, and dialog header actions. The `/design-system` Button page
includes the six states for each variant and icon-only actions, all sizes and
live loading demos.

Use `loading={pending}` for requests: the primitive keeps the action label,
shows a Phosphor spinner, exposes `aria-busy`, and blocks repeated activation.
`SubmitButton pending={pending}` delegates to it. Keep sibling controls disabled
without a loading indicator. `asChild` retains navigation semantics while
blocking disabled links. Hover requires a fine cursor; focus uses a solid,
offset `--ring` outline; press adds a distinct color and restrained scale.
Reduced motion and forced colors have explicit treatments.
Native row/cell controls use `button-interaction` to keep their specialized
geometry. Wallet controls retain the official artwork and their separate badge
sizes. Full rules and brand adaptations: [`docs/DESIGN.md`](../../docs/DESIGN.md#web-button-standard).

### Control sizing — one geometry contract

Buttons, inputs, selects, command inputs, and tabs use the same token-backed
scale: inline controls use 28 px, the default is 36 px, and `lg` is prominent
(40 px) for auth and public pages. Icon buttons use `icon-xs` inside rows and
chips and the default size elsewhere. Use the component's `size` prop; do not add `h-*`,
`min-h-*`, `size-*`, or vertical padding to override a control's geometry.
`Textarea` keeps its multiline minimum in the shared textarea token rather than
using a control-height override.
`SelectTrigger size="content"` is the explicit exception for values that must
wrap. `ActionGroup` owns wrapping and the 8 px gap for adjacent actions, while
`IconButton` requires a localized accessible name and keeps icon-only hit areas
consistent.

Popovers (`MultiSelect`, `UniversityPicker`, `TimezonePicker`, `UserPicker`,
`EntityCombobox`, `CityPicker`) find the overlay they live in by themselves
(`useDialogPortal`): call sites pass nothing. Sizing rules are in
[`docs/DESIGN.md` § Lists that open](../../docs/DESIGN.md#lists-that-open-select-menu-combobox).

Searchable pickers expose their real dialog popup through `aria-controls` and
`aria-haspopup="dialog"`; ArrowUp/ArrowDown opens it, then cmdk owns search and
option navigation. `Command` supplies a localized search name by default; pass
`label` for a more specific purpose. Controlled dialogs, confirmation dialogs
and side panels restore their external opener even without a Radix Trigger;
an explicit `onCloseAutoFocus` that prevents default retains ownership of focus.
Question controls associate their group, description and editing status with
unique labels; score buttons retain their native button/pressed semantics.

`DropdownMenu`, `Select`, and `Popover` detect when their trigger lives inside a
`Modal`, `SidePanelEditor`, `AlertModal`, or another overlay and keep their
content in that surface's dismissable layer. Call sites do not need a second
portal or a manual `modal={false}` override for nested menus; the trigger stays
operable while the child is open.

**Picking a user or an entity from a list — don't hand-roll a `<Select>`.**
`UserPicker` is a type-ahead combobox over a server-searched user endpoint
(`/api/users`, `/api/projects/member-candidates`, …) — pass it a `search`
function, it debounces and renders results in a `Command` popover.
`EntityCombobox` is the client-side-filtered counterpart for a list you've
already fetched in full (enterprises, activities): pass `options`, `getId`,
`getLabel`. Reach for a plain `Select` only for small, fixed, non-growing
option sets in forms (enums, statuses); anything backed by a table that a staff
member could plausibly type into a search box should use one of these two
instead — a flat `<Select>` over dozens/hundreds of rows is unusable.

Management toolbars with several categorical filters use `FilterMenu` from
`components/common/filter-menu.tsx`: one category menu, desktop submenus,
mobile back navigation, and removable chips for active values. Values and
filtering remain controlled by the page. See the
[list filter standard](../../docs/DESIGN.md#list-filter-standard).

A capability-denied page is `<AccessDenied ask={t("…")} />` and nothing else —
one heading for every page, one per-page ask naming the access to request. It
renders; it does not gate. The page keeps its own capability check.

**TV surfaces** (`app/(public)/tv/*`) are their own layer with their own rules —
one screenful, `em` sizing off a measured scale, nothing that needs hover or
scroll. See [`docs/tv-screens.md`](../../docs/tv-screens.md) and §11b of
[`docs/DESIGN.md`](../../docs/DESIGN.md) before touching them.

**Tones & colors.** `lib/tones.ts` maps semantic tones
(`success`/`warning`/`danger`/`info`/`brand`/`neutral`) to theme-token classes.
Badges, meters and charts all take a `tone`. Never hardcode a hex.

### 3. Layout — `components/layout/*`

`RouteFocus` manages focus after pathname changes and preserves native history
scroll restoration; query-only changes do not steal focus. `SkipLink` is
shared by public and app chrome, targeting the sole `main#main-content`
(`MAIN_CONTENT_ID`). Embedded public content uses a div. Landing section
anchors focus their headings below the sticky top bar.

`AppSidebar`, `NotificationSidebarTrigger`, `UserMenu`, `AuthGuard` and
`VerificationBanner` make up the authed shell. The desktop sidebar header owns
the collapse control. The clickable desktop edge highlights a 2 px line on hover
and press. Narrow screens expose the header control in a fixed leading corner.
There is no global workspace bar: each page renders its own name in
`PageHeader` `h1`, whose title block reserves that leading space on narrow
screens and starts in the same 12px top band as the fixed control.

## Page structure — when a page becomes a directory

Most routes are a single `page.tsx`. Some grow into a directory of colocated
files. The rule below exists so that when that happens, every page grows the
*same* shape — three differently-organized directories are worse than three
large files.

### When to split

**The trigger is meaning, not length.** Split when the page contains parts that
are independently meaningful — a tab with its own state and save cycle, a modal
with its own form, a decision rule you'd want to test without rendering
anything. A route whose sections only make sense together stays in one file
however long it is.

Line count is a **prompt to look, not a mandate to act**. Past roughly 600
lines, open the file and ask whether the meaning test above is met; if it
isn't, leave it alone. Mechanically shredding a cohesive 700-line page into
eight files that each need six props threaded in makes it harder to read, not
easier. `settings/event/` (10 files) is split because each tab is a real,
separable unit — not because it crossed a number.

### What goes where

```
app/(app)/<route>/
  page.tsx            the route itself: data loading, top-level state,
                      capability gates, composition. Nothing else.
  <thing>-tab.tsx     colocated presentational pieces — kebab-case, one
  <thing>-card.tsx    component per file above ~150 lines. Private to the
  <thing>-modal.tsx   directory: not re-exported, not imported from another
                      workspace.
  <domain>.ts         pure decision logic + colocated <domain>.test.ts.
  <domain>.test.ts    No JSX, no fetching — input → decision.
```

- **`page.tsx` stays the route.** If something in it isn't loading data,
  holding top-level state, gating on a capability, or composing children, it's
  a candidate to move out.
- **Logic modules are the part that pays.** `judging-workspace.ts`
  (`workspaceAccess`, `collaborationState`, `hasWaitedTooLong`),
  `applications/workflow.ts`, `logistics/stats/model.ts`,
  `challenges/[id]/version-history.ts` — each is a sibling module with a real
  test, extracted because the rule was worth asserting, not because the file
  was long. Do this one first; it's the only part of a split that adds
  coverage.
- **Where the logic module lives.** Next to the route it serves
  (`applications/workflow.ts`). A sibling route may import it by relative path.
  Promote to `src/lib/` only once it's genuinely cross-workspace
  (`lib/judging-workspace.ts`, `lib/queue.ts`).
- **Plain file names, no `_` prefix.** Next.js treats both as non-routes inside
  `(app)`; the codebase has zero underscore-prefixed files and that's the
  choice. Only `page.tsx`, `layout.tsx` and `[param]/` directories carry
  routing meaning.
- **`components/common/*` requires a second consumer that exists today.**
  Reuse is demonstrated, not anticipated. One-surface components stay in the
  route directory.

### What must not be extracted

Two smells, both of which make the codebase worse while looking like progress:

1. **The single-use 20-line helper.** A small presentational fragment used once
   in the same file is not a component — moving it just adds an import and a
   file to open. Inline it.
2. **Prop-drilling to survive the move.** If pulling a piece out means
   threading six props (or lifting local state up so it can be passed back
   down), the piece isn't separable — its state and its markup belong together.
   Leave it.

### Splitting an existing page

Splits are **behavior-neutral moves**: no prop-shape changes, no logic edits,
no styling tweaks in the same commit. If you find a bug mid-move, file it and
fix it separately. Keep hunks contiguous so `git diff -M/-C` reads them as
relocations, and do one page per PR.

### The size guard

`pnpm check:pages` (in `pnpm lint`) measures every `page.tsx` and reports two
tiers:

- **Past 600 lines** — listed, does not fail. This is the "open it and apply
  the meaning test above" prompt, not a verdict. Plenty of pages live here
  legitimately.
- **Past 950 lines** — fails. A **ratchet**, not a target: it sits just above
  the largest page that existed when the guard landed, so nothing can get
  worse than the worst thing already in the tree. Lower the number as pages
  shrink.

There is deliberately **no allowlist**. A file that "needs" an exemption means
the limit is wrong — change the number, don't special-case the file, or the
list turns into a dumping ground and the guard stops meaning anything.

## Conventions (match the backend's discipline)

- **Trace stories.** Reference the story id (`H7`) in commit messages and
  non-obvious comments, exactly like the API.
- **Gate by capability, never role (H8/H55).** Use `useCan(cap)` /
  `nav.ts` entries. `me.role` is illustrative display
  only. The API still enforces every route — UI gating just hides what a user
  can't use.
- **Capabilities & events live in `@hackos/shared`.** Never inline capability
  or event string literals.
- **One API entry point.** Call the backend through `lib/api.ts` (`api.get/…`);
  it's always credentialed and surfaces the API's `{ error: { code, message }}`
  envelope as `ApiError`. Show `ApiError.message` verbatim.
- **Auth through the Better Auth client.** All sign-up/in/out, verification and
  password reset go through `lib/auth-client.ts`, then `refresh()` the session.
- **Theme tokens only.** Style with semantic tokens (`bg-background`,
  `text-muted-foreground`, `border`, `text-destructive`, …) defined in
  `styles/theme.css` and mapped to Tailwind in `app/globals.css`. Never hardcode
  hex/oklch in a component. Spacing, type scale and tokens are specified in
  [`docs/DESIGN.md`](../../docs/DESIGN.md); components, sizes and motion in
  [`docs/ui-standard.md`](../../docs/ui-standard.md) (the contract). Read both
  before building screens.
- **All copy through `lib/i18n.ts`'s `t()` (i18next), in all three locales.**
  Every user-facing string is a resource entry in
  `packages/shared/locales/{en,es,gl}/{common,web}.json` with `es`, `gl`, and
  `en` — no hardcoded literals in components, no partial entries. Copy must
  never leak story IDs (`H29`) or capability keys (`queue:admin`); `pnpm
  check:copy` (part of `pnpm lint`) enforces both rules.

## Adding a new story module (the pattern)

1. Add the route group/page under `src/app/(app)/<module>/`.
2. Add its nav entry (with the guarding capability) to `lib/nav.ts` and drop
   the `soon` flag.
3. Add DTO types to `lib/types.ts`; call the API via `lib/api.ts`.
4. Compose from `components/ui` + `components/common`; extract anything reused
   twice into `components/common`.
5. Gate controls with `useCan(cap)`.

## Sortable builders

Form and judging builders share `SortableItem` and `DragHandle`. When using a
`DragOverlay`, keep `hideWhileDragging` enabled: it hides the active content
while retaining a dashed destination outline and the item's dimensions as
siblings shift (issue #849). Use `useReducedDragMotion` to disable overlay drop
animations, and `motion-reduce:transition-none!` on sortable wrappers. Keyboard
sensors retain pickup, arrow movement, drop, and Escape cancellation.

## Native projects (H16–H21, H60)

Projects have one draft-to-submitted lifecycle and one team roster. Participant
routes are `/my-project` and `/my-project/:id`; the common single-project case
opens its editor directly, with the list available through the back link.
Draft responses autosave with optimistic server revisions. In-flight responses
never overwrite newer edits; conflicts retain local answers and stop autosave.
Required fields block submission, not draft persistence. Submitted projects
remain editable until the server closes editing; resubmission snapshots answers.

The project form editor (`/projects/settings?tab=form`, behind the Projects gear; `/projects/form` redirects there) reuses the applications `QuestionsCard`, `TemplateField` and
section model. `saveDefinition` supplies the project persistence endpoint and
skips application-specific reserved-key nudges. `TemplateFieldControl` and
`FileUploadField` accept the project-scoped upload path. Staff and participants
share `ProjectEditor`, with server authorization retained for every mutation.

Project phase controls belong to the Event category's common form, save footer
and dirty guard. Dates use the event time zone. Gallery routes `/gallery` and
`/gallery/:id` render on the server with metadata, forward the audience session
and use no-store reads; authenticated content and unrevealed results must never
enter a shared rendering cache. Published winners are read independently of the
private challenge editor: the gallery, public challenge details and the live TV
mode consume the published projection only. Live TV switches to a paged winner
wall once results are visible, retaining fullscreen announcement priority. Member photos use separate public-gallery
consent, independent of scan-profile sharing. Only API-authorized image URLs
reach gallery content or social metadata.

## Invitation onboarding (H7/H9/H10)

The claim-account form follows the active web language, including dietary
restriction options and selected labels. The form's language selector and the
top-bar switcher are one setting, saved as the new account preference. Dietary
restrictions are submitted as dictionary IDs, so changing language preserves the
selection and other entered data.

The account fields (shared with sign-up) ask for the password twice. An
email-bound invite shows its address read-only. The claim asks one
subject per step, with a progress bar: name and language, then email and password, then shirt size and dietary
answers when the invite wants them. The account is created at the end. Dietary details open only after ticking "I have restrictions";
unticked means none (#933). Signing in from a claim keeps it: the login names the
company, and "Create an account" returns to that claim instead of the public sign-up.

The next step after an invited account is created (automatic sign-in), or a spot
is confirmed (H15), is the onboarding journey below.

## Onboarding journey

`/onboarding` is the resumable, never-blocking onboarding flow; see
[`docs/onboarding-web.md`](../../docs/onboarding-web.md). The server resolves
steps and allowed decisions; web components receive `StepProps` and persist
answers through `lib/onboarding.ts`. Reusable pieces that moved out of routes:
`components/profile/personal-details.tsx` (`part` and `onSaved`),
`components/profile/wallet-section.tsx`, `components/onboarding/notification-choices.tsx`.
Every step renders inside `JourneyStage` and puts its actions in `JourneyDock`
(`components/onboarding/journey/`), which takes the step's own buttons only: Back and
"Remind me later" belong to the stage. A route that needs the whole window wraps its
content in an element with `data-immersive-page`.
Questions whose options need a consequence spelled out use
`components/common/choice-card.tsx` (`ChoiceCard`).

Acceptance and verification email links keep bearer tokens in URL fragments.
Their landing pages clear the fragment and require a deliberate action before
submitting a token in a request body. Confirmation and decline pages send no
referrer; email verification sends only the web origin so the browser's native
POST passes the API's Origin check. None are cached. A scanner's GET therefore
cannot confirm, decline or verify an account. Confirmation also requires the
applicant's session. Signed-out visitors are sent to My applications after
sign-in, with no email token in the return URL.

## Personal profile layout (H6/H7/H8)

Static image imports load Next's official declarations through the tracked
`src/types/static-images.d.ts`, so typechecking a clean checkout does not depend
on the ignored `next-env.d.ts` generated by a development server.

Person avatars use `UserAvatar` with the stable user id. Without a loaded photo,
it renders the shared transparent HackUDC mascot and its deterministic background;
the social-sharing canvas uses the same choice. See [default avatars](../../docs/directory.md#default-avatars-934-h55).

The Account and Wallet sections use the workspace canvas; their supporting sections share two columns when space permits. The profile uses two equal columns from the `xl`
breakpoint: personal details and their save footer beside email and password
settings. Narrower viewports stack these sections. Assigned roles occupy a
separate full-width section below the editable settings, so their count cannot
change the account column's height. A full-width role card starts collapsed
and shows the visible role. It reveals all assigned role names, marking the
visible role with a quiet text label. Effective capabilities are grouped by area; each
group opens on demand and shows capability names without descriptions.

Pure schedule/announcement form models, localized content resolution, presence
math, role/category labels, timezone-store behavior and account-removal progress
parsing live in `packages/shared` (#1001). Keep web rendering, storage and
`datetime-local` conversion here. See [shared client models](../../docs/notifications.md#shared-client-models-1001)
for drift decisions and fallback orders.

Home opens `/event`, leading with the active hacking/judging countdown, and
groups the schedule and inbox; Projects groups `/my-project`
and `/gallery`. These retain their stable URLs with shared internal navigation.
The `/event` page reuses the public landing content inside the shared
application shell, limited to event information, announcements, challenges and
sponsors; schedule, applications and gallery remain in their own destinations.
Challenge records also retain the authenticated Home shell and navigation. `/gallery` and its records choose the same shell for signed-in viewers
and public chrome for anonymous visitors.

Home and landing sponsors use the shared `SponsorGrid`: ascending enterprise priority,
theme-aware logos; a logo opens the company page (`/companies/:id`) for signed-in
viewers and the external website in a new tab for anonymous visitors. The public sponsor grid gives every mark padding regardless of the file’s built-in whitespace. `SponsorLogo`
draws artwork that runs into its own edges (no built-in margin, `useLogoBleed`) at
82% so it never touches its tile; text-sized inline marks pass `inset={false}`. The calendar toolbar combines search,
categorical FilterMenu, previous/next date arrows and day/week controls in one desktop
row. Its internal viewport fills the remaining window height; all timed activities
(including long sessions) retain their real duration and category metadata.

At narrow widths the Day view presents a chronological agenda with readable event
metadata; desktop Day and Week keep the hour grid. Overlapping grid events expand
into available lanes. Audience filtering offers "Everyone" (items without audience) and the named roles the viewer can see, once there are at least two.

Loading placeholders are the `Skeleton*` primitives in `components/common/skeletons.tsx`
(docs/DESIGN.md §4b): wrap them in one `SkeletonRegion`, take geometry from the real
component's exported constants, and never put a bare `Spinner` where a page, tab or list
will appear. `check:patterns` rejects raw `<Skeleton className="h-<n>">` elsewhere; the
design-system Skeleton page renders every primitive.

Gallery has a route-level loading boundary (`SkeletonCardGrid` in the catalogue's `GALLERY_GRID`). Gallery/challenge
URLs live in the same app route group as My projects; the shared shell persists across
sibling navigation while still exposing anonymous record views. My projects loads
initial records on the server and keeps client reads for invitation mutation refreshes.
An item's audience is a set of publicly visible roles; empty means everyone. The Manage
Schedule creator (side panel) leads with title, dates, type, location and description, then
audience (role picker), publication, scanner and Live Activity switches; speakers, RSVP,
translations and staff notes sit under More options.

Schedule filters retain the unfiltered day/hour grid and only remove event blocks.

### Speakers and companies on activities (H44, H48)

`components/public/schedule-links.tsx` is the one renderer: `SpeakerStack`
(overlapping avatars, `+N` overflow, so 1, 3 or ~15 speakers take one line),
`CompanyMarks` (small logos), `ScheduleLinks` (compact, for rows and blocks)
and `ScheduleLinksDetail` (full lists; rows link to `/people/:id` and
`/companies/:id` only for signed-in viewers, both reads need a session). The
staff editor (`schedule-links-fields.tsx`) keeps speakers as an ordered,
height-bounded list with drag handle, move up/down and remove. The timetable
marks the live activity (red "Now") and the next one, offers a day strip, a
company filter, search over speaker and company names, and opens
`/timetable?activity=ID` (read once on mount, never written back). The company
page (`/companies/:id`, `components/sponsors/company-profile.tsx`) reads
`GET /api/enterprises/:id/profile` and renders the T2 record
(`CompanyRecordHeader`, H44); `useLogoBleed` in `lib/company.ts` tells whether a
logo runs into its edges, so its tile adds a margin (cached per URL, no bleed
when the canvas is tainted). The description is the
viewer's language from `descriptionTranslations`, else `description`
(`companyDescription`); the enterprise editor edits it with `MultilingualInput`. `/people/:userId` lists the person's companies and talks;
the CV stays scan-only. Tolerates both the legacy single-company and the
`enterprises[]` API shapes (`speakerCompanies`, `personCompanies`).
Short blocks use compact padding and line heights so title, category and time fit
inside their actual duration; filtering does not collapse the calendar to a single hour.

The calendar retains a full 00:00–24:00 axis. The current event-local time appears
as a red time label in the gutter, a dot and line across today, and a quiet guide
across other visible dates. It updates every 30 seconds; Today scrolls to it.

Calendar Day/Week reuses the content-width `SegmentedControl`; Today is a secondary
outlined action beside date navigation, rather than a third view toggle.

Day navigation arrows sit at the left/right ends of the calendar day header, including
the narrow agenda; its full date is centered. The top toolbar keeps search, filters,
Today and the Day/Week view selector without repeating that date.

Gallery records give the project name page-title emphasis with a contextual back-to-
gallery action. The sidebar leads with team avatars, then challenge links as aligned
rows; external project fields use their human label rather than a raw URL as the CTA.

Challenge records put the challenge title and sponsor identity before all content,
with a header back action. Description/criteria occupy the main column; published
winners and prizes occupy the supporting column. Winners use ranked status and the
shared project action, never a raw list above the challenge identity.

Question-owned catalog controls (`LibraryPicker` and `LibraryManager`) reuse the
shared MultiSelect and destructive AlertModal. Catalog management is embedded in
the question editor, never the general Libraries settings. See
[question-owned libraries](../../docs/form-libraries.md). Project reading,
reading routes reuse `ProjectOverview` (answers, team, challenges and queue state);
judging embeds its `ProjectAnswers` content. Staff inspection opens in reading
mode; new empty participant drafts begin editing. `CreateProjectPanel` collects
a team and dynamic answers for administrative creation, independently of personal
project creation. See [project access and lifecycle](../../docs/projects.md#unified-inspection-and-administration-h18h21).

Picker searches ignore case and diacritics (`ingenieria` matches `Ingeniería`),
without changing labels or stored selections. Shared Command filtering keeps its
fuzzy ranking and keywords after normalization; explicit custom filters still win.
Directory and account autocomplete endpoints perform the same comparison server-side.
Catalog creation suggestions do not offer accent-only variants of current results.

Select menus in dialogs, confirmations and side panels use item alignment, as on
pages, so a long list may cover its trigger to fit the window. Those panels are
centered or docked with insets, never a resting `transform`, because item
alignment positions in window coordinates. Inside a popover or menu, whose
content is translated, a Select stays trigger-anchored (popper). Explicit
positioning choices remain supported.

Directory pickers for degrees and universities keep long selected names within the
field width; option names wrap inside a scrollable list. Confirmation dialogs,
like editors, provide a dedicated child portal layer outside their scrolling body
so nested pickers remain above actions and inside the modal focus scope. Directory
lists use the viewport as their collision boundary.

Form validation runs on blur: React Hook Form uses `mode: "onBlur"` and
`reValidateMode: "onBlur"`; `FormControl` also validates custom controls when
focus leaves their boundary. Compound controls may report completion with an
eventless blur callback; the shared control handles both that callback and DOM
focus events. Dynamic application/project fields use
`validateFieldOnBlur`, including phones, required consent, choices and configured
rules. Compound pickers validate on close or departure, using the latest changed
value. Submit retains full validation and first-error focus as a safeguard.

## Joint event and platform legal documents

The public `/terms` and `/privacy` documents in `src/components/legal/` cover
HackUDC participation and the hackOS instance operated by GPUL as one service.
They mirror the Spanish, Galician and English documents in the HackUDC website
repository (`src/pages/{terms,privacy}.md` and their locale variants). Update both
sets together when the joint policy changes, including the revision date. These
terms do not govern hackOS instances operated by third parties.

The signup notice accepts the joint terms and acknowledges reading the privacy
policy. It does not request blanket consent for data processing. Optional
permissions, including CV sharing and marketing, remain separate from that
notice and must not be inferred from account creation.

The event image clause mirrors the HackUDC website: it states that physical
attendance signifies consent to capture and use images by organizers, sponsor
representatives, other participants and participating entities for promotional,
social-media, commercial or other purposes. Keep this wording consistent in the
terms and privacy policy in all three languages.

## Unit test environments

`pnpm --filter @hackos/web test` runs pure `.test.ts` suites in Node and
component `.test.tsx` suites in jsdom. Browser-state suites written as `.test.ts`
(nav, privacy removal, URL tabs and the offline queue) are listed explicitly in
`vitest.config.ts` so they retain their browser environment. Keep browser-only
coverage in that project when adding suites that use DOM or storage APIs.

Unsaved-change guards (#1180) use the shared `UnsavedChangesProvider` and
`AlertModal` for links, router push/replace to another route and opted-in browser Back
(query-only changes on the same route, such as tab sync, pass through). Keep editing
receives initial focus. Tab close/reload retains native `beforeunload`; in-page
category switches await `confirmDiscardUnsavedChanges` before changing state.

## Application review links and answer filters (H13/H14)

Review answers show field labels and values without applicant helper descriptions,
including during staff corrections. Degree names resolve by the current answer ID;
navigating between responses never retains another applicant’s degree label.

Opening a response in an application updates `?response=<numeric ID>`; closing
it removes that parameter. Reloads and external URL changes restore the selected
response independently of the local table filters. A response link without a tab
opens Review for reviewers. The modal's Copy response link action produces
`/applications/:id?tab=review|waitlist|outbox|sent&response=:responseId` based on the current
status, including when opened from a user profile. Links grant no access: existing
session and capability checks still apply, and a missing response shows an
unavailable state. Neither answer values nor personal information enter these URLs.

The existing Filters menu offers each configured non-upload question's observed
values, with translated option labels and resolved university/degree names.
Multiple choices within a question use OR; separate questions, status and name/email
search combine with AND. Multiselect/library answers match individual selections,
checkboxes retain false, and numeric answers retain zero. Shirt size and individual
dietary restrictions use current user logistics data; the general With dietary
restrictions filter includes either selected restrictions or nonblank dietary notes.
Filter values stay local and clear through the standard chips/reset action.

Review synchronization broadcasts only drafts seeded for the active response. Applying
a remote draft does not echo it back to other tabs or companion windows, and an
identical remote snapshot does not reload the response list. Arrow navigation
therefore retains each applicant’s score and notes without a request loop (H13).

Tables that show one server page pass `sort`/`onSortChange` to DataTable so header clicks
report the next sort to the caller instead of reordering the loaded rows, and pair it
with `ListToolbar`, `usePagedResource` and `RangePager` (see the certificate lists).

### Management table (`DataTable`)

Every management list is the one shared `DataTable` (`components/common/data-table.tsx`):
frameless, 40 px header, rows of 40 px (one line) or 56 px (name over a `ROW_META`
line). Rows only read (docs/ui-standard.md §3); a field changes in the record or a
`SidePanelEditor`. `pnpm check:patterns` rejects chevrons, form controls and
`editable: true` in `cell` outside the schedule, RSVP matrix and libraries grids. Do
not build a per-screen table or row layout.

| Need | API |
| --- | --- |
| Columns | `columns: Column<T>[]`: `id`, `header`, `cell`, `sortValue`/`sortable`, `align`, `width`, `attribute` |
| Hide what every row shares | `hideConstantColumns`; only `attribute` columns (type, group, location) hide, never a status or a live figure |
| Totals row | `footer` on the columns; totals cover all of `data`, not the page. Not shown by `renderMobileRow` |
| Rows | `data`, `getRowId`, `loading` (8 skeleton rows), `error`, `empty`, `filteredEmpty` |
| Open a record | `getRowHref` (the first cell becomes a link) and/or `onRowClick` (a button) for rows without a page |
| Row actions | `rowActions`: one `inline` or `showLabel` main task, the rest in a `⋯` shown on row hover or focus |
| Bulk selection | `selectable`, with `ListToolbar` `selection` replacing the toolbar |
| Narrow screens | `renderMobileRow` returning `MobileRow` (`leading`, `title`, `name`, `control`, `actions`, `trailing`, facts as children) or `MobileLinkRow` (`title`, `href`/`onOpen`, `control`) from `mobile-row` |

Change the look in those shared files, not in screens; spacing after a right-aligned
column belongs to `DataTable`. A table with `renderRow` (sortable rows) mounts one
layout at a time, because sortable rows register their id on mount. Manage schedule and
settings libraries are grids edited in place (`grid`, `editable`, `editable-cells`).

DataTable reports `onVisibleRowsChange` only when the row objects or their order
change. Parent components may store that sequence and recreate column definitions
without causing a sorted-table render loop that starves route transitions (H13).

### Staff user directory (H8/H10)

Users and permission-role membership resolve the full active user directory through
`lib/user-directory.ts`, following `/api/users` offsets in batches of 200.
The Users table paginates the complete filtered/sorted result with a persisted
page-size selector (25, 50, 100 or 200 rows; default 50). Changing size returns
to the first page;
200 is the API batch size, not a roster limit. Joined displays date and time
in the event zone and sorts by the full creation instant. Directory failures remain
visible and retryable rather than silently leaving role members unresolved.

## Help desk (H61–H67)

`/help-desk` shows one capability- and eligibility-based selector for My requests, Open and My assignments, matching mobile; the published requests/inbox URLs render the same workflow and retain `?tab=` deep links; the
support directory lives at `/help-desk/helpers`. The section provides helper browsing,
individual/team requests and coverage. Lists use `ListToolbar`/`FilterMenu`/`DataTable`, like Users. The
page header and sibling navigation come from `HelpDeskSectionHeader`
(`components/common/section-navigation.tsx`), rendered by each page, not by a
layout. A helper record renders the same `PersonProfile` as the people reader,
fed by the API's `profile`. Helpers edit it in My profile → Help desk
(`settings/profile/helper-section.tsx`: Available to mentor, then the Mentor
profile: sponsor challenge limit, categories, day-by-day availability); Request help is the header action of every help desk
page (`RequestHelpAction`); the
old `/help-desk/profile` route redirects there and stays reachable for accepted
mentors before confirmation. See [web help desk](../../docs/help-desk-web.md)
for routes, authorization, save ownership and validation.

## Browser tab titles

`PageHeader` sets the browser title to its localized heading followed by
` | hackOS`; loaded record names and language changes update it automatically.
Use `tabTitle` when sibling destinations share a visible heading (Home uses
Event, Schedule or Inbox). Embedded specimens (`headingLevel={2}`) do not set
a title. `PageTitle` retains ownership while mounted if Next.js streams route
metadata after hydration, and releases that ownership on unmount. When a record
header mounts alongside a section header, the last mounted title owns the tab
until it unmounts; other mounted titles do not compete with it. Screens
without `PageHeader`, such as authentication, use `PageTitle`
with their localized screen or status heading. Avoid imperative `document.title`
writes in embedded content: the containing screen owns its title.
