# Page structure and code ownership

Where web code goes, and when a page is split into files.

## Directory layout

```
src/
  app/
    (auth)/     signed-out flows in a card: login, signup, password reset, email
                verification, claim and delete account, links from application emails
    (app)/      the shell with sidebar and AuthGuard, one directory per module;
                (home)/ holds event, inbox, timetable and challenge
    (popup)/    separate windows for review and judging: AuthGuard, no sidebar
    (public)/   legal pages, tv, certificate check, share links, design-system
    layout.tsx  fonts and <Providers>
    page.tsx    the landing
  components/
    ui/         shadcn primitives
    common/     shared widgets
    layout/     shell pieces
    public/     views drawn outside the shell. A page that exists in both shells keeps
                its module here, and each route only adds its shell
    auth/       the card and account fields of signed-out forms
    <domain>/   views reused in one domain
  hooks/        reusable hooks
  lib/          models, formats, rules, browser storage and the API client
  styles/       theme and shared CSS
```

## Ownership (#1145)

- `app/` holds route files, redirects and what only that feature assembles. Reused views go to
  `components/<domain>/`, hooks to `hooks/`, and models, formats and rules to `lib/`.
- Shared code never imports a route file, not even a type. A route never imports another route's `page.tsx`.
  Leave no forwarding module behind after a move.
- Helpers used by one feature stay in its route directory.
- `components/common/` needs a second consumer that exists today.

## When to split a page

**Split by meaning, not by length**: a tab with its own state and save, a modal with its own form, or a rule
worth testing without rendering. A page whose sections only make sense together stays in one file.

```
app/(app)/<route>/
  page.tsx            data, top-level state, capability gates and composition
  <thing>-tab.tsx     one component per file, private to the directory
  <domain>.ts         pure rules, with <domain>.test.ts beside it
```

- Extract the rules first: it is the part of a split that adds tests (`logistics/stats/model.ts`,
  `lib/judging-workspace.ts`). They move to `lib/` once another area needs them.
- File names have no `_` prefix. Only `page.tsx`, `layout.tsx`, `loading.tsx` and `[param]/` mean something to
  Next.js.
- Do not extract a 20-line fragment used once, nor a piece that needs six props to survive the move: its state
  and markup belong together.
- A split changes no behavior: no new props, logic or styles in the same commit, and one page per PR.

`pnpm check:pages` lists each `page.tsx` past 600 lines, as a prompt to apply the test above, and fails past
680. That limit only goes down, as pages shrink. It has no exceptions list: a page that needs one means the
number is wrong.

## Adding a module

1. Create the page in `src/app/(app)/<module>/`.
2. Add its entry, with its capability, to `lib/nav.ts` ([navigation](../design/navigation.md)).
3. Add its types to `lib/types.ts` and call the API through `lib/api.ts`.
4. Compose it from `components/ui` and `components/common`, and gate controls with `useCan(cap)`.
