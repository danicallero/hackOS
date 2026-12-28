# Page structure and code ownership

Part of the [web conventions](../../apps/web/README.md).

## Directory layout

```
src/
  app/
    (auth)/     unauthenticated flows in a centered card: login, signup, password
                reset, email verification, claim and delete account, application
                email-link landings (H1-H5)
    (app)/      authenticated shell (sidebar, AuthGuard), one directory per
                module, gated by capability; (home)/ holds event, inbox,
                timetable and challenge
    (popup)/    standalone windows (review and judging popups): AuthGuard, no
                sidebar
    (public)/   privacy, terms, tv, certificate verify, share links, design-system
    layout.tsx  root: fonts + <Providers>
    page.tsx    public landing; signed-in app entry opens /event
  components/
    ui/         shadcn primitives
    common/     the shared widget library
    layout/     app shell pieces (sidebar, user menu, guards, banners)
    public/     surfaces rendered outside the authed shell; a page that exists in
                both shells keeps its module here and each route only its shell
    auth/       AuthCard shell and shared account fields (email, password, name,
                language, form error); new unauthenticated forms compose these
    <domain>/   reused views per domain (projects/, queue/, profile/, forms/, ...)
    providers.tsx  theme + session + tooltip + toaster
  hooks/        reusable hooks
  lib/          models, formatting, answer rules, browser storage, and:
    api.ts          fetch wrapper (anonymous public reads, credentialed private
                    calls) -> ApiError
    auth-client.ts  Better Auth browser client
    session.tsx     SessionProvider + useSessionContext/useMe/useCan
    nav.ts          sidebar model: PERSONAL_NAV + capability-gated WORKSPACES
                    (docs/design/navigation.md)
    i18n.ts         i18next wrapper; copy lives in packages/shared/locales
    tones.ts        semantic tone -> theme-token classes
    types.ts        API DTOs
  styles/       theme and shared CSS
```

## Route and shared ownership (#1145)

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
each surface. Text, time and date cells share `useInlineCell` (`editable-cells.tsx`)
for the draft, focus, errors, Undo and the question before leaving; each caller only
gives its format and its save.

Move existing tests alongside extracted owners and update every consumer and test
mock. Keep route-local helpers in place when they are only used by that feature.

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
- **Past 680 lines** — fails. A **ratchet**, not a target: it sits just above
  the largest page that existed when the guard landed, so nothing can get
  worse than the worst thing already in the tree. Lower the number as pages
  shrink.

There is deliberately **no allowlist**. A file that "needs" an exemption means
the limit is wrong — change the number, don't special-case the file, or the
list turns into a dumping ground and the guard stops meaning anything.

## Adding a new story module (the pattern)

1. Add the route group/page under `src/app/(app)/<module>/`.
2. Add its nav entry (with the guarding capability) to `lib/nav.ts`.
3. Add DTO types to `lib/types.ts`; call the API via `lib/api.ts`.
4. Compose from `components/ui` + `components/common`; extract anything reused
   twice into `components/common`.
5. Gate controls with `useCan(cap)`.
