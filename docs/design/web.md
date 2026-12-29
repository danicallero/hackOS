# hackOS design: web

How the web look is built: the edition theme, tokens, layout, overlays, saving, accessibility
and branding. Page templates, sizes and component composition are in
[`ui-standard.md`](./ui-standard.md), which wins on any conflict. When and how to use a
component is in `/design-system` (`pnpm design-system [entry…]`). Rules shared with mobile
and TV: [`README.md`](./README.md).

| Section | Answers |
| --- | --- |
| [Edition standard](#edition-standard-hackudc-2027) | Palette and the three token layers |
| [Web tokens](#web-tokens) | Type, spacing, targets, radius, elevation, details every surface shares |
| [Motion and system preferences](#motion-and-system-preferences) | Reduced motion, contrast, no flash |
| [Buttons and icons in code](#buttons-and-icons-in-code) | State tokens, whole-row links, Phosphor imports |
| [Shell, navigation and page header](#shell-navigation-and-page-header) | Canvas, sidebar, sticky header |
| [Public surfaces](#public-surfaces-one-top-bar) | Signed-out top bar and footer |
| [Page layout](#page-layout) | Spacing, aligned columns, stable height |
| [Overlays](#overlays) | Dialog or route, geometry, dismissal |
| [Lists that open](#lists-that-open-select-menu-combobox) | Select, menu, combobox |
| [Tables and lists](#tables-and-lists) | The Rooms reference, keyboard, narrow containers |
| [Forms and saving](#forms-and-saving) | Validation, save bars, save state |
| [Empty, error and status](#empty-error-and-status) | Drawings, denied pages, toasts |
| [Accessibility (web)](#accessibility-web) | Landmarks, focus, checks, shortcuts |
| [Design-system reference](#design-system-reference) | What an entry needs |
| [Schedule colors](#schedule-colors) | Category tokens and the current-time marker |
| [Branding a deployment](#branding-a-deployment) | What a fork replaces, the next edition |

## Edition standard: HackUDC 2027

The web follows the [HackUDC 2027 landing](https://github.com/gpul-org/hackudc-2027) and its
[brand guidelines](https://github.com/gpul-org/hackudc-2027/blob/9d51fe26600238fceeebab43e1ca6f902e181bce/BRAND_GUIDELINES.md).
The landing is an independent application: a change there does not reach this repo, nor the
other way round. There is one owner per concern:

| Layer | Owner | Change here for |
| --- | --- | --- |
| Edition | `apps/web/src/styles/theme.css` | Palette, light/dark semantic aliases, typefaces, title sizes, spacing, control sizes, radii, elevation |
| Tailwind/shadcn contract | `apps/web/src/app/globals.css` | Semantic utilities (`bg-primary`, `rounded-button`, `font-display`) and type classes |
| Components | `components/ui/*`, `components/common/*` | Structure, behavior, variants; no edition colors |

`components.json` `baseColor: zinc` is the CLI's scaffolding preset, not the product palette.

| Brand color or face | Token | Used for |
| --- | --- | --- |
| Ink `#030846` | `--brand-ink` | Text and primary actions in light mode |
| Cream `#fafafa` | `--brand-cream` | Light canvas and surfaces; dark text |
| Blue `#a3d5ff` | `--brand-blue` | Secondary and active surfaces; primary actions in dark mode |
| Red `#bf2100` | `--brand-red` | Errors and destructive actions; a lighter derived red in dark mode |
| Yellow `#f5dc8f` | `--brand-yellow` | The `warning` button, confetti and map heat (`--highlight`); warnings in dark mode |
| Inter | `--brand-sans` | Body, labels, navigation, section, dialog and panel titles |
| Arvo | `--brand-display` | The `h1`, titles that stand alone, link previews, email headings and TV. Self-hosted in `public/fonts/hackudc-2027/` |

- New visitors follow the system appearance; `next-themes` keeps a saved choice. Dark mode is
  a near-black canvas with charcoal surfaces.
- Decorative cards and dividers use the quiet `--border`. Fields and unchecked checkboxes use
  `--input`, at least 3:1 against every surface they sit on, in both themes. Don't darken
  decorative framing to meet the control requirement.
- Fields and native date values set `--foreground` explicitly, so Safari follows the same
  palette (H55).
- Green is success, red danger, ochre warning (yellow in dark mode), blue information.
  Components ask for a `tone` (`lib/tones.ts`), never a brand swatch or a chart color.
- Auth and public surfaces are flat color: no decorative gradients, glows or glass. The hackOS
  wordmark stays; an event's logo belongs to its configured event identity.

## Web tokens

`theme.css` is the only file that holds a color: `pnpm check:patterns` rejects one anywhere
else in `apps/web/src`, TV and canvas drawings included (a canvas reads its token with
`getComputedStyle`). One color has one name: text on every surface is `--foreground`, and the
sidebar uses `--card`, `--accent` and `--border`; do not add `*-foreground` or `sidebar-*`
aliases. Control heights, row heights and radius by use are in
[`ui-standard.md` §2](./ui-standard.md#2-sizes).

### Type

Five sizes: 13, 14, 16, 24 and 36 px (`text-xs`, `sm`, `base`, `2xl`, `4xl`), each with its own
line height. `text-5xl` to `text-7xl` are posters: only the public cover's title and the Home
countdown. `pnpm check:patterns` rejects any other size, a role written by hand and a
`leading-*` beside a size.

| Text role | Value | Use |
| --- | --- | --- |
| `type-page-title` | 24/32 Arvo regular | The `<h1>`, once per page. Never inside cards |
| `type-section-title` | 16/24 semibold | Prominent `PageSection`, dialog and panel titles |
| `type-subheading` | 14/20 semibold | The h2-h4 grouping fields or rows; not landing headings |
| `type-row-title` | 14/20 medium | The name of a record in a row or cell, and a field's label |
| body | 14/20 | Default; also `StatusBadge` text and controls |
| `type-label` | 13/18 medium | Table headings, view tabs, captions, chips (muted where they are not the content) |
| `type-meta` | 13/18 muted | Timestamps, counts, secondary facts |
| `text-xs` | 13/18 | Table cells and dense text that is not muted; nothing is smaller |
| `type-figure` | 24/32 semibold, tabular | A figure read on its own. Add `text-4xl` for the one a screen is about, such as the judging timer |
| `type-prose` | 16/24, 60ch | The legal pages. Their h2 is `type-section-title`; their h3 keeps the text's size in medium, because a smaller heading would invert the levels |

- **Titles that stand alone.** Screens with nothing to show, the onboarding stages and the
  landing's section headings use Arvo at 24 px, 36 px from `sm` (onboarding: from its
  two-column layout). With the state under a project's drawing, they are the only Arvo besides
  the `h1`.
- **Line length.** Running text is at most 60ch (`max-w-prose`, from `--line-length`), about 78
  characters of Inter. Texts of a paragraph or two stay at 14/20.
- **Truncation.** A page or section title wraps and is never cut. A name in a table or a dense
  row is one line with an ellipsis, with the full text on hover or focus. Descriptions in lists
  clamp to two or three lines when the record opens the rest.
- **Monospace** is for codes and identifiers, and for a countdown to a date (Home, account
  removal). Other figures, the judging timer included, are Inter with `tabular-nums`.
- **Case and spacing.** No `uppercase` or `tracking-*`: a code is stored or formatted in
  capitals. The wordmark and [TV](./tv.md) are the exceptions.

### Spacing, targets and tokens

- **Gaps.** `--space-related` (8) between related controls, `--space-within-section` (16)
  between the fields or blocks of a section, `--page-section-gap` (24) between sections,
  `--column-gap` (32) between columns. `PageLayout`, `RecordLayout` and `SettingsLayout` own
  the stack, so pages add no `space-y-*`. Inside a component, `gap-1/2/3/4` and
  `space-y-1/2/3/4`; `check:patterns` rejects other steps and arbitrary values.
- **Box insets.** `--inset-compact` (12) inside another box and in notices, `--inset-surface`
  (16) on the page, `--inset-overlay` (24, 16 below 640 px) in dialogs, side panels and
  whole-screen cards. `Surface` takes them as `padding`; `check:patterns` rejects a bordered
  box with its own `p-*`.
- **Targets.** Use component `size` variants, never one-off heights. Every target is at least
  24×24 px (`--target-min`, WCAG 2.2 AA 2.5.8): checkboxes and switches paint a smaller box
  inside it, and inline links in lists use `min-h-(--target-min)`. On coarse pointers the
  control heights become 44 px (`--target-touch`), and checkboxes, switches and sort headings
  extend their hit area with `touch-target` instead of growing. `Textarea` has its own 64 px
  minimum.
- **Radius.** `rounded-control` (6), `rounded-surface` (8), `rounded-overlay` (8),
  `rounded-frame` (12: framed media), `rounded-mark` (3: menu options, segments, chart bars,
  checkbox corners), `rounded-full`. `rounded-button` appears only in
  `components/ui/button.tsx`.
- **Layers.** `z-raised/sticky/pinned/nav/overlay/docked`, and `z-composer` and `z-drag` for
  the review windows. `z-1` and `z-2` are only for stacking inside one component; CSS uses
  `var(--z-*)`.
- **Shadow.** Surfaces are border-only. `shadow-floating` lifts what can be acted on (fields,
  checkboxes, switches, the primary button), the sidebar, menus and popovers;
  `shadow-overlay` is for dialogs and sheets.
- **On photos and codes.** `bg-scrim`/`text-on-scrim` on photos, `bg-print` for QR and logo
  plates. Opacity steps are 0, 5, 10, 20…90.
- **Status washes** are translucent. Text on a warning wash uses the surface's own foreground,
  checked at 4.5:1 on the composited surface, nested buttons included.

### Elevation ladder (H72, H55)

Higher is lighter in dark, and darker or shadowed in light. Each layer is separated by a
surface step, a hairline and a shadow, never one alone. A new surface picks a rung, not a
color; canvas is never pure black, ink never pure white.

| Token | Use | Pairing |
| --- | --- | --- |
| `--background` | Page, fields, bars over the page | none |
| `--card` | `Surface`, sidebar | `border` |
| `--popover` | Menus, popovers, dialogs, sheets | `border` + `shadow-floating` / `shadow-overlay` |
| `--muted` | Count chips, tracks and selected washes | `border` when it is a chip |
| `--row-hover`, `--row-pressed` | The one wash of every row, editable value and option card under the pointer (`list-row`, `hover:bg-row-hover`) | none |

`styles/surface-ladder.test.ts` fails when a rung stops stepping in its theme's direction, when
`--foreground` or `--muted-foreground` drops under 4.5:1 on a surface, or `--input` under 3:1.

### Shared details

- **Scroll regions.** Chrome never scrolls with the page. A workspace screen is
  `h-dvh overflow-hidden` and only the panes with content scroll
  (`relative min-h-0 overflow-y-auto`). `relative` keeps `sr-only` text inside the pane;
  without it the document grows and scrolls past the panes.
- **Title rows** align icons and counters to the cap height (`heading-row`). A title with a
  `CountChip` is a `heading-pair`, which centers the digits on the title's lowercase letters.
- **Single-answer choices.** `RadioGroup` + `RadioOption`, `ChoiceRow` inside form rows,
  `SegmentedControl` for 2–4 options that switch representation. No raw radios.
- **Selected.** Where you are is `bg-accent`; a chosen card is `chosenCard`
  (`ui/field-styles.ts`). Never a colored left stripe.

## Motion and system preferences

Durations, easings and how things move: [`ui-standard.md` §5](./ui-standard.md#5-motion). The
system preferences are handled once, in `globals.css` and `theme.css`, never per component:

- `prefers-reduced-motion: reduce` leaves transitions only color, opacity and shadow, so
  overlays fade and nothing changes place. A spinner stays visible and fades instead of
  turning.
- `prefers-contrast: more` darkens `--border` and `--muted-foreground` and makes `--ring` the
  full foreground color, in both themes.
- `prefers-reduced-transparency: reduce` makes blurred or translucent surfaces (public top bar,
  notification trigger) opaque. The scrim behind modals is not a surface and stays.

**Route changes are instant.** Never wrap a route in React's `<ViewTransition>`: React holds
the new page's effects, and so its requests, until the animation finishes, and a transition
that stalls leaves the page on its skeleton (`e2e/browser/app-shell.spec.ts`). The auth cards
are the one exception, with the browser's own API (`handOverCard`): sign-in, create account and
its steps share their fields, which travel to their new place while the new page already runs.

**No flash between pages.** A list already seen paints at once and revalidates in the
background ([server state](../web/server-state.md#cached-first-reads-stale-while-revalidate)).
Skeletons appear only for a first, uncached read, after 300 ms (`.loading-delayed`). Shared
title or tab bars (Home) live in a route-group `layout.tsx` and stay mounted. Sidebar links and
rows prefetch on hover and focus, and sidebar links warm the list cache
(`lib/list-resources.ts`).

Tooltips open after 500 ms (at once for an adjacent one) and on keyboard focus, through the
shared `TooltipProvider`; do not set another delay.

## Buttons and icons in code

Which button or icon, where it goes and what it says: `pnpm design-system button icons`.

- `components/ui/button.tsx` and `styles/buttons.css` own appearance and interaction;
  `theme.css` owns the `--button-*` state tokens. `Button`, `IconButton`, `LinkButton`,
  `SplitButton`, `SubmitButton`, dialog header actions and `buttonVariants()` share them.
- Hover applies only inside `(hover: hover) and (pointer: fine)`.
- On, chosen or open is `aria-pressed`, `aria-checked` or `aria-expanded` on an `outline` or
  `ghost` button, which draws it. Never swap the variant.
- Focus is `focus-outline` on actions, `focus-inset` on rows and `focusRing` on fields; links
  get the outer line from the base layer. Never red.
- Native composite controls (row disclosures, sort headings, picker options) use
  `button-interaction`; editable cells use `cell-control` (`styles/cells.css`); drag handles
  opt out of press scaling with `button-static`. Anything else that acts like a row or card is
  a `PlainButton`.
- Official Apple and Google Wallet artwork stays intact, never a generic button.

**Whole-row links.** A list row that navigates uses `list-row` on the row and `row-target` on
its link or button; `PageRow`, `MobileRow`, `MobileLinkRow` and `CollapsibleTrigger` already
draw it. The row paints hover, pressed and focus over exactly its own box, and the target covers
the row, so any other control in it sits above and keeps its own click, a photo that enlarges
included (`UserAvatar` with `enlarge="nested"`). Text, controls and folded content share
`--row-inset`. Never give a row a negative margin, and round it only where it has no hairline.
`e2e/browser/row-hover.spec.ts` measures it.

**Icons** are [Phosphor](https://github.com/phosphor-icons/react).

- Import single modules, so Next.js does not compile the whole catalog:
  `@phosphor-icons/react/dist/csr/<Name>` in client files,
  `@phosphor-icons/react/dist/ssr/<Name>` in server-compatible ones. Server icons do not read
  React context; client defaults (`regular`, 24 px, `currentColor`) are in
  `components/providers.tsx`.
- Sizes: 16 px in controls, navigation and beside a label; 14 px only beside `text-xs`
  metadata; 12 px only inside `xs` and `icon-xs` controls, status labels and sort arrows;
  20–24 px for prominent states.
- `aria-hidden` stops a useful icon from being announced twice. It does not justify an icon
  that only decorates.
- Activity icon keys are stored values: keep them stable and map them in `schedule-model.ts`.

## Shell, navigation and page header

Geometry and header anatomy are in [`ui-standard.md`](./ui-standard.md#1-seven-page-templates)
§1 and §3; destinations and capability gates in [`navigation.md`](./navigation.md).

- **One canvas.** The content has no border, shadow or radius: never a second card beside the
  sidebar, and no global workspace bar.
- **Shell notices** (`ShellBanner`) are an `Alert` on the page gutters. `ShellNotice` shows one
  at a time: email to verify, closed edition, then setup to finish.
- **Sticky header.** `useStickyTop` (`components/common/sticky-top.tsx`) keeps the page header
  at the top and publishes its measured height. Anything else that sticks starts at
  `--sticky-top-offset`, which is 0 where the header does not stay; at `top-0` it would end up
  under it. Over a `HeroBackdrop` the bar is an `absolute` blurred wash wider than the window:
  never `fixed` inside a sticky bar. A header that also holds the record's own data passes
  `stays={false}`.
- **Bars** that stick are opaque and filled with the canvas, never the card fill, so no band
  shows under them.
- **Phones.** Pass the same `primaryAction` and `secondaryActions` as on a desktop: the header
  compacts them itself ([`ui-standard.md` §2](./ui-standard.md#2-sizes)).
- **Page-wide settings** sit in one gear menu before the primary action, shown only to people
  who can change something. Page instructions are Markdown above the content, collapsible per
  account.
- **A disabled transactional action** shows its blocking reason next to it
  (`aria-describedby`).

## Public surfaces: one top bar

Every surface a signed-out visitor can open shares one `PublicTopBar`
(`components/layout/public-top-bar.tsx`) and one `PublicFooter`. Do not hand-roll either.

- **Sticky, at least 64 px, with a hairline.** The bar wraps at narrow widths and enlarged text
  and publishes its measured height. A script that scrolls to a section calls
  `syncPublicHeaderHeight()` first, because the observer behind that value runs a frame late.
  Pages that own the viewport (certificate PDF) keep it as a fixed row.
- **Contents.** `Brand`, linking home; then one session button, language and theme. The button
  says "Log in" when signed out (returning to the current page; outline on the landing, whose
  primary action is its own) and "Go to app" when signed in. Sign-in, sign-up and the
  company-tag landing pass `access={false}`.
- **Never the page.** No event name, page title, back button or breadcrumb: they belong to the
  content under it, with a single `h1`.
- **One route per destination.** A page that exists in the app (schedule at `/timetable`,
  gallery, challenges) is the same route for everyone: signed-in viewers get the app shell,
  signed-out ones this bar (`PublicContentShell`). Never fork a public copy of an app page.
- A language field inside a form (sign-up, invite claim) drives the page language too.

## Page layout

Choose layout and spacing first, and add a box only for a bounded unit. The shell supplies the
horizontal margins (16 px, 32 px from `md`) and top clearance; don't add a second inset wrapper
around a `PageLayout` or override its width by eye.

Align label and control tracks, not the bottom of helper text: multi-column field grids use
`grid items-start`, and a single-line control is never paired in a row with a `Textarea`. Field
grids follow the column's width with container queries (`@container`, `@xl:`), not viewport
breakpoints.

### Side-by-side columns share one baseline (hard rule)

Whenever sections, cards or panels sit beside each other, their headings, hairlines, box edges
and first rows start at the same height in **every state**: with and without a heading action,
loading, empty, failed (an error box replaces the rows, not the heading) and at every width
where they are side by side.

- `PageSection` fixes the height of its heading inside the rule, so an action button cannot push
  one column's hairline down.
- Form fields follow the same rule: `FormItem` packs its label, control and message to the top,
  so a taller neighbor never pushes them apart. A one-line `FieldError` takes the gap already
  under its field, and in a form row the hint's place, so a form keeps its height when a field
  fails (`e2e/browser/form-blur-validation.spec.ts`).
- Check a new side-by-side composition by measuring the rules in a running browser, in each
  state, and keep a Playwright check. Models: `e2e/browser/company-section-alignment.spec.ts`
  and the password fields in `e2e/browser/settings-layout.spec.ts`.

### Stable page height and single frames (hard rule)

The page never resizes by itself after first paint; only a user action may change its height.

- **Late arrivals reserve their room.** Anything that resolves after the surrounding content (a
  second fetch, a status line, a header action, a notice, a count) renders its slot from the
  first frame: a skeleton or disabled control in the real geometry, `min-h-*` on an empty live
  region (`SaveStatus`), or a position out of flow.
- **Skeletons match what they replace**: row height, number of rows and sections, toolbar and
  pager. They come from `components/common/skeletons.tsx`, inside one `SkeletonRegion`. Each box
  takes its height from a constant the real component exports (`ROW_CLASS`, `PROPERTY_ROW`,
  `CHART_PLOT_HEIGHT`…), so they cannot drift; a new primitive exports its constant the same way
  and gets a parity test. A page that knows its title renders the real `PageHeader` and
  skeletons only the body; `SkeletonPage` is for routes that do not know it yet.
- **A bare `Spinner`** stands in for content only inside a control, a `SaveStatus` or an auth or
  shell screen before the shell exists.
- **One frame, fixed shape.** Media keeps one aspect ratio; never resize a frame to the loaded
  image. Reloading after a save keeps the form and scroll in place; only the first load replaces
  the page.
- **A background failure is not a layout event.** An error that arrives without user action is
  reported where it does not move content: a toast, or a slot reserved for it.
- **One boundary between neighbors.** Two adjacent elements share one hairline: a `divide-y`
  list or a last row inside a frame does not also carry `border-b`.
- **Box inside a box (advice).** Prefer spacing and one hairline to a second frame. A nested box
  is fine when it marks an independent or selectable object.

## Overlays

Sizes and which component: [`ui-standard.md` §3](./ui-standard.md#3-components). Decide whether
something is a dialog before deciding which.

### Is it a dialog at all?

A dialog steals focus, hides the page, can't be linked or resumed and has no room to grow. Stop
at the first match:

| The content is | Use |
| --- | --- |
| A record's own detail: several sections, something to link to or return to | A **route**, or a detail pane beside the list |
| Secondary detail that belongs with a section | Inline disclosure |
| Another view of the same subject | `UnderlineNav` |
| Editing a record with the list kept visible | `SidePanelEditor` |
| One short decision or small form | `Modal` / `AlertModal` |

A dialog that scrolls on a laptop, or holds its own tabs, list and form, should be a route.
Never put a table, live list or a record's primary content in one.

**One overlay at a time.** A `Modal` or `AlertModal` never opens from another overlay, even when
its JSX sits beside the panel's. A confirmation started there is an `InlineConfirm` in that
surface, next to its object, with Cancel focused, Escape cancelling it first and focus returning
to what opened it. In a side panel it takes the footer's cell (`variant="bar"`, `active`); in the
review dialog it floats over the top of the body and disables Decide. A failed action keeps it
open. `components/common/modal-nesting.test.ts` enforces this; its baseline only shrinks. The one
exception is the translation review (H50), a `Modal` that opens over the form being written
because its result goes back into that form.

**Reversible actions undo, they do not confirm**
([`ui-standard.md` §4](./ui-standard.md#4-action-intention)). An Undo goes through the same
checks as the action and shows its error if it fails. Never offer one the API can't honor.

### Geometry and dismissal

- Place panels with insets (`inset-0 m-auto`, unequal `left`/`right`), never a resting
  `transform`: a transform makes the panel the containing block of the lists it hosts.
- Modal height is capped at `100dvh - 32px`, width at the viewport minus 32 px; only the body
  scrolls. Side panels keep a 12 px desktop inset and take the full viewport below `sm`,
  respecting the bottom safe area. A short editor sets `fitContent`, so the panel ends with its
  footer.
- Outside click, Escape, X and Cancel dismiss through the same handler and restore focus to the
  trigger, or to the next row, then the page, when the trigger is gone. With unsaved text an
  outside click does nothing. A pending mutation can't be dismissed or submitted twice, and a
  failed save doesn't close.

## Lists that open (select, menu, combobox)

A list belongs to the window, not to the panel that holds its trigger. It may extend past a
dialog's edges; it is never squeezed, cut or given its own tiny scroll because the dialog is
short.

**Building one**

- Use `Select`, `DropdownMenu`, `Popover` or the shared pickers. Never position a list by hand
  (`absolute` + `z-50`), pass the overlay as `collisionBoundary`, or pass `collisionPadding`: the
  primitives keep every floating layer `WINDOW_MARGIN` from the window edge, and the overlay only
  provides the focus and scroll-lock scope.
- A panel that hosts lists is `overflow-visible`; its body scrolls, the panel does not.
- Every trigger that opens a list of options is a `SelectTrigger` or a `FieldTrigger`
  (`components/ui/field-trigger.tsx`), never a `Button`: a field has no hover fill and does not
  shrink when pressed. An icon-only trigger is an `IconButton` with a menu.
- A field wrapping a `Select` uses `grid content-start gap-2` (as `FormItem` does), not
  `space-y-*`, which adds a gap after the trigger for Radix's hidden native select.
- Lists, menus and popovers share one surface and motion (`floatingLayer` in
  `components/ui/surface.tsx`), and options one row (`components/ui/option-row.tsx`).
  `ComboboxShell` is the reference look.

**Placing it**

- It opens 4 px below its field, or above when there is no room below, and never covers it. It is
  as wide as the field, and a long option wraps; only a field narrower than 16rem opens a wider
  list.
- `MultiSelect` keeps `h-control` with any number of values: they stay on one line that scrolls
  sideways and fades at the edge.
- A `Select` inside a row that already has its frame (`FieldRow`) takes `bare`. Never remove the
  frame with classes on `SelectTrigger`. A table cell draws its own box (`cell-control`) and its
  list starts at the cell's edge.
- A value that reads as plain text until it is opened (`PropertyList`) has no field frame, so its
  list is `attached`: trigger and list share one surface and one border, without a gap.

**Opening on the current value**

- Enter right after opening changes nothing. `ComboboxShell` takes the value as `current`. A
  picker that caps its list or searches a server also lists the current value when the first page
  lacks it. A search highlights its first match; `MultiSelect` opens on its first option.

Verify in a real browser at 390 px and desktop, from the **shortest** dialog that uses the
control, with a long option name (`e2e/browser/overlay-lists.spec.ts`). jsdom has no layout and
cannot see this.

## Tables and lists

Rows, cells, columns, selection and in-place editing are in
[`ui-standard.md` §3](./ui-standard.md#3-components); the `DataTable` API in
[`docs/web/tables.md`](../web/tables.md).

**Rooms, the reference table.** `components/queue/rooms-table.tsx` is the reference for how a
table looks: hairlines, no frame, no controls in cells; the name in medium weight, supporting
columns as text (location muted), state as an icon and word in a narrow column; rows by name,
counting its numbers (2.4, 2.10); `hideConstantColumns`; the row opens the side panel; Delete sits
in `⋯`; phones get a `MobileRow` with the same facts. Editable and larger tables keep that look.
The programme sheet keeps its own frame, sticky header and frozen columns. Totals close a table in
one row under a heavier rule (`TOTALS_ROW`).

- No two columns share a header, or sorting is ambiguous (#299).
- Shift+click on a heading adds, flips or removes a tiebreaker. With several keys each sorted
  heading shows its priority; `aria-sort` stays on the primary key.
- `DataTable` switches to `renderMobileRow` when its **container** is under 48rem. A fixed-layout
  table keeps a minimum width (14rem per unsized column, 9 per percentage column) and scrolls
  instead of collapsing a flexible column. Size status columns for their longest translation, and
  give grouped sibling tables the same column widths.
- Bulk actions state the set they affect. A partial failure leaves a durable result panel (rows
  and reasons), not only a toast.
- A `DataTable` with `editable` columns or a `grid` navigates like a spreadsheet: arrows move,
  Tab/Enter commit and move, Escape reverts; checkbox and row actions are cells too. While editing,
  horizontal arrows belong to the caret. A cell that can't be edited now renders as text and leaves
  the navigation order.
- Where order carries meaning (a run-of-show), a "+" on the hairline between two rows inserts a
  draft that inherits the slot's start and end. Every mouse gesture keeps a keyboard equivalent.
- A long table that grows by creating keeps that action reachable (a sticky button over its bottom
  corner, with padding so it never covers rows); a table that scrolls sideways uses
  `.table-scroll-cue`.

## Forms and saving

How forms, pickers and validation are wired: [`docs/web/forms.md`](../web/forms.md).

- The browser never validates: every `<form>` has `noValidate`. A required field is marked with
  `required` on its `Label`, `FormLabel` or `FieldRow`; required is what the zod or API schema
  refuses and can be left blank, so a `Select` that always holds a value has no mark. In an `AuthCard` one CSS rule hides the marks while every visible field is required.
  `pnpm check:forms` guards both.
- Uncommon or technical settings go behind "More options"; internal keys are generated from the
  primary label, never asked for.
- Put a live preview beside configuration that shapes a visible artifact (Wallet pass, TV mode,
  application form).
- An optional date whose absence has a meaning ("opens immediately", "never closes") gets an
  explicit checkbox (`DateTimeInput`'s `nullOption`), never a hint to leave it blank.
  The date shows only while the box is unchecked.

### Persistent actions and save feedback

| Situation | Where the action goes |
| --- | --- |
| Short form fully visible with its submit action | Normal-flow footer |
| Long page editor or settings category | Sticky footer inside the owning form (`.form-action-footer` around `FormActions`), opaque with a top hairline |
| Side editor or fixed operational pane | Fixed footer outside the scrolling body; no nested sticky bar |
| Long, frequently extended operational table | Its compact sticky create action (Schedule, Rooms) |
| Immediate cell edit or autosave | Saving, saved or error at the cell or its shared scope |

- `FormActions` and `DraftSubmitBar` render one `ActionGroup`: Save, the secondary actions, then the
  scope's save status, in that DOM order, so focus follows what is seen when the group wraps.
- A category's sections share one form, transaction and dirty guard; resources saved apart keep
  their own owner. No independent save button on a cosmetic subsection.
- **Save states tell the truth.** Nothing is shown until the first change, also when a saved draft
  is reopened: a "Saved" nobody caused reads as a claim about work not yet done. An edit becomes
  unsaved, request start saving, and only a successful response saved. `useSaveMade` owns this rule,
  and the live region stays mounted while empty so later states are announced.
- A failure keeps the input and says why inline (`useSaveError` in `ContextualSaveBar`). Conflict or
  offline is claimed only when the save flow detects it, with the way to retry or reload; it never
  silently overwrites another edit.
- A bar over the form is one button high on a phone (#1868). Where its texts do not fit beside the
  buttons, `DraftSubmitBar` and the judging form keep them for screen readers only, by the width of
  the bar (`@container`). `e2e/browser/phone-action-bars.spec.ts` checks it in the three languages.
- The cookie notice floats over the viewport and publishes its height as `--cookie-notice-inset` on
  `<html>`. Anything sticky or floating at the bottom edge adds it to its offset, so a primary
  action is never hidden behind the notice (#1179). A frame as tall as the window uses
  `frame-window` instead of `h-dvh`: the page would scroll by the height of the notice.

## Empty, error and status

`EmptyState`, `PageState`, `LoadFailure` and `ContextualError` are in
[`ui-standard.md` §3](./ui-standard.md#3-components). Which drawing each situation takes is in
`/design-system`, Illustrations.

**Drawings**

- `EMILIA_DRAWINGS` (`packages/shared/src/mascot-art.ts`) names each drawing by what it shows, and
  `EMILIA_ART_NAMES` lists the ones each situation takes turns with. They are one set for the web and
  the app: add a drawing there, never a web-only one. A deployment without a mascot gets the line art
  of `empty-art.tsx` and `empty-icons.ts`; mascot drawings are reached only through
  `brand-artwork.ts`.
- `lost` is for a missing page or record only, and `unplugged` for what could not load, which takes
  turns with `robotConfused` and `rack`. `StateColumn` and `LoadFailure` turn it into `noSignal` on a
  device without a connection (`useFailureArt`).
- A mascot drawing plays one short story (get ready, act, settle): `turn-*` classes in the markup, its
  keyframes in `styles/drawings.css` and the same motion in `mascot-motion.ts`.
  `mascot-motion.test.ts` fails on a still drawing. A wing swings 7° at most around the shoulder, and
  the beak turns with the eyes.
- An empty state adds an action only when the page has no other way out (#299). A bordered drop
  destination in a builder is a target, not an empty state, and keeps its dashed outline.
- `OutcomePanel` tells applicants how their place turned out, with one drawing per outcome (H14, H15).
  `Celebration` covers the screen for under four seconds right after a milestone: an application
  (H12) or project (H20) just submitted, a place just confirmed (H15). A click or key skips it, and
  reloading never brings it back.
- Confirmation and error pages lead with their heading, without an icon in a tinted circle above it.

**Denied pages.** A capability-denied page renders `<AccessDenied ask={t("…")} />` and nothing else
(#298). The heading is the same everywhere; the ask names the access to request. It renders, it does
not gate: the page keeps its own capability check and the API still enforces it.

### Status and toasts

Badges and count chips: [`ui-standard.md` §3](./ui-standard.md#3-components), Status. The toast API:
[`docs/web/feedback.md`](../web/feedback.md#toasts).

- When an action already names the state (**Discard draft**), show the action instead of a badge.
- A failed region keeps its error and retry in that region. Critical failures, conflicts and partial
  results stay inline; a toast is never their only channel.
- Toasts don't move focus, and sit on the opposite theme with its tokens. An Undo for a workspace or
  side-panel change sits at `bottom-center`, clear of header and close controls.

## Accessibility (web)

Cross-surface rules: [`README.md`](./README.md#accessibility).

- **Landmarks.** Every page has exactly one `<main id="main-content" tabIndex={-1}>`, owned by its
  shell (`AppShell`, `PublicContentShell`, the public pages). Anything embedded in a shell is a plain
  container. Both shells start with `SkipLink`, the first Tab stop. The app sidebar is the
  `navigationPrimary` `nav`; the cookie notice is a labeled `aside`.
- **Headings.** One `h1` per destination and no skipped levels. A fixed workspace without room for a
  `PageHeader` (Judging) keeps a visually hidden `h1`; an open section that its tab already names keeps
  a visually hidden `h2`.
- **Tabs.** The active trigger's panel is mounted in a `TabsContent`, so `aria-controls` resolves. Table
  header cells always have a name; an action column gets a visually hidden `actionsColumn`.
- **Focus after navigation.** Forward route changes move focus to the main (`RouteFocus`); Back and
  Forward keep their scroll position. Same-page heading targets accept programmatic focus and clear
  sticky chrome; static headings stay out of the Tab sequence.
- **Focus rings are never clipped.** A scroll container leaves at least 4 px between its edge and a
  focusable control, cancelled by a matching negative margin (`-mx-1 px-1`). `Modal` already does this
  for its body.
- **Safari** leaves links out of the Tab sequence unless **Settings → Advanced → Press Tab to highlight
  each item on a webpage** is on; Option-Tab always reaches them. Keep destinations as native links.

**Checks.** `e2e/browser/accessibility-audit.spec.ts` runs axe on a list of representative routes; a new
kind of screen joins that list. `controls-accessibility`, `navigation-accessibility` and
`page-accessibility` in the same folder cover keyboard, focus and landmarks, and
`design-system-contrast` text contrast in both themes. `styles/warning-contrast.test.ts` checks text on
status washes.

Automated checks do not replace these, which have not been verified by hand: VoiceOver, NVDA and JAWS
sessions, speech input, Windows High Contrast, 400 % zoom, Spanish and Galician at narrow widths, and the
tagging of generated PDFs.

### Keyboard shortcuts (web, #1182)

A deliberately small set, owned by `apps/web/src/lib/shortcuts.ts` and handled once by `CommandPalette`
(mounted in `AppShell`). "⌘" means ⌘ on Apple platforms and Ctrl elsewhere.

| Keys | Action | Fires while typing? |
| --- | --- | --- |
| ⌘K | Open or close quick search: the caller's sidebar destinations and the views, sections, fields and actions inside them | Yes |
| ⌘S | Submit the `FormActions` save owner that holds focus when it has unsaved changes; a clean one still claims the key, so "Save page" never opens. With focus outside any form, the only dirty owner in the active layer is saved; with several, nothing happens | Yes |
| / | Focus the first list `SearchField` in the active layer. Without one, the browser keeps the key | No |
| ⌘B | Toggle the sidebar (`ui/sidebar.tsx`) | Yes |
| ⌘Z | Run the most recent visible Undo, with a dialog open too (`ui/sileo.tsx`) | No |

- **Making something findable in quick search.** Add a `deep()` entry in `lib/nav.ts` with the label's
  existing message key and its own gate. The result opens `?tab=<view>&go=<message key>`; `QuickArrival`
  finds that label on the page, scrolls and focuses it, and `do=click` also activates its row's button.
- **Never claim a browser or screen-reader command**: ⌘F, ⌘L, ⌘T, ⌘W, ⌘R, ⌘P and ⌘D are off limits, and so
  are ⌘1–⌘9 (browser tabs) and ⌥ with digits (characters on Apple layouts). Extra modifiers never match, and
  IME composition is ignored.
- Save goes through the form's own submit (`requestSubmit`), so validation, pending state and the
  unsaved-changes guard are unchanged.
- Every control with a shortcut shows it through `components/common/shortcut-hint.tsx`
  (`ShortcutTooltip`, `ShortcutKbd`), never a hand-written string. A visible hint replaces the tooltip.
- The number keys that score on the judging desk (`judging/use-score-keys.ts`, H36) belong to that form, not
  to the registry.
- Dialogs keep Radix's Return and Escape; do not add per-dialog key handlers.
- Add a shortcut only to the registry, with a test and a row here.

## Design-system reference

`/design-system` documents every shared component in `components/ui`, `common` and `layout`, enforced by
`design-system/coverage.test.ts`: rendered by a docs page, or in that test's `INTERNAL` list with a one-line
reason. A new component or token gets its entry in the same change, and changing a component's look or API
means fixing every caller in that change.

- Entries are registered in `src/lib/design-system-registry.ts` and deep-link with `?view=<id>`. Those with a
  `family` nest under its lead, whose page helps choose between them.
- A page has purpose, usage naming the alternatives, variants, states, a props table, Do and Don't pairs with
  captions under ten words, an accessibility note and related links. Variant and size lists are typed against
  the component's props (`doc-props.ts`). A `playground` adds a live example whose controls come from the props
  table. A component whose examples fill three sections splits into `?part=` views.
- Foundations read their values live from the running stylesheet, so a token page never goes stale.
- Examples use synthetic data and perform no operation.

## Schedule colors

Categories use their own `--schedule-*` tokens, never status colors: activity slate, meals green, games pink,
workshops purple, talks blue, ceremonies olive, deadlines orange. A category keeps its color across dates,
filters, grid, agenda and themes, whatever the audience or the order of the list, and its label is always
present too.

The current-time marker is red (time badge, dot and line), after the calendar convention. Activities that
overlap it are never recolored.

## Branding a deployment

A deployment's look comes from these places; change nothing else. The HackUDC brand and artwork are not
open-licensed: [`BRANDING.md`](../../BRANDING.md) lists every file a fork must replace.

| What | Where |
|---|---|
| Palette and the tints derived from it (`--accent`, `--border`, `--input`…) | `apps/web/src/styles/theme.css`. Mix tints with `color-mix` at the proportions in the edition's brand guide (HackUDC: <https://hackudc.com/brand>) |
| Typefaces (`--brand-display` for titles, `--brand-sans` for text) | `theme.css` and the font files in `apps/web/public/fonts`. A different interface font also needs its loader changed in `app/layout.tsx` |
| Illustration on the auth screens, on empty states (`emptyArt`) and on example companies (`sampleLogos`) | `apps/web/src/lib/brand-artwork.ts`; set `BRAND_ARTWORK` to `null` for none |
| Wordmark | `components/common/brand.tsx` and `public/icons/brand-mark.svg` |
| Event lockup (onboarding header, link preview card) | `BRAND_EVENT_LOCKUP` in `apps/web/src/lib/brand-artwork.ts`, a single-color SVG drawn in the text color. The mobile journey reads the same-named entry in `apps/mobile/lib/brand-artwork.ts` |
| Link preview card (lockup, mark and display face) | `BRAND_SHARE` in `apps/web/src/lib/brand-artwork.ts`; its colors come from `theme.css` |
| Mobile app mark (icon, middle of the wallet code) | `apps/mobile/assets/images/iso.svg`; the icon bundles carry their own copy |
| Email header and colors | [Notifications](../features/notifications.md#transactional-email-theme-h7-h52) |

### Changing the next edition

1. Update the palette, font stacks and `@font-face` declarations at the top of `styles/theme.css`, and add the
   font files.
2. Adjust the semantic aliases and geometry in that same file if the new brand needs another hierarchy. Keep
   the semantic names, and do not restyle individual pages or replace shadcn primitives.
3. Check `/design-system` in light and dark, in the three languages, narrow and wide, with keyboard focus and
   disabled controls. Then real auth, table, form and judging screens.
4. Run `pnpm lint`, the web typecheck and tests, and the Chromium UI suite. `warning-contrast.test.ts` and
   `surface-ladder.test.ts` check text and field contrast.
5. Update [Edition standard](#edition-standard-hackudc-2027) and `BRANDING.md` in the same change. Event names,
   dates, logos and copy stay in their configuration and i18n owners.

The web theme does not reach the mobile app: its tokens need their own update.
