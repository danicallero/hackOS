# hackOS design: web

Web rules that [`ui-standard.md`](./ui-standard.md) does not own. That file is
the component contract (page templates, sizes, `PageHeader`, `UnderlineNav`,
toolbar, tables, in-place editing, overlays, empty and loading states, motion
tokens, enforced bans) and wins on any conflict. Cross-surface rules:
[`design/README.md`](./README.md). Live specimens: `/design-system`.

| Section | Answers |
| --- | --- |
| [Edition standard](#edition-standard-hackudc-2027) | Palette, type, the three token layers |
| [Web tokens](#web-tokens) | Type, spacing, controls, radius, elevation, z-index |
| [Motion and system preferences](#motion-and-system-preferences) | Transitions, reduced motion, no flash |
| [Web button standard](#web-button-standard) | Variants, states, row links |
| [List filter standard](#list-filter-standard) | `FilterMenu` |
| [Web icon standard](#web-icon-standard) | Phosphor |
| [Shell, navigation and page header](#shell-navigation-and-page-header) | Canvas, sidebar, titles, actions |
| [Public surfaces](#public-surfaces-one-top-bar) | Signed-out top bar and footer |
| [Page layout](#page-layout) | Spacing, aligned columns, stable height |
| [Overlays](#overlays) | Dialog or route, which component, geometry |
| [Lists that open](#lists-that-open-select-menu-combobox) | Select, menu, combobox |
| [Tables and lists](#tables-and-lists) | What the contract does not cover, the Rooms reference |
| [Forms and saving](#forms-and-saving) | Validation, save bars, feedback |
| [Empty, error and status](#empty-error-and-status) | Empty art, denied pages, toasts |
| [Builders and application review](#builders-and-application-review) | Drag and drop, review modal |
| [Accessibility (web)](#accessibility-web) | Landmarks, focus, shortcuts |
| [Code conventions](#code-conventions) | Primitives, errors, models |
| [Schedule and inbox](#schedule-and-inbox-composition) | Category colors, sibling routes |
| [Branding, previews and email](#branding-a-deployment) | Forks, `/og`, email, next edition |

## Edition standard: HackUDC 2027

The web UI follows the [HackUDC 2027 landing](https://github.com/gpul-org/hackudc-2027).
Its [brand guidelines](https://github.com/gpul-org/hackudc-2027/blob/9d51fe26600238fceeebab43e1ca6f902e181bce/BRAND_GUIDELINES.md)
and [CSS palette](https://github.com/gpul-org/hackudc-2027/blob/9d51fe26600238fceeebab43e1ca6f902e181bce/src/styles/global.css)
at commit `9d51fe26600238fceeebab43e1ca6f902e181bce` define the edition palette and geometry.
The current edition's display face is [Arvo from Google Fonts](https://fonts.google.com/specimen/Arvo).
The landing is an independent Astro application: this repo implements its
identity through the existing shadcn contract, rather than copying its layout.
Changes here do not automatically update that repository or the native app.

There are three layers, with one owner per concern:

| Layer | Owner | Change here for |
| --- | --- | --- |
| Edition | `apps/web/src/styles/theme.css` | Palette, light/dark semantic aliases, typefaces, title weights/sizes, spacing, control sizes, radii, elevation |
| Tailwind/shadcn contract | `apps/web/src/app/globals.css` | Semantic utility mappings (`bg-primary`, `rounded-button`, `font-display`, etc.) and shared type classes |
| Components | `components/ui/*` + `components/common/*` | Structure, behavior, variants and composition; no edition-specific colors |

`components.json` `baseColor: zinc` is the CLI's scaffolding preset, not the
product palette. Don't regenerate the library to change an edition.

| Landing foundation | Edition token | Web application |
| --- | --- | --- |
| Ink `#030846` | `--brand-ink` | Text in light mode, primary actions and light outlines; brand accent |
| Cream `#fafafa` | `--brand-cream` | Light canvas/surfaces; dark text |
| Blue `#a3d5ff` | `--brand-blue` | Secondary and active surfaces; dark primary actions |
| Red `#bf2100` | `--brand-red` | Errors and destructive actions; lighter derived destructive color on ink |
| Yellow `#f5dc8f` | `--brand-yellow` | The `warning` button, confetti and map heat (`--highlight`); warning marker and wash in dark mode |
| Inter | `--brand-sans` | Body, labels, navigation and dense data; loaded by `next/font` in the root layout |
| Arvo | `--brand-display` | The `h1` (`type-page-title`), full-page state titles, the onboarding stage title, the landing's headings, the state under a project's drawing, link previews, email headings and TV. Section, dialog and panel titles are Inter. Self-hosted regular and bold WOFF2 files in `public/fonts/hackudc-2027/`. |

The edition follows the **system appearance** for new visitors; `next-themes`
keeps an existing preference. Dark mode uses a near-black canvas and charcoal
surfaces.

- Decorative cards and dividers use the quiet `--border`; interactive field and
  unchecked-checkbox boundaries use `--input`, at least 3:1 against background,
  card, shell and secondary surfaces in both themes. Don't darken decorative
  framing to meet control requirements.
- `Input`, `Textarea` and native date/time values use `--foreground` explicitly, so
  Safari follows the same field palette (H55).
- Toasts sit on the opposite theme and use its tokens: the icon and its circle carry
  the tone, title and description are `--foreground`.
- Green is success, red danger, ochre warning (yellow in dark mode), blue information. Components
  request `tone` or semantic utilities, never raw brand swatches or chart-series
  tokens for status. Red is never an ordinary hover or focus color.
- Flat color blocks: no decorative gradients, glows or glass on auth and public
  surfaces. Keep the hackOS product wordmark; an event's logo belongs to its
  configured event identity.

## Web tokens

Edition values live in `apps/web/src/styles/theme.css`, the only file that holds
a colour: `pnpm check:patterns` rejects one anywhere else in `apps/web/src`, TV
and canvas drawings included (a canvas reads its token with `getComputedStyle`).
The colour page of `/design-system` reads its list and values from that running
stylesheet, so changing the site means changing the token. One colour has one
name: text on every surface is `--foreground`, and the sidebar uses `--card`,
`--accent` and `--border`; do not add `*-foreground` or `sidebar-*` aliases.
Tailwind mappings are in `apps/web/src/app/globals.css`, tones in `apps/web/src/lib/tones.ts`. Control
heights, row heights and radius by use are in
[`ui-standard.md` §2](./ui-standard.md#2-sizes).

### Type

Five sizes: 13, 14, 16, 24 and 36 px (`text-xs`, `sm`, `base`, `2xl`, `4xl`), each
with its own line height. `text-5xl` to `text-7xl` are posters: only the public
cover's title and the Home countdown. `pnpm check:patterns` rejects any other size,
a role written by hand and a `leading-*` beside a size.

| Text role | Value | Use |
| --- | --- | --- |
| `type-page-title` | 24/32 Arvo regular | The `<h1>`, once per page, including auth, public and system pages. Never inside cards |
| `type-section-title` | 16/24 semibold | Prominent `PageSection`, dialog and panel titles |
| `type-subheading` | 14/20 semibold | The h2-h4 grouping fields or rows, `PageSection` titles included; not landing headings |
| `type-row-title` | 14/20 medium | The name of a record in a row or cell, and a field's label (`Label`) |
| body | 14/20 | Default; also `StatusBadge` text and controls |
| `type-label` | 13/18 medium | Table headings, view tabs, captions, chips (muted where they are not the content) |
| `type-meta` | 13/18 muted | Timestamps, counts, secondary facts |
| `text-xs` | 13/18 | Table cells and dense text that is not muted; nothing is smaller |
| `type-figure` | 24/32 semibold, tabular | A figure read on its own (`KpiStrip`, a total). Add `text-4xl` for the one a screen is about, such as the judging timer |
| `type-prose` | 16/24, `--foreground`, 60ch | Long documents read from start to end: the legal pages. Their h2 is `type-section-title`; their h3 keeps the text's size in medium, because a smaller heading would invert the levels |

- **Titles that stand alone.** Screens with nothing to show, the onboarding stages
  and the landing's section headings use Arvo at 24 px, 36 px from `sm`
  (onboarding: from its two-column layout). They are the only headings besides the
  `h1` in Arvo.
- **Line length.** Running text is at most 60ch (`max-w-prose`, from
  `--line-length`), about 78 characters of Inter. Texts of a paragraph or two, such
  as an answer or an announcement, stay at 14/20.
- **Truncation.** A page or section title wraps and is never cut. A name in a table
  or a dense row is one line with an ellipsis, with the full text on hover or
  focus. Descriptions in lists clamp to two or three lines when the record opens
  the rest.
- **Monospace** is for codes and identifiers (badge IDs, hashes, prop names), and
  for a countdown to a date (Home, account removal). Other figures, the judging
  timer included, are Inter with `tabular-nums`.
- **Case and spacing.** No `uppercase` or `tracking-*`: a code is stored or
  formatted in capitals. The wordmark and [TV](./tv.md) are the exceptions.
- **Email** has its own sizes, because clients drop web fonts and zoom small text:
  16 px body, 28 px `h1` (25 on phones), 13 px footer.

### Spacing, targets and tokens

- **Spacing.** 4, 8, 12, 16, 24, 32, 48 px. `--space-related` (8) between related
  controls, `--space-within-section` (16) between the fields or blocks of a section,
  `--page-section-gap` (24, `surfaces.css`) between sections and `--column-gap` (32)
  between columns. Boxes have three insets in the same file: `--inset-compact` (12)
  inside another box and in notices, `--inset-surface` (16) on the page and
  `--inset-overlay` (24, 16 on a phone) in dialogs, side panels and whole-screen cards.
  `Surface` takes them as `padding`; `pnpm check:patterns` rejects a bordered box with
  its own `p-*`. `PageLayout`, `RecordLayout` and
  `SettingsLayout` own the stack, so pages add no `space-y-*`. Component-internal
  rhythm may use `gap-1/2/3/4` and `space-y-1/2/3/4`.
- **Targets.** Use component `size` variants, never one-off heights. `Textarea`
  has its own 64 px minimum. Every target is at least 24×24 CSS px
  (`--target-min`, WCAG 2.2 AA 2.5.8): checkboxes and switches paint a smaller
  box inside a 24 px button, and inline links in lists use
  `min-h-(--target-min)`. On coarse pointers the control-height tokens become
  44 px (`--target-touch`), and checkboxes, switches and sort headings extend
  their hit area with the `touch-target` class instead of growing.
- **Radius.** `rounded-control` (6: fields, toolbar buttons),
  `rounded-surface` (8: surfaces, row washes, bubbles), `rounded-overlay` (8),
  `rounded-frame` (12: framed media), `rounded-mark` (3: menu options, segments, chart bars, checkbox
  corners), `rounded-full` (chips, avatars, dots, pill buttons).
  `rounded-button` appears only in `components/ui/button.tsx`. No t-shirt scale.
- **Token-only classes.** `pnpm check:patterns` rejects, outside TV and the
  design-system docs: z-index above 2 (use
  `z-raised/sticky/pinned/nav/overlay/docked`; `z-composer` and `z-drag` for the
  review windows), arbitrary text sizes and radii, generic shadows (use
  `shadow-floating` above the page, `shadow-overlay` for dialogs), palette colors
  and `bg-white/black` (use `bg-scrim`/`text-on-scrim` on photos, `bg-print` for
  QR and logo plates), opacity steps outside 0, 5, 10, 20…90, off-scale gaps and
  `h-[var(--control-height-*)]`. CSS uses `var(--z-*)`, never a number; `z-1`
  and `z-2` are only for stacking inside one component.
- **No shadow for inline grouping**: surfaces are border-only. `shadow-floating`
  lifts what can be acted on (fields, checkboxes, switches, the primary button)
  and the sidebar, menus and popovers; `shadow-overlay` is for dialogs and sheets.
- Status washes are translucent. Text on a warning wash uses the surface's own
  foreground, checked at 4.5:1 on the composited surface, nested buttons included.

### Elevation ladder (H72, H55)

**Higher is lighter in dark, and darker or shadowed in light.** Each layer is
separated by a surface step, a hairline and a shadow, never one alone. A new
surface picks a rung, not a color; canvas is never pure black, ink never pure
white. Values are in `theme.css`.

| Token | Use | Pairing |
| --- | --- | --- |
| `--background` | Page, fields, bars over the page | none |
| `--card` | `Surface`, sidebar | `border` |
| `--popover` | Menus, popovers, dialogs, sheets | `border` + `shadow-floating` / `shadow-overlay` |
| `--muted` | Count chips, tracks and selected washes | `border` when it is a chip |
| `--row-hover`, `--row-pressed` | The one wash of every row, editable value and option card under the pointer (`list-row`, `hover:bg-row-hover`) | none |

`styles/surface-ladder.test.ts` fails when a rung stops stepping in its theme's
direction, when `--foreground` or `--muted-foreground` drops under 4.5:1 on a
surface, or `--input` under 3:1.

### Shared details

- **Scroll regions.** Chrome (top bar, sidebar, toolbars) never scrolls with the
  page. A workspace screen is `h-dvh overflow-hidden` and only the panes with
  content scroll (`relative min-h-0 overflow-y-auto`), each on its own; the design-system
  docs do this from `lg` up.
  `relative` keeps `sr-only` text inside the pane; without it the document grows and
  scrolls past the panes.
- **Title rows** align icons and counters to the cap height (`heading-row`);
  a title with a `CountChip` is a `heading-pair`, which centres the digits on the
  title's lowercase letters at every title size (`globals.css`), never on its baseline. Section icons sit in the title row, and an
  icon alone never creates a header.
- **Buttons.** Anything that looks like a button is a `Button`/`IconButton`; a
  row, cell or card that is also an action uses `PlainButton`.
- **Single-answer choices.** `RadioGroup` + `RadioOption` (plain, inline, or
  `card` tiles when each answer carries a consequence, `size="lg"` with an icon in
  guided steps), `ChoiceRow` inside form
  rows, `SegmentedControl` (a native radio group, not tabs) for 2–4 options that
  switch representation.
- **Big numbers.** Dashboards use `KpiStrip`; a numeral inside a section is
  `type-figure`.
- **Selected.** Where you are is `bg-accent`; a chosen card is `chosenCard`
  (`ui/field-styles.ts`); a short choice is a `SegmentedControl`. Never a colored left stripe. Placeholders use `Skeleton`, never `animate-pulse` blocks.

## Motion and system preferences

Durations and easings are tokens ([`ui-standard.md` §5](./ui-standard.md#5-motion)).
The system preferences are handled globally, in `globals.css` and `theme.css`:

- `prefers-reduced-motion: reduce` leaves transitions only colour, opacity and
  shadow, so overlays fade and nothing changes place, and a primitive needs no
  `motion-reduce:` variant. A spinner stays visible and fades instead of turning.
- Tab panels and pages do not animate: the content is there when it is asked for.
- `prefers-contrast: more` darkens `--border` and `--muted-foreground` and
  makes `--ring` the full foreground color, in both themes.
- `prefers-reduced-transparency: reduce` makes blurred or translucent surfaces
  (public top bar, notification trigger) opaque. The dimming scrim
  behind modals is not a surface and stays. Side panels are opaque like
  dialogs: page text and hairlines showing through a panel read as its own.
- **Route changes are instant.** Never wrap a route in React's
  `<ViewTransition>`: React holds the new page's effects, and so its requests,
  until the animation finishes, and a transition that stalls leaves the page on
  its skeleton. `e2e/browser/app-shell.spec.ts` covers it.
  The auth cards are the one exception, with the browser's own API
  (`handOverCard`): sign-in, create account and its steps share their fields, which
  travel to their new place while the new page already runs.
- **No flash between pages.** A list already seen paints at once and
  revalidates in the background (`apps/web/README.md` § Browser server state);
  skeletons appear only for a first, uncached read, after 300 ms
  (`.loading-delayed`), with the real geometry ([Page layout](#page-layout)).
  Shared title or tab bars (Home) live in a route-group `layout.tsx` and stay
  mounted; loading fallbacks never replace shared chrome. Sidebar links and rows
  prefetch on hover and focus, and sidebar links warm the list cache
  (`lib/list-resources.ts`).

- Tooltips open after 500 ms (instantly for an adjacent one) and on keyboard
  focus, through the shared `TooltipProvider`; do not set a shorter delay per
  provider.

## Web button standard

Which button, where it goes, what it says and the do/don't cases are in
`/design-system` (`pnpm design-system button`). This section is only how it is built.

`components/ui/button.tsx` and `styles/buttons.css` own action appearance and
interaction; `theme.css` owns the `--button-*` state tokens. `Button`,
`IconButton`, `SubmitButton`, dialog header actions and `buttonVariants()` share
this contract; `/design-system` shows every variant, state and size
(`data-preview-state` is for those specimens only).

| Variant | Purpose | Default appearance |
| --- | --- | --- |
| `default` | One primary action per scope | Ink/cream in light mode; blue/dark text in dark mode; slight shadow |
| `outline` | Supporting action alongside the primary | Canvas surface and a solid, contrasting outline |
| `ghost` | Toolbar, overflow, and low-emphasis action | Transparent surface; text/icon remains visible |
| `warning` | Confirm something that affects others or a live event and can be undone (pause a room, alert every pass) | Brand yellow, ink text, same in both themes |
| `destructive` | Confirm a destructive operation | Semantic danger fill; keep `AlertModal` for confirmation |
| `link` | Text action inside text or a form; navigation uses `LinkButton` | Semantic primary text; underline on interaction |

- Hover only applies inside `(hover: hover) and (pointer: fine)` and is never
  required to discover an action. Pressed is darker than hover in both themes.
- On, chosen or open is `aria-pressed`, `aria-checked` or `aria-expanded` on an
  `outline` or `ghost` button, which draws it. Never swap the variant: a primary
  look means the main action, not the current choice.
- Focus is `focus-outline` on actions, `focus-inset` on rows and `focusRing` on
  fields (`globals.css`, `ui/field-styles.ts`), and links get the outer line from the base
  layer. `check:patterns` rejects any other. Never red.
- Reduced motion removes transitions and press scaling. Drag handles opt out of
  press scaling with `button-static`.

The family has one page per member, listed under Button in `/design-system`:

- `LinkButton` and `LinkIconButton` go somewhere; `Button` and `IconButton` act.
  App routes use the router. Files the API serves, other sites and `#` anchors
  are native links, decided from `href`. `newTab` draws the icon after the text
  and announces the new tab.
- `SplitButton` runs the usual action and keeps variations of that same action
  behind the arrow. Without `menu` it is a plain button.

Use `loading` on the action performing a request; a neighboring Cancel or menu
trigger is merely disabled while that request runs. `SubmitButton` maps its
existing `pending` prop into this same primitive; do not hand-code a spinner in
another action. Keep labels specific to the action rather than replacing them
with generic “Loading”. Icon-only actions use `IconButton` with a localized
`label`; loading replaces the glyph without changing the accessible name.

Native composite controls (row disclosures, sort headings, picker options) use
`button-interaction`; editable cells use `cell-control` (`styles/cells.css`). Official Apple/Google Wallet artwork
stays intact, never a generic pill button.

A whole list row that navigates (a challenge, person, company, repository or
activity in an open section) uses `list-row` on the row and `row-target` on its
link or button. The row paints hover, pressed and focus over exactly its own box,
so they meet both ends of its hairline, and the target covers the row: any other
control in it sits above and keeps its own click, and so does a photo that
enlarges (`UserAvatar` with `enlarge="nested"`). Text, controls and folded
content share the inset `--row-inset`, the same as a table cell. Never give a row
a negative margin, and round it (`rounded-control`) only where it has no hairline.
`PageRow`, `MobileRow`, `MobileLinkRow` and `CollapsibleTrigger` already draw it.
`e2e/browser/row-hover.spec.ts` measures it. The wash is a foreground tint,
so it shows on plain pages and over tinted or image heroes alike. Rows leading
to another page add a trailing `ArrowRight` that nudges on hover. Do not use a
ghost `Button` with zero padding for this; its wash hugs the text.

```tsx
<Button loading={saving} disabled={!hasChanges} onClick={save}>
  {t("save")}
</Button>
<SubmitButton pending={form.formState.isSubmitting}>{t("save")}</SubmitButton>
<IconButton label={t("remove")} variant="ghost" loading={removing}>
  <TrashIcon aria-hidden="true" />
</IconButton>
<LinkButton variant="outline" href="/schedule">{t("schedule")}</LinkButton>
<SplitButton onClick={openExport} menuLabel={t("otherExports")} menu={otherExports}>
  {t("export")}
</SplitButton>
```

## List filter standard

Use `components/common/filter-menu.tsx` (`FilterMenu`) for management toolbars
with several categorical filters. Users, review history and the schedule use
this shared control instead of one dropdown per property. Keep text search
separate, and keep filtering, persistence and API parameters owned by the page.
Every text search uses `normalizeSearchText` on both query and matched text;
server substring searches use parameterized `unaccent(column) ILIKE unaccent($n)`.

- One **Filters** button opens the category menu; desktop categories open
  adjacent submenus. Below 768px, options replace the category list in the
  same panel, with a **Back** action and focus moved into the new panel.
- Single-choice filters declare a `resetValue` and use radio items. Multiple
  choices use checkboxes and keep the menu open while selecting; every option
  shows its box, checked or not.
- Options mirror the values the list actually displays (same labels, same
  status `tone` dot), never synthetic buckets that overlap each other. Offer
  only values present in the data (plus any already selected), and give each a
  `count` of the rows it would match under the other active categories.
- Categories combine with AND; options inside one category combine with OR.
- Show selected values as removable chips next to the button. Removing a chip
  clears only that value and returns focus to the trigger. The trigger count
  represents selected values; **Clear filters** resets all categories.
  A multiple-choice category row names its value when one is selected (a count
  otherwise), and its panel starts with **Clear** to reset just that category.
  A list's status dropdown, if it has one, is a `FilterMenu` category too, not a
  standalone `Select` (Invitations).
- Use localized category/option labels, Phosphor category icons, and the shared
  shadcn dropdown, button and semantic theme tokens. Menus support keyboard
  navigation and scroll when options exceed the available space.

Form fields still use their appropriate `Select` or searchable entity picker.

## Web icon standard

Which icon means what, and when to fill it, is in `/design-system`, Icons. This
section covers imports and sizes in code.

Use [Phosphor](https://github.com/phosphor-icons/react) via `@phosphor-icons/react`
for navigation, actions, statuses and shadcn primitives. `components.json` sets
`iconLibrary: phosphor` for future generated components. Use native `*Icon` names
and Phosphor's `Icon` type (aliased as `PhosphorIcon` where needed).

Import individual icons from `@phosphor-icons/react/dist/csr/<Name>` inside
client modules and `@phosphor-icons/react/dist/ssr/<Name>` in server-compatible
modules. These direct imports avoid compiling the entire catalog in Next.js.
Server variants do not read React context; their default weight is `regular`.
Client defaults live in `components/providers.tsx`'s `IconContext`: `regular`,
24 px, `currentColor`. Keep existing `size-*` utilities for contextual sizing:
usually 16 px in controls/navigation, 14 px beside compact metadata, 20–24 px
for prominent states. Icons beside a text label or inside a
`Button`/`IconButton` of default size or larger are 16 px (`size-4`, the button default);
14 px is only for icons beside `text-xs` metadata and 12 px only inside `xs` and
`icon-xs` controls, status labels (which size their own `icon`) and sort arrows. Use `weight="fill"` for selected dots; preserve `animate-spin`
on `SpinnerGapIcon`. Use `weight`, not Lucide's `strokeWidth`, to change the style.

An icon must help identify an action, state, content type or real identity.
Remove symbols that only decorate a form or repeat an obvious heading; never
leave an isolated symbol above fields. Visual navigation cues may accompany
labels when they help recognition. Hiding a symbol from assistive technology
does not justify displaying it: `aria-hidden` prevents duplicate announcements
for useful icons whose meaning is already expressed in nearby text. Give
icon-only controls localized accessible labels. Icons inherit semantic text
colors. Activity registry icon
keys remain stable and map to Phosphor components in `schedule-model.ts`.

## Shell, navigation and page header

Canvas, sidebar geometry, grouping and title position are in
[`ui-standard.md` §1](./ui-standard.md#1-seven-page-templates); destinations and
capability gates in [`navigation.md`](./navigation.md).

- **One canvas.** `SidebarProvider` and `SidebarInset` use the shell tone and the
  content has no border, shadow or radius: never a second card beside the
  sidebar, no global workspace bar.
- **Shell notices** (`ShellBanner`) are an `Alert` on the page gutters, never
  full-bleed bands. `ShellNotice` shows one at a time: email to verify, closed
  edition, then setup to finish.
- **Sibling views keep their geometry**: same content width and header tracks,
  with a reserved scrollbar gutter.
- **Phones.** The sidebar control shares the title's top band; `PageHeader`
  reserves room for it in the title row only, and `state`, `meta` and
  `description` take the whole width under it. Pass the same `primaryAction` and
  `secondaryActions` as on a desktop: the header compacts them itself, so no page
  builds a phone version. A control that filters or scopes the content moves from
  the header to the page (`StatisticsScopeMenu`), and a third action to its menu.

### Sidebar

- The brand anchors the header and is not a second sidebar toggle. Personal
  destinations come first, then one divider, then capability workspaces.
- A folded group animates height and opacity (faster closing; not under reduced
  motion) and is remembered per account
  (`hackos-sidebar-collapsed:<userId>`). Phones and the icon rail never fold, and
  every destination stays reachable there.
- A longer page title gets a short `navTitle`. Route overlaps select the deepest
  matching leaf, and a page without an entry of its own is listed in the
  `activePaths` of the one it belongs to (`nav.test.ts` walks every route). Hrefs
  are stable: don't move routes for IA reasons.
- The footer holds identity (`UserAvatar`, or the deterministic mascot) and the
  appearance control; the account menu holds Profile, language and Sign out. On
  the icon rail the account action stays a labeled control.

### Page header

`PageHeader` anatomy: the way back (`context`) → optional `leading` (avatar or
logo on records) → title with optional `count` → its status (`state`),
16 px after the last word → `meta` on the line under it, level with the title's
start → actions. `state` holds only a status; `titleControl` is for a control that
scopes the page, such as the judging room selector. Record pages use this same header, never
a hand-rolled one.

- **The way back is one `BackLink`** in `context`: an arrow named after its
  target. It returns to the known in-app origin, cross-links included, with
  search, filters, page and scroll intact; a direct visit uses the canonical
  parent. No hand-rolled arrows or "Back to…" buttons. Tab changes inside a
  record use `replace`, so Back leaves the record at once.
- **Descriptions are exceptional**: a policy, risk, consequence or unfamiliar
  state only.
- **Page-wide settings** sit in one gear menu before the primary action, shown
  only to people who can change something. Page instructions are Markdown above
  the content, collapsible per account.
- Where title, sibling navigation and actions don't fit, `PageHeader` moves the
  navigation to its own row.
- Destructive styling appears only on the destructive action and its
  confirmation. A disabled transactional action shows its blocking reason next
  to it (`aria-describedby`).

## Public surfaces: one top bar

Every surface a signed-out visitor can open (landing, schedule, gallery,
challenge pages, terms/privacy, certificate verification, company-tag
landing, sign-in/sign-up flows) shares one `PublicTopBar`
(`components/layout/public-top-bar.tsx`). Do not hand-roll a `<header>`.

- **Sticky, at least 64 px, hairline bottom border.** The header wraps at narrow
  widths and enlarged text, and publishes its measured height for unobscured
  skip/section targets; a script that scrolls to a section calls
  `syncPublicHeaderHeight()` first, because the observer behind that value
  runs a frame late. `sticky top-0` with a blurred
  `background` wash so content scrolls beneath it; it never hides on scroll.
  Pages that own the viewport (certificate PDF) keep it as a fixed row.
- **Wordmark leading, controls trailing.** `Brand` at the default size, always
  linking home; then language, theme and one session button — "Log in" when
  signed out (returning to the current page; outline on the landing, whose primary
  action is its own), "Go to app" when signed in.
  Sign-in/sign-up screens and the company-tag landing pass `access={false}`.
  Inner width `max-w-7xl`, 16/24 px gutter, aligned with the app content
  canvas, regardless of how narrow the page body is.
- **Language and theme are ghost controls.** Language is a globe + code menu
  (radio list of names), theme an icon menu; both sit after the session button
  with 8/12 px gaps. A language field inside a form (signup, invite claim) drives
  the page language too. The first Tab stop is a "Skip to content" link targeting the
  page's `main#main-content`.
- **One footer.** `PublicFooter` (legal links, same container as the bar) closes
  landing, legal and auth pages; do not inline another.
- **Branding only.** The bar carries the product, never the page: no event
  name, page title, back button or breadcrumb. Titles, the event name and
  navigation live in the page content under it, with a single `h1`.
- **One route per destination.** A page that exists in the app (schedule at
  `/timetable`, gallery, challenges) is the same route for everyone. Signed-in
  viewers get the app shell with the sidebar; signed-out viewers get this bar
  and the same content without personal-area navigation
  (`PublicContentShell`). Never fork a public copy of an app page.

## Page layout

Containers are defined in [`ui-standard.md` §3](./ui-standard.md#3-components):
choose layout and spacing first, and add a box only for a bounded unit. Public
marketing surfaces may use more whitespace but keep the same radius and color
tokens; auth screens use `AuthCard`.

The shell supplies horizontal margins (16 px, 32 px from `md`) and top clearance
(12 px, 24 px from `md`). `PageLayout` puts `--page-section-gap` around each
`PageSection` and `--space-within-section` between the rest, such as the filters
and their table. A wrapper that stacks sections uses `--page-section-gap`, side by
side columns `--column-gap`, and forms, panels and dialogs `--space-within-section`. Don't add a second inset wrapper around a `PageLayout` or
override its width by eye, and check a table's last column is visible at normal
desktop widths.

Align label and control tracks, not the bottom of helper text: multi-column field
grids use start alignment (`grid items-start`). A single-line control is never
paired in a row with a `Textarea`. Field grids follow the column's width with
container queries (`@container`, `@xl:`), not viewport breakpoints.

### Side-by-side columns share one baseline (hard rule)

Whenever sections, cards or panels sit beside each other (a page's main and
side columns, a two-column grid, a list next to its detail), their headings,
heading rules (hairlines), box edges and first rows start at the same height in
**every state**: with and without a heading action, loading, empty, failed
(an error box replaces the rows, not the heading) and at every width where the
columns are side by side. A heading's height never depends on what it holds:
`PageSection` fixes it inside the rule, so an action button cannot push one
column's hairline down. Form fields side by side follow the same rule: a
field's hint grows only its own cell, and `FormItem` packs its label,
control and message to the top so a taller neighbour never pushes them apart. A
one-line `FieldError` takes the gap already under its field, and in a form row the
hint's place, so a form or dialog keeps its height when a field fails
(`e2e/browser/form-blur-validation.spec.ts`). Check a new side-by-side composition by measuring the
rules in a running browser, in each state, and keep a Playwright check
(`e2e/browser/company-section-alignment.spec.ts` and the password fields in
`e2e/browser/settings-layout.spec.ts` are the models).

### Stable page height and single frames (hard rule)

The page never resizes by itself after first paint; only a user action may
change its height.

- **Late arrivals reserve their room.** Anything that resolves after the
  surrounding content (a second fetch, a status line, a header action, a
  stale-data or error notice, a count) renders its slot from the first frame:
  a skeleton or disabled control in the real geometry, `min-h-*` on an empty
  live region (`SaveStatus` keeps `min-h-4`), or a position that is out of
  flow. Never mount it in normal flow above content that is already visible.
- **Skeletons match what they replace**: same row height (including two-line
  rows), same count of rows and sections, same toolbar and pager. A bare
  `Spinner` stands in for content only inside a control, a `SaveStatus` or an
  auth/shell screen before the shell exists; never for a page, a tab, a panel
  or a list. Placeholders come from `components/common/skeletons.tsx`:
  `SkeletonRegion` (the one "loading" announcement and the 300 ms fade-in),
  `SkeletonSection`, `SkeletonRows` (`meta`, `compact`, `trailing`, `framed`),
  `SkeletonProperties`, `SkeletonForm`, `SkeletonToolbar`, `SkeletonKpiStrip`,
  `SkeletonChartPanel`, `SkeletonCardGrid`, `SkeletonIdentity`, `SkeletonTile`,
  `SkeletonCell`, `SkeletonInline`, and the whole-page `SkeletonPageHeader`,
  `SkeletonPage` and `SkeletonRecord` (`SkeletonQrCode` lives in `qr-code.tsx`).
  Each box takes its height from a constant the real component exports
  (`ROW_CLASS`, `PROPERTY_ROW`, `ROW_CELL`, `KPI_*`, `CHART_TITLE_ROW`,
  `CHART_PLOT_HEIGHT`, `TOOLBAR_SEARCH`, `GALLERY_GRID`, `QR_SIZE`), so they
  cannot drift; a new primitive exports its constant the same way and gets a
  parity test. `check:patterns` rejects `<Skeleton className="h-<n>">` outside
  `skeletons.tsx`. A page that knows its title renders the real `PageHeader`
  and skeletons only the body; `SkeletonPage` is for routes that do not know
  it yet. A workspace screen keeps its header and chrome and skeletons the
  body. `DataTable` takes `skeletonMeta` when its rows have a `ROW_META` line.
- **One frame, fixed shape.** Media keeps one aspect ratio (`aspect-video`,
  `aspect-[4/3]`); never resize a frame to the loaded image. Reloading after a
  save keeps the form and scroll in place (`load(false)`); only the first
  load replaces the page.
- **A background failure is not a layout event.** An error that arrives
  without user action is reported where it does not move content (toast, or a
  slot reserved for it), not inserted above the page.
- **One boundary between neighbours (hard rule).** Two adjacent elements share
  one hairline: a `divide-y` list or a last row inside a frame does not also
  carry `border-b`, and a section's `border-t` does not stack on the previous
  section's `border-b`.
- **Box inside a box (advice).** Prefer spacing and one hairline to a second
  frame, for example a disclosure inside a card open with a top hairline.
  A nested box is fine when it marks an independent or selectable object (a
  preview, a code sample, a chosen option) and removing it would lose that.

## Overlays

Sizes and the basic choice are in
[`ui-standard.md` §3](./ui-standard.md#3-components). Decide *whether* something
is a dialog before deciding which.

### Is it a dialog at all?

A dialog steals focus, hides the page, can't be linked or resumed and has no
room to grow. Stop at the first match:

| The content is | Use | Not |
| --- | --- | --- |
| A record's own detail: several sections, something to link to or return to | A **route** (or a detail pane beside the list) | A `Modal`, however big |
| Secondary detail that belongs with a section | Inline disclosure (`Collapsible` / `Accordion`) | A dialog opened from a row |
| Another view of the same subject | `UnderlineNav` | A dialog per view |
| Editing a record with the list kept visible | `SidePanelEditor` | A scrolling modal |
| One short decision or small form | `Modal` / `AlertModal` | A route for a two-field form |

A dialog that scrolls on a laptop, or holds its own tabs, list and form, should
be a route. Never put a table, live list or a record's primary content in one.
Live meal and activity statistics are routes
(`/logistics/stats/{meals,activities}/:id`).

**One overlay at a time.** A `Modal` or `AlertModal` never opens from another
overlay, even when its JSX sits beside the panel's. A confirmation started there
is an `InlineConfirm` in that surface, next to its object, with Cancel focused,
Escape cancelling it first and focus returning to what opened it. In a side panel it takes the footer's cell
(`variant="bar"`, `active`); in the review dialog it floats over the top of the
body and disables Decide. It is a neutral box, and a failed action keeps it
open. `components/common/modal-nesting.test.ts` enforces this; its baseline only
shrinks. The one exception is the translation review (H50), a `Modal` that opens
over the form being written because its result goes back into that form.

**Reversible actions undo, they do not confirm** ([`ui-standard.md`
§4](./ui-standard.md#4-action-intention)). Undo uses
`toast.success(message, { undo: () => … })`, which adds the label, the shortcut and
the time every Undo stays. It names the consequence, goes through the same checks, and shows its error if it fails.
Never offer an Undo the API can't honour.

### Geometry and dismissal

- Dialogs and panels use `bg-popover` over `bg-scrim` at `z-overlay`, no blur.
  Place them with insets, never a resting `transform`.
- Modal height is capped at `100dvh - 32px`, width at the viewport minus 32 px;
  only the body scrolls. Side panels keep a 12 px desktop inset and take the full
  viewport below `sm`, respecting the bottom safe area. Header controls wrap
  rather than cover the title. A short editor sets `fitContent`, so the panel
  ends with its footer.
- Modal `lg` and `xl` are only for the translation review and the specialized
  review tools under Maintained exceptions: wanting more than `md` means a `SidePanelEditor` or a route.
- The CV viewer is a read-only document view, up to 1152 px wide, full screen
  below `sm`.
- Footer actions read Cancel, then the confirming action, at every width
  (stacked in that order on phones).
- Outside click, Escape, X and Cancel dismiss through the same handler and
  restore focus to the trigger, or to the next row, then the page, when the trigger is
  gone. With unsaved text an outside click does nothing. A backdrop click on a confirmation is Cancel. A
  pending mutation can't be dismissed or submitted twice, a failed save doesn't
  close, and a dirty editor keeps its input or uses the discard guard.

### Which component

| Job | Use | Not |
| --- | --- | --- |
| Failed load or submit, in place | `ContextualError` (+ retry) | A toast alone |
| Notice about the surrounding content | `Alert` (`destructive`, `warning`, `success`) with `title`, `action` and `onDismiss`; `role="status"` when not urgent | Hand-rolled tinted boxes |
| Completed action | Toast (Sileo) | A modal |
| Adjacent actions | `ActionGroup` | Per-page flex wrappers |
| Searchable or multi-select inside an overlay | `MultiSelect`, `DirectoryPicker`, `UserPicker`, `EntityCombobox` | A hand-rolled `absolute` list, which the scroller cuts |
| One row from a table-backed set | `UserPicker` (server search) or `EntityCombobox` (already fetched) | A `Select` listing every row |
| Same-shaped objects to drill into | `PageRow`, `DataTable` `renderMobileRow` | A horizontally scrolling table |
| Application-template fields | `TemplateFieldControl`, for applicants and reviewers | A second renderer |
| Permission gate | `useCan(cap)` | Checking `me.role` |

## Lists that open (select, menu, combobox)

A list belongs to the window, not to the panel that holds its trigger. It may
extend past a dialog's edges; it is never squeezed, cut or given its own tiny
scroll because the dialog is short.

- Use `Select`, `DropdownMenu`, `Popover` or the shared pickers. Never position a
  list by hand (`absolute` + `z-50`).
- Every trigger that opens a list of options (`Select`, `MultiSelect`,
  `EntityCombobox`, `UserPicker` and the other pickers) draws the same field: input
  border and shadow, `h-control`, 12 px inset and one down caret. It is a
  `SelectTrigger` or a `FieldTrigger` (`components/ui/field-trigger.tsx`), never
  a `Button`: a field has no hover fill and does not shrink when pressed. A field
  wrapping a `Select` uses `grid content-start gap-2` (as `FormItem` does), not
  `space-y-*`, which adds a gap after the trigger for Radix's hidden native select.
- The overlay only provides the focus and scroll-lock scope (the portal
  container). Never pass it as `collisionBoundary`.
- The primitives keep every floating layer `WINDOW_MARGIN` (`components/ui/surface.tsx`)
  from the window edge; callers do not pass `collisionPadding`.
- A panel that hosts lists is `overflow-visible`; its body scrolls, the panel
  does not. Center or dock a panel with insets (`inset-0 m-auto`, unequal
  `left`/`right`), never a resting `transform`: a transform makes the panel the
  containing block of its lists.
- Every floating list opens 4 px below its field, or above when there is no room
  below, and never covers it. It is as wide as the field: a long option wraps
  instead of widening it. Only a field narrower than 16rem opens a wider list.
- `ComboboxShell` is the reference look, and `listField` (`ui/field-styles.ts`),
  `optionRow`, `OptionBox` and `listSearch` (`ui/option-row.tsx`) hold it. An open
  field keeps the `--ring` border, and its options' text sits under its value.
- A `Select` inside a row that already has its frame (`FieldRow`) takes `bare`:
  text until pointed at, focused or open, then `--row-hover`. Never remove the
  frame with classes on `SelectTrigger`. A table cell draws its own box
  (`cell-control`) and its list starts at the cell's edge.
- `MultiSelect` keeps `h-control` with any number of values: they stay on one line
  that scrolls sideways and fades at the edge.
- A list opens on the current value, so Enter right after opening changes nothing.
  `ComboboxShell` takes it as `current` (the `value` of its `ComboboxItem`). A picker
  that caps its list or searches a server also lists the current value when the
  first page lacks it. A search highlights its first match. `MultiSelect` has no
  single current value and opens on its first option.
- An icon-only trigger is an `IconButton` with a menu, not a `Select`.
- Lists, menus and popovers share one surface and motion (`floatingLayer` in
  `components/ui/surface.tsx`): it is there at once and fades out.
- Options share one row (`components/ui/option-row.tsx`). A single choice marks
  the current option with a check at the end; a multiple choice puts a box
  before every option.
- A list is capped by the window (Radix's `available-height` and
  `available-width`), and long option names wrap.
- A value that reads as plain text until it is opened (`PropertyList`) has no
  field frame to anchor the list to, so its list is `attached`: trigger and list
  share the record's surface (`--background`, the same as an open text value),
  one border, the 32 px rows and the value's text edge, without a gap, above or
  below. The highlighted option uses `--muted`, and a multiple choice of seven
  options or fewer shows no search field. Framed fields keep the floating list.
- Verify in a real browser at 390 px and desktop, from the **shortest** dialog
  that uses the control, with a long option name
  (`e2e/browser/overlay-lists.spec.ts`). jsdom has no layout and cannot see this.

## Tables and lists

Row behavior, cells, columns, sorting, row actions, selection, paging and
in-place editing are in [`ui-standard.md` §3](./ui-standard.md#3-components).

### Rooms, the reference table

`components/queue/rooms-table.tsx` (on `/queue/rooms`) is the reference for how a
table looks. A T1s page (workspace width, create action in the header, no search)
holding an open `DataTable`: hairlines, no frame, no controls in cells; the name
in medium weight, supporting columns as text (location muted), state as an
icon and word in a narrow column; rows by name, counting its numbers (2.4, 2.10); `hideConstantColumns`; the row opens the side
panel; Delete sits in `⋯`; phones get a `MobileRow` with the same facts.

Editable and larger tables keep that look. One export button per view; search,
filters and create share one toolbar row; when the container gets tight, hide
the least useful column before scrolling. The programme sheet keeps its own
frame, sticky header and frozen columns. Totals close a table in one row under a
heavier rule (`TOTALS_ROW`), never in the header.

### Behavior

- No two columns share a header, or sorting is ambiguous (#299).
- Shift+click on a heading adds (or flips, removes) a tiebreaker. With several
  keys each sorted heading shows its priority and a tooltip explains Shift+click;
  `aria-sort` stays on the primary key.
- `DataTable` switches to `renderMobileRow` when its **container** is under
  48 rem, adding a sort menu and direction toggle that share the persisted
  sort. A fixed-layout table keeps a minimum width (14 rem per unsized column, 9
  per percentage column) and scrolls instead of collapsing a flexible column.
  Size status columns for their longest translation.
- Grouped sibling tables declare column widths so they line up.
- Overflowing free text shows in full on hover, and on focus of the row's link or
  of the cell; a press shows it only where rows open nothing. Wrap or clamp
  where the column allows it.
- User tables lead the name with a small decorative `UserAvatar`.
- Bulk actions state the set they affect; partial batch failures leave a durable
  result panel (rows and reasons), not only a toast.
- A `DataTable` with `editable` columns or a `grid` navigates like a
  spreadsheet: arrows move, Tab/Enter commit and move, Escape reverts; checkbox
  and row actions are cells too. While editing, horizontal arrows belong to the
  caret, and finishing returns focus to the cell. A cell that can't be edited now
  renders as text and leaves the navigation order.
- Where order carries meaning (a run-of-show), a "+" on the hairline between two
  rows inserts a draft that inherits the slot's start and end. Every mouse
  gesture keeps a keyboard equivalent.
- A long table that grows by creating keeps that action reachable (a sticky
  button over its bottom corner, with padding so it never covers rows); a table
  that scrolls sideways uses `.table-scroll-cue`.

## Forms and saving

- Labels stay visible; placeholders hold examples, never instructions.
- On blur, check only the format of what was typed, including telephone numbers and compound pickers, and do not interrupt the initial typing. Required and empty errors appear on submit, which validates the full form and focuses the first invalid control.
- Errors appear next to the field and are announced. The browser never validates:
  every `<form>` has `noValidate`.
- A required field is marked with `required` on its `Label`, `FormLabel` or
  `FieldRow`; required is what the zod or API schema refuses. Optional ones say
  nothing. In an `AuthCard` one CSS rule in `globals.css` hides the marks while
  every visible field is required. `pnpm check:forms` guards both.
- Uncommon or technical settings go behind progressive disclosure ("More
  options"); internal keys are generated from the primary label, never asked
  for.
- Long forms keep persistent save state (saved / unsaved / saving / conflict /
  offline) and sticky actions.
- Put a live preview beside configuration whenever the user is shaping a
  visible artifact (Wallet pass, TV mode, application form).
- An optional date/time whose absence has behavioral meaning ("opens
  immediately", "never closes", "no end date") gets an explicit checkbox
  (`DateTimeInput`'s `nullOption`) that states the meaning in its label —
  never a hint telling the user to "leave it blank" or "clear it" to get that
  behavior. The input keeps a min-width floor so the native date/time text
  never clips inside a narrow grid or flex slot.

### Persistent actions and save feedback

| Situation | Action placement / feedback |
| --- | --- |
| Short form fully visible with its submit action | Normal-flow footer. No floating bar needed. |
| Long page editor/settings category | Sticky footer inside the owning form (`.form-action-footer` around `FormActions`), opaque surface and top hairline. Save and persistent `SaveStatus` travel together. Respect safe areas and allow focused final fields to scroll clear. |
| Side editor / fixed operational pane | Fixed footer outside the scrolling body; no nested sticky bar. |
| Long, frequently extended operational table | Keep its existing compact trailing sticky create action (Schedule/Rooms). Do not add a floating create button to every short/paginated catalog. |
| Immediate cell edit / autosave | Show saving/saved/error at the cell or its shared scope, not a page-level claim that unrelated data is saved. |

The first-visit cookie notice floats over the viewport, so it publishes its
footprint as `--cookie-notice-inset` on `<html>`. The page reserves that space
(`body` bottom padding), and anything sticky or floating at the bottom edge
adds it to its offset (`.form-action-footer`, Schedule's create button), so a
primary action is never hidden behind the notice at any width (#1179).

`FormActions` and `DraftSubmitBar` render one `ActionGroup`: Save, the secondary
actions, then the scope's save status, in that DOM order, so focus follows what
is seen when the group wraps. Which edge a group sits on is decided in
`/design-system?view=button#position`. The button owns the pending spinner; the adjacent state text
does not duplicate it. Autosave without a button keeps its own indicator.
This is the shared action-bar anatomy, not a per-page choice.
A bar that stays over the form is one button high on a phone (#1868). Where its
texts do not fit beside the buttons, `DraftSubmitBar` and the judging form keep
them for screen readers only, by the width of the bar (`@container`) and not of
the window. `e2e/browser/phone-action-bars.spec.ts` checks it in the three languages.
Nothing is shown until the first change, also when a saved draft is reopened: a
"Saved" nobody caused reads as a claim about work not yet done. A real edit becomes
unsaved; request start becomes saving; only a successful response becomes saved.
`useSaveMade` owns this rule for `SaveStatus` and the judging form, and the
live region stays mounted while empty so later states are announced. Failure retains the
input and says why inline (`ContextualSaveBar` takes the reason from
`useSaveError`). Never show saved merely
because the button was clicked. A category's sections share one form,
transaction and dirty guard; independently saved resources retain their own
owner. Do not attach an independent save button to each cosmetic subsection.
Unsaved navigation uses the established guard. Conflict/offline feedback may
only claim these states when the underlying save flow detects them; it must
explain the available retry/reload path, never silently overwrite another edit.

## Empty, error and status

The `EmptyState` and `PageState` contract is in
[`ui-standard.md` §3](./ui-standard.md#3-components).

- A failed region keeps its error and retry in that region; toasts are never
  the only channel for a critical failure.
- Sticky and opaque bars (live bar, sticky save footer, frozen columns, schedule
  headers) are filled with the shell canvas, never the card fill, so no white
  band shows under them.
- The page header stays at the top of the app (`useStickyTop`,
  `components/common/sticky-top.tsx`) and publishes its measured height. Anything
  else that sticks to the top there starts at `--sticky-top-offset`
  (`styles/surfaces.css`), which is 0 where the header does not stay; at `top-0` it
  would end up under it. Over a `HeroBackdrop` the bar is a
  blurred wash that fills the window, passes under the sidebar and fades out at the bottom (an
  `absolute` layer wider than the window: never `fixed` inside a sticky bar). A header
  that also holds the record's own data passes `stays={false}`.
- An empty state adds an action only when the page has no other way out (#299).
- `EmptyState` takes no icon and no tinted container: it shows one `EmptyArt` doodle (original
  hand-drawn line art; the mascot drawings only through `brand-artwork.ts`) centred in the page, section,
  column or panel that holds it, smaller inside sections and overlays. The kinds are those of `EMILIA_ART`
  (`packages/shared/src/mascot-art.ts`), one set for the web and the app: add a drawing there, never a web-only one.
  `lost` is for a missing page or record only and `unplugged` for what could not load, which takes turns with `robotConfused` and `rack`;
  `StateColumn` and `LoadFailure` turn it into `noSignal` on a device without a connection (`useFailureArt`). A kind with several drawings
  takes turns on each appearance unless the screen pins one, as the judging desk with no rooms does with the map.
  Every mascot drawing plays one short story (get ready, act, settle), not a lone bob or pulse: `turn-*` classes in the markup, its keyframes in `styles/drawings.css`
  and the same motion in `mascot-motion.ts`; `mascot-motion.test.ts` fails on a still drawing.
  A wing only swings a little (7° at most) around the shoulder, the beak turns with the eyes, and the
  lines drawn around her stay while the story plays.
  A deployment without a mascot gets the generic line art of `empty-art.tsx` and `empty-icons.ts`. Each one is drawn
  with a 2.8 main line, and each closed shape casts a light shadow of its own outline and is listed live in the design-system page's Illustrations foundation. That page says
  which kind each situation takes; pick one before drawing a new one. Say what is actually the case ("No applicant has
  completed the form."), not that something "will appear here". A bordered
  drop destination in a builder is a target, not an empty state, and keeps its
  dashed outline. A section that is empty under its own heading (Home:
  challenges, sponsors) uses the small size, centred like the rest: never
  a drawing or a line of text at the left edge.
- `OutcomePanel` (`components/common/outcome-panel.tsx`) tells applicants how their place turned
  out, with one drawing each: `gift` for a place offered, `party` for one confirmed (H15), `queue`
  for the waitlist, `sad` for a rejection (H14), `goodbye` for a place they gave up, `inbox` for a
  draft not sent yet or returned for changes and `clock` for a confirmation that ran out. The screens that
  replace the whole app follow the mobile ones: `build` for maintenance, `goodbye` for an account being deleted. The party
  blower unrolls twice and rests; with reduced motion it is still.
- `Celebration` (`components/common/celebration.tsx`) covers the screen for under four seconds
  right after a milestone, then fades out: `ship` for an application (H12) or a project (H20) just submitted, `party` (the default) for a place just confirmed (H15), before the onboarding opens. A click or key skips it,
  and reloading never brings it back. With reduced motion it only fades.
- Confirmation and error pages (sign-up, verify email, link expired, account
  deleted) lead with their heading; they do not stack an icon in a tinted circle
  above it. Circles are for avatars, initials, presence dots and timeline markers.
- **Capability-denied pages render `<AccessDenied ask={t("…")} />` and nothing
  else** (`components/common/access-denied.tsx`, issue #298). The heading is
  the same everywhere because the fact is the same everywhere; the only
  per-page string is the ask, which names the access to request ("Ask
  the organization for access to projects."). Never hand-roll a lock `EmptyState`, and
  never name a capability key in it. It is a rendering component, not a gate —
  the page keeps its own capability check and the API still enforces it.
- Non-capability empty states (no results, nothing yet, failed load) stay
  bespoke `EmptyState`s; `AccessDenied` is only for "you may not see this".

### Status and toasts

- A badge marks what needs attention. The expected state is plain text or
  nothing. A domain wrapper decides which of its states get a badge
  (`QueueStatusBadge`, `applicationStatusNeedsAction`).
- A count chip is for pending or hidden work, never a total of what is on screen.
- A `StatusBadge` has one marker: the tone's icon, or an `icon` in its place when
  another names the state better. Shape and colour both tell the state. In a page
  header it sits in a small tinted box, drawn by `PageHeader`; nowhere else does it
  have a border, background or capsule. Placement: `docs/design/ui-standard.md` §3.
- Static names, dates, preferences, roles, flags and quantities are text; filter
  chips are controls. When an action already names the state (**Discard
  draft**), show the action instead of a badge.
- Actions inside a row stop row navigation; hover never reveals the only route
  to an action.
- Toasts don't move focus. An error stays until it is closed. One with an action, or
  a long explanation, opens expanded and stays long enough to use; touch never needs hover. Actions are
  real Undo, Retry or a destination. An Undo for a workspace or side-panel change
  sits at `bottom-center`, clear of header and close controls. Critical failures,
  conflicts and partial results also stay inline.
- Headings identify the action, bodies the outcome. No per-page toast renderers.

## Builders and application review

A builder distinguishes ownership from presentation: one frame holds the
questions of a section, and each question is a row in it (drag handle, type icon,
name over type and requirement, `⋯`), never a card of its own. Every frame ends
with its own Add field, so a new question appears where it was asked for. Zones
outside a section show only while a question is dragged, in space that is already
there. Use the shared builder rows (`docs/web/components.md` § Sortable builders)
rather than a second drag interaction. The section title editor is its header,
with the handle beside it; never repeat it in a second title bar. A question opens
from its whole row,
while controls and drag handles retain their own interaction. Expanded editing
does not duplicate a disabled answer preview; the explicit Preview action
shows the applicant form. Respect reduced motion and keep input interactions separate from
the drag handle. Standalone questions can live before all sections or after a
section: `after_section_key` persists that anchor without assigning ownership.
It is mutually exclusive with `section_key`. Builder, preview, applicant form
and reviewer use the same ordering. A drop zone after a section clearly names
that outside position. Removing a section clears its ownership and anchors.

The reviewer file viewer uses the same dnd-kit sensors, handle, source-size
preview and reduced-motion drop feedback as the builders. Docking is a fixed
viewport interaction, so it does not scroll the page while crossing panes.
The adjacent modal previews its new position during drag; Escape restores the
committed position. Keep the viewer's empty state available.

Status filters allow multiple values. Within a status group, selections are
combined with OR; independent groups and the search query combine with AND.
No selected status means all statuses. Show removable filter chips and a clear
reset; do not silently replace one selection with another.

On narrow application lists, show one readable record row with identity, status
and relevant metadata instead of requiring a horizontal scroll through a single
record. Keep bulk selection separate from the button that opens the record.
Group related exports under one labeled menu; two identical download icons
without context are not an adequate mobile adaptation.

### Application review dialog

The review modal and file viewer are a maintained exception, not a default for
new detail workflows.

- Application review puts mobile candidate navigation beside Close. At 360 px
  and below, the name moves under that control row. Keep mobile names on one
  line with ellipsis, retaining the full accessible name. Truncated labels use
  normal text-box metrics so overflow clipping cannot cut descenders. Its action
  row reserves space for state, then fits authorized commands using their actual
  touch-target widths. Show commands directly when space permits; More actions contains
  only overflow, recalculated after resizing or permission changes. In a list
  toolbar narrower than 42 rem, Export is a square icon button that keeps its
  accessible name; wider toolbars show the label. The score row places the accessible Reviewed by
  you indicator beside the average and aligns permitted review access to the trailing edge on mobile.
  It scrolls on the modal's own surface, without a second sticky background or a
  bordered metadata box.
  Answer sections use headings, spacing and quiet separators rather than nested cards.

## Accessibility (web)

Cross-surface rules: [`design/README.md` §9](./README.md#9-accessibility).

- Landmarks: every page has exactly one `<main id="main-content" tabIndex={-1}>`,
  owned by its shell (`AppShell`, `PublicContentShell`, the public pages).
  `SidebarInset` and anything embedded in a shell are plain containers, never a
  second `main`. Both shells start with `SkipLink` (`skipToContent`), the first
  Tab stop, which moves focus to that main. The app sidebar is the
  `navigationPrimary` `nav`; the cookie notice is a labeled `aside`.
- Headings: one `h1` per destination and no skipped levels. A fixed workspace
  without room for a `PageHeader` (Judging) keeps a visually hidden `h1`; an
  open section that its tab already names (Profile) keeps a visually hidden
  `h2` so the `h3`s inside it stay in order.
- Tabs: the active trigger's panel is mounted in a `TabsContent`, so
  `aria-controls` resolves; render tab bodies inside it, not as siblings of
  `Tabs`. Table header cells always have a name — an action column gets a
  visually hidden `actionsColumn`.
- Focus after navigation: forward route changes move focus to the main
  (`RouteFocus`); Back/Forward keep their scroll position. Same-page heading
  targets accept programmatic focus, clear sticky chrome, and show a focus
  indicator; static headings stay out of the Tab sequence. In scrollable
  sidebar lists, keep the whole focus ring inside the row so overflow cannot
  clip it. Any other scroll container leaves at least 4px between its edge and a
  focusable control, cancelled by a matching negative margin (`-mx-1 px-1`) so
  the control keeps its alignment. `Modal` already does this for its body.
- Pointer targets meet the sizes in [Web tokens](#web-tokens); `axe`
  `target-size` must report nothing on the dense tables (`/schedule`, `/users`).
- Honor `prefers-reduced-motion`, `prefers-contrast: more` and
  `prefers-reduced-transparency` through the global rules above, not per
  component; verify with Chrome's media emulation in both themes.

### Keyboard shortcuts (web, #1182)

A deliberately small set, owned by `apps/web/src/lib/shortcuts.ts` and handled
once by `CommandPalette` (mounted in `AppShell`). "⌘" means ⌘ on Apple
platforms and Ctrl elsewhere; hints render in the matching form.

| Keys | Action | Fires while typing? |
| --- | --- | --- |
| ⌘K | Open/close quick search (also the sidebar's search button under the brand): the caller's sidebar destinations (`lib/nav.ts`, same capability/association predicate as the sidebar), grouped by personal area and workspace, plus the views inside them and the sections, fields and actions within a view (`NavItem.subItems`, each with its own gate). A result opens `?tab=<view>&go=<message key of the label>`; `QuickArrival` finds that label on the page, scrolls and focuses it, and `do=click` also activates its row's button (e.g. Change password). To make something findable, add a `deep()` entry in `lib/nav.ts` using the label's existing message key. | Yes |
| ⌘S | Submit the `FormActions` save owner that holds focus when it has unsaved changes (a focused clean editor still claims the key so the browser's "Save page" never opens). With focus outside any form, the only dirty owner in the active layer is saved; several dirty owners → the key does nothing. | Yes |
| / | Focus the first list `SearchField` in the active layer (the open modal, otherwise the page). Without one, the browser keeps the key. | No |
| ⌘B | Toggle the sidebar (`ui/sidebar.tsx`). | Yes |
| ⌘Z | Run the most recent visible Undo, with a dialog open too (`ui/sileo.tsx`). While typing, the key stays with the field. | No |

Rules:

- Never claim a browser or screen-reader command: ⌘F stays the browser's find,
  and ⌘L/⌘T/⌘W/⌘R/⌘P/⌘D are off limits. Extra modifiers (⌥, ⌘⇧, Ctrl on a
  Mac) never match, and IME composition is ignored.
- The number keys score on the judging desk (`judging/use-score-keys.ts`, H36). They belong to that
  form and not to the registry, which holds the ones that work on every page.
- Single keys never fire while focus is in an input, textarea, select,
  contenteditable or textbox/combobox role; only chorded keys may, and ⌘Z does not.
- Save goes through the form's own submit (`requestSubmit`), so validation,
  pending state and the unsaved-changes guard are unchanged; a pending or
  disabled Save is never pressed.
- Every control with a shortcut shows it on hover and keyboard focus, through
  `components/common/shortcut-hint.tsx` (never a hand-written string):
  `ShortcutTooltip` wraps the control in the shared `ui/tooltip` and sets its
  `aria-keyshortcuts` from the same registry entry. A control with a label
  tooltip (icon-only or collapsed: the sidebar toggle, the rail's search
  button) reads "Toggle sidebar ⌘B"; a control whose visible text names it
  (`FormActions` Save) shows just the chip. Shortcuts render as the
  `ShortcutKbd` chip everywhere: tooltips, the palette footer, inline hints.
- A visible hint replaces the tooltip rather than repeating it: the expanded
  sidebar search button shows its chip inline (tooltip only in the icon
  rail), and an empty `SearchField` shows `/` inside the field on fine
  pointers, since a tooltip would cover the list while typing.
- No workspace-switching shortcuts: the natural ⌘1–⌘9 switch browser tabs,
  and ⌥digits type characters on Apple layouts. Quick search covers
  jumping between workspaces.
- Dialogs keep Radix's Return/Esc behavior; do not add per-dialog key handlers.
- Add a shortcut only to the registry, with a test and a row here.

## Code conventions

General conventions: [`apps/web/README.md`](../../apps/web/README.md) (including its
"Page structure" rule for splitting a route).

- Primitives (`components/ui/*`) come from the shadcn CLI
  (`pnpm dlx shadcn@latest add <name> -y`) and are biome-ignored. Keep their
  behavior and structure vendored; token-backed visual defaults may be maintained
  there, domain behavior never. Compositions live in `components/common/`; a
  widget needed twice moves there, configured by props, never forked.
- API errors are never shown verbatim: `ApiError.message` is English server copy.
  Use `apiErrorText` / `errorText` (`lib/api-error-text.ts`) with a translated
  fallback. Keep the caught error in state, not its text, and pass it as `error`
  beside `onRetry` (`cause` in `DataTable`): the component offers Retry only when
  `canRetry` (R038). An error toast takes
  `showErrorToast(error, title, { retry })`, which applies the same rule.
- Multilingual text fields show one writing locale at a time with the shared
  `WritingLanguageMenu`; the button carries a dot while a language is missing, the
  menu names the missing ones and the active locale has a check. In a form where
  several fields share the language, each field shows the menu with its `field`. After an edit, a sparkle button beside the menu opens the translation
  review. No expandable translation grids per form. Machine translations enter a
  form only through `TranslationReview`, and a form that can be saved with a language
  missing calls `useOfferTranslations` after saving ([Translations](../features/translations.md)).
- Domain models and pure logic live in `lib/<domain>.ts` with colocated tests;
  visual behavior that encodes a state machine (workflow tabs, judging access,
  nav gating) is unit-tested.

### Design-system reference

Every shared component in `components/ui|common|layout` needs an entry, enforced
by `design-system/coverage.test.ts`: rendered by a docs page or listed in that
test's `INTERNAL` allowlist with a one-line reason. A new component or token gets
its entry in the same change, and changing a component's look or API means fixing
every caller in that change. Component pages follow one anatomy (purpose, usage
naming the alternatives, variants, states, props table, Do and Don't pairs with
captions under ten words, accessibility note with reasons, related links);
variant and size lists are typed against the component's props (`doc-props.ts`).
`e2e/browser/design-system-contrast.spec.ts` checks text contrast in both themes.

## Schedule and inbox composition

Web schedule categories use dedicated `--schedule-*` tokens, never operational status
colors: activity slate, meals green, workshops purple, talks blue, ceremonies gold,
deadlines orange and other neutral gray. Category identity is stable across dates,
filters, grid/agenda, light/dark themes, and never depends on audience or list order.
Event metadata retains the category label; filter options repeat its color marker.
On the compact mobile schedule, each timeline dot uses the leading color of its
activity detail gradient; the card stays neutral and names the category.

Sibling routes (Home, Projects) use `UnderlineNav` under the title. Inbox has no
second view row: its "Unread only" toggle and settings control sit above the
messages. Do not duplicate primary
actions below this navigation: they belong beside the page title in PageHeader.

The schedule current-time marker uses red as a temporal locator (time badge, dot
and line), following the calendar convention; event categories retain their own
colors and are never recolored because they overlap the current time.

### Web onboarding

The web onboarding takes the [mobile composition](./mobile.md#tokens-and-layout-rules) and keeps the web's look
  (`components/journey/`, `styles/journey.css`): one question per
  screen, the large drifting symbol, progress segments and the docked actions come
  from mobile; canvas, cards, fields and buttons are the web's own in both themes.
  It speaks for the event, so its header carries the edition lockup
  (`EventLockup`, `BRAND_EVENT_LOCKUP`) instead of the hackOS wordmark, alone:
  no control sits beside it. A step's dock is its quiet ways out (Skip, Remind me
  later, by step policy) at the leading edge, then Back and one primary at the
  trailing edge. The food step keeps Continue pressable: with something missing it
  stays, marks the question, moves focus to it and says what to answer. Declines are
  single-choice cards answered with Continue, never extra footer links. A step with
  several questions gives each its own page: `JourneyPage` puts the page's title, lead
  and "Question n of m" in the stage, and what it fills in stays under the field, never
  beside it. The
  overview has a quiet "Finish later" beside Start.
  Each step tints the canvas flat with its `--schedule-*` category, which also
  colours the symbol, the progress and the icons that explain a step; no gradient,
  white-on-colour text or control variants. From 64rem the lockup, title,
  progress and lead take a left column and the step the right one; below that it is
  one column. The stage owns Back and the ways out, so they sit in the same place
  even while a step loads or fails; a step supplies only its primary. In a window under 30rem high the dock scrolls with the content.

## Branding a deployment

A deployment's look comes from these places; change nothing else:

| What | Where |
|---|---|
| Palette (`--brand-ink`, `-red`, `-blue`, `-cream`, `-yellow`) and the tints derived from them (`--accent`, `--border`, `--input`, …) | `apps/web/src/styles/theme.css`. Mix tints with `color-mix` at the proportions in the edition's brand guide (HackUDC: <https://hackudc.com/brand>); never hard-code a hex in a component. |
| Typefaces (`--brand-display` for titles, `--brand-sans` for text) | `theme.css` and the `@font-face` files in `apps/web/public/fonts`. |
| Illustration on the auth screens (flyer, landmark, mascot), on empty states (`emptyArt`) and on example companies (`sampleLogos`) | `apps/web/src/lib/brand-artwork.ts` (files under `public/brand`); set `BRAND_ARTWORK` to `null` for none. |
| Wordmark | `components/common/brand.tsx` and `public/icons/brand-mark.svg`. |
| Event lockup (onboarding header, link preview card) | `BRAND_EVENT_LOCKUP` in `apps/web/src/lib/brand-artwork.ts` (a single-colour SVG under `public/brand`, drawn in the text colour); the mobile journey reads the same-named entry in `apps/mobile/lib/brand-artwork.ts` (`assets/brand`, tinted to the backdrop ink). |
| Link preview card (lockup, mark and display face) | `BRAND_SHARE` in `apps/web/src/lib/brand-artwork.ts`; its colors come from `theme.css`. |

The mobile app's mark, in its icon and in the middle of the wallet code, is
`apps/mobile/assets/images/iso.svg` (the icon bundles carry their own copy).

Auth screens sit on the shell canvas with the card on the theme surface, so a
new palette restyles them with no component change. The HackUDC brand and artwork are not
open-licensed: see `BRANDING.md` for what a fork must replace.

### Link previews

A shared link previews where it goes (`/og`, 1200×630): the event lockup at the
top left, the destination as one large headline, and at most one fact (a form's
deadline, a challenge's sponsor, otherwise the event dates; the event's own card
leads with the dates and adds the venue; a design-system link names the section it
opens, and `/design-system` alone lists them). A light oversized mark enters from the
right at the card's full height, so its top and bottom strokes run along the
edges and are never cut, until half of its lighthouse shows. The card stays
readable at 500 px wide, with no description paragraph, feature list or domain.

- `lib/share-destination.ts` maps every route to a destination; a new route
  needs an entry there (its test fails otherwise).
- Only anonymous public reads feed it. Private records preview as their section:
  no person, id, token or code reaches the text or the image URL.
- `src/proxy.ts` gives the root layout the requested path; a page that names its
  own record calls `shareMetadata(destination)`.
- Language: the visitor's preference, then `Accept-Language`, then Spanish
  (crawlers send neither).

### Transactional email

Transactional email applies this edition through an email-safe wrapper
(`notifications/templates.ts`, H52). Correspondence uses red/cream actions
in both themes; this brand accent does not encode acceptance or rejection.
Header and content share the theme's card surface without a decorative top rule.
The email header uses the centered horizontal HackUDC 2027 marketing wordmark
in red for light mail and cream for supported dark-mode clients, using PNG
exports of the supplied edition SVGs (`public/email/hackudc-2027{,-dark}.*`);
the app keeps its hackOS product wordmark (the onboarding journey, which speaks for the event, shows the edition lockup). Arvo headings, sans body
text, pill actions and 8px surfaces retain the edition geometry. The acceptance
heading names confirmation, the primary button confirms, and declining is a
secondary outlined button. Copy leads with the outcome, shows the exact localized
expiry in the event timezone before the action, then gives consequences or
security notes. See [`notifications.md`](../features/notifications.md#transactional-email-theme-h7-h52).

### Changing the next edition

1. Read the new landing's brand guidelines. Update the palette and font stacks
   at the top of `styles/theme.css`; add supplied font files and update its
   `@font-face` declarations. A different interface font also needs its loader
   changed in `app/layout.tsx`.
2. Adjust semantic aliases and geometry in that same file when the new brand
   needs a different action/surface hierarchy. Keep the semantic names stable.
   Do not restyle individual management pages or replace shadcn primitives.
3. Preview `/design-system`: it uses real `Button`, `Input`, `Textarea`,
   `UnderlineNav`, `StatusBadge`, `PageSection`, `Surface`, `DataTable` and `Modal` components,
   with synthetic data and no operational mutations. Check light/dark,
   es/gl/en, narrow/wide layouts, keyboard focus and disabled controls. Also
   inspect real auth, table/form and judging screens for content-specific fit.
4. Run `pnpm lint`, web typecheck/tests and the Chromium UI smoke suite.
   `src/styles/warning-contrast.test.ts` checks WCAG AA text on semantic surfaces
   and status washes, plus 3:1 field-boundary contrast across adjacent surfaces in both themes.
   Capture screenshots outside the source branch per `docs/testing/ui-testing.md`.
5. Update this edition section's reference and the web README in the same change.
   Keep event names, dates, logos and copy in their existing configuration/i18n
   owners; a visual refresh is not a reason to hardcode event content.

The theme is a single **local** source of truth for the web. Synchronizing it
with another repo or native tokens still requires an explicit update; there is
no remote theme fetch or new theme-provider abstraction.
