# hackOS design system, UI & UX

The consolidated design rulebook for every hackOS surface: the Next.js web
app, the Expo mobile app, public pages, and TV displays. Written for both
humans and agents: every section opens with a one-line summary, tokens carry
their intent and boundaries (not just values), and components come with the
decision logic for when to use them.

Product behavior stays owned by `plan/historias-hackos.md` (H1–H59). This doc
owns *how things look, read, and feel*.

## Product brief

hackOS runs a hackathon end to end: applications, admissions, accreditation,
live judging queues, sponsors, and communications — one platform replacing
four legacy tools. Its UI serves two very different situations with one design
system: **participants and the public**, who need calm, task-led screens they
see a few times; and **staff running a live event**, who need compact,
state-led screens that stay legible and safe under time pressure, flaky venue
Wi-Fi, and long shifts. A single account can hold both jobs at once —
capabilities add tools, they never switch identities.

## Index

| Section | Answers |
| --- | --- |
| [1. Principles](#1-principles) | The five rules every other rule derives from |
| [2. Foundation tokens](#2-foundation-tokens) | Spacing, type, controls, radius, elevation — value, intent, boundary |
| [3. Containers](#3-containers) | `Surface` vs `Section` vs `Overlay` — which wrapper, when |
| [4. Page & action hierarchy](#4-page-and-action-hierarchy) | `PageHeader` anatomy; primary/secondary/overflow action logic |
| [4b. Web page surfaces](#4b-web-page-surfaces-and-interaction-patterns) | Page density, editing, overlay sizes, scroll, save ownership and feedback |
| [5. Component decision logic](#5-component-decision-logic) | Which shared component fits which job |
| [6. Tables, forms, and states](#6-tables-forms-and-states) | Rules for data display, form UX, loading/empty/error |
| [7. Information architecture](#7-information-architecture) | Personal area + additive capability workspaces |
| [8. Domain state models](#8-domain-state-models-that-must-stay-visually-distinct) | Business distinctions the UI must never blur |
| [9. Accessibility](#9-accessibility) | The non-negotiable keyboard/label/announce/colour rules |
| [10. Copy & localization](#10-copy-and-localization) | Trilingual dictionary rules + writing style, machine-enforced |
| [11. Web specifics](#11-web-specifics) | Next.js/shadcn layer: what's vendored, gated, persisted |
| [11b. TV / kiosk surfaces](#11b-tv--kiosk-surfaces) | Venue screens: one screenful, `em` sizing, nothing that needs hover or scroll |
| [12. Mobile specifics](#12-mobile-specifics) | Expo/native constraints: tabs, scanners, wallet, touch |
| [13. Definition of done](#13-definition-of-done-for-ui-work) | The checklist every UI change must pass |
| [14. Implementation hotspots](#14-implementation-hotspots) | File map for every concern above |
| [15. Don'ts](#15-donts) | The short list of things this system never does |
| [16. History](#16-history) | Where this doc came from |

## 1. Principles

**Summary: one design system, two densities; capabilities add, never switch;
layout explains, text is the exception.**

- **Participant and public experiences are calm, approachable, task-led.**
- **Staff and live-event experiences are compact, state-led, resilient under
  time pressure.**
- **Access is additive and capability-based.** Roles are illustrative only and
  must never become exclusive workspaces or a role switcher (H8, H55).
- **Layout, state, and affordance explain the workflow.** Supporting text is
  reserved for risk, privacy, irreversible consequences, or genuinely
  unfamiliar domain rules.
- **Web and mobile share terminology and state models**, even when their
  interaction patterns are platform-native.

## 2. Foundation tokens

**Summary: everything on a 4px grid, semantic tokens only, one accent per
view; edition values in `apps/web/src/styles/theme.css`, Tailwind mappings in
`apps/web/src/app/globals.css`.**

Style only with semantic tokens (`bg-background`, `text-muted-foreground`,
`border`, `text-destructive`, …). Color meaning comes from semantic tones
(`success`/`warning`/`danger`/`info`/`brand`/`neutral`,
`apps/web/src/lib/tones.ts`) — badges, meters, and charts all take a `tone`,
so a color means the same thing everywhere.

Status washes are translucent, not solid fills. Text on a warning wash uses
the foreground appropriate to the rendered surface: dark text in light mode
and light text in dark mode. Verify normal text against its composited surface
at WCAG AA (4.5:1 or higher), including nested controls such as banner buttons.
Light warning markers derive a darker yellow from edition yellow and ink so
KPI outlines remain visible on cream; warning text retains the normal foreground.

Each row: value → intent → boundary.

| Token group | Value | Intent & boundary |
| --- | --- | --- |
| Spacing scale | 4, 8, 12, 16, 24, 32, 48 px | 8px between tightly related controls, 16px within a section, 24px between sections. Never off-grid values. |
| Accent | one interactive accent | CTAs and active states only. Never decorative, never a background wash. One per view. |
| Error recovery | Brand blue, ink and red | The full-page error uses brand red for the status code on brand blue in both themes. Do not reuse it for regular warnings or inline errors. |
| Status colors | via `tones.ts` | Reserved for actual state (queue, decision, sync). Never used to make neutral UI "more colorful". |
| Page title | 24/32 Arvo regular (`type-page-title`) | One per page, in `PageHeader`. Every `<h1>` uses it, including auth, public and system pages (maintenance, pending removal, legal, company tag). Never inside cards. |
| Section title | 18/24 Arvo regular (`type-section-title`) | Titles a `Section`/`SectionCard`. Not a substitute for the page title. |
| Body | 14/20 regular | Default text. |
| Subheading | 14/20 semibold sans (`type-subheading`) | The h2-h4 inside a card, panel or dialog that groups related fields or rows under a Section title. Not for page or section titles, and not on landing headings. |
| Label | 13/18 medium (`type-label`) | Form labels and control captions. |
| Meta | 12/16 muted (`type-meta`) | Timestamps, counts, secondary facts. **No artificial tracking** — never add `tracking-*` to shared headings or metadata. |
| Data | `tabular-nums` | Any column of numbers. Monospace only for identifiers and timers — never for prose. |
| Controls | 24 px tiny/icon-xs, 32 px compact, 36 px default, 40 px prominent; 6 px field radius, pill buttons | Tiny is for icon-only remove/inline affordances; compact is for dense staff tables; prominent is for mobile-friendly/primary flows. Use component `size` variants, never one-off height utilities. Multiline `Textarea` uses a separate 64 px minimum token. Every interactive target is at least 24×24 CSS px (`--target-min`, WCAG 2.2 AA 2.5.8): checkboxes and switches paint a smaller box inside a 24 px button, sort headings and column resize handles meet it, and inline links in lists use `min-h-(--target-min)`. When the primary pointer is coarse (`@media (pointer: coarse)`) the four control-height tokens become 44 px (`--target-touch`) and checkboxes, switches and sort headings extend their hit area to 44 px with the `touch-target` class instead of growing, so dense desktop layouts do not change. |
| Surfaces | 8 px radius, semantic border + background | **No shadow for inline grouping** — border-only. |
| App frame | 12 px radius, subtle border + small shadow | Desktop navigation is the one floating panel; the main content stays on the shared shell canvas without an outer card. |
| Overlays | 8 px radius; small shadow (menus/popovers), large shadow (modals) | Elevation communicates "floating above the page" and nothing else. |
| Full radius | buttons, avatars, status dots | Not for fields or content surfaces. Status labels do not need a capsule. |

- **Radius roles.** `rounded-md` (6 px) for fields and menu items, `rounded-lg` (8 px) for every content surface, row wash and bubble, `rounded-full` for buttons, avatars and dots. Do not use `rounded-xl` or `rounded-2xl` outside the TV surfaces.
- **Big numbers.** A metric is a `StatCard`. Where a numeral sits inside a section or other composition (a `dl`, a progress sentence), it uses the StatCard treatment: `text-2xl font-semibold tabular-nums`. `text-3xl` numerals are not used on web outside TV.
- **Selected editor.** The question or field currently being edited is marked by `border-primary/60` plus `ring-1 ring-primary/30`, never a colored left stripe (`border-l-*`). Loading placeholders use `Skeleton`, never hand-rolled `animate-pulse` blocks.

Shared page and section title rows align icons and counters to the visible
capital height (`heading-row`), rather than the different fonts’ line boxes.
Useful section icons belong in the title row so descriptions never shift them;
an icon alone never creates a section header.
Schedule grid lines start after the hour-label gutter; labels use the shell
background to keep the time axis clear in both themes.

Motion, contrast and transparency follow the system preferences, in
`apps/web/src/app/globals.css` and `apps/web/src/styles/theme.css`:

- `prefers-reduced-motion: reduce` removes every `animate-in`/`animate-out`
  overlay animation (dialog, sheet, menus, popover, select, tooltip) and the
  `animate-pulse`/`animate-spin` loops globally, so a primitive needs no
  `motion-reduce:` variant. A spinner stays visible, only static.
- Tab panels crossfade on selection: `TabsContent` plays `animate-tab-panel-in`
  (opacity and a 4 px `translateY`, 180 ms, `cubic-bezier(0.16, 1, 0.3, 1)` like
  the sidebar); the global reduced-motion rule removes it. Animate only
  opacity/transform/height in app motion; durations stay 120-200 ms.
- `prefers-contrast: more` darkens `--border` and `--muted-foreground` and
  makes `--ring` the full foreground color, in both themes.
- `prefers-reduced-transparency: reduce` makes blurred or translucent surfaces
  (public top bar, notification trigger, sheet) opaque. The dimming scrim
  behind modals is not a surface and stays.
- **Route transitions.** Navigating between top-level routes crossfades the
  content region only: `(app)/template.tsx` wraps the page in React's
  `<ViewTransition>` (`experimental.viewTransition` in `next.config.ts`), and
  `globals.css` times it (`.route-exit` 120 ms fade-out, `.route-enter` 180 ms
  fade-in with a 4 px settle, curve `cubic-bezier(0.16, 1, 0.3, 1)`, the
  sidebar's). The document root is not animated, so the shell, sidebar and
  skip link stay still; the page header belongs to the page and fades with it.
  Animate only `opacity`/`transform` (never layout properties), keep
  `default="none"` so dialogs, filters and in-page Suspense do not trigger the
  boundary, and keep durations 120-200 ms. Under `prefers-reduced-motion` every
  view-transition animation is off and the swap is instant. The transition
  snapshot paints above overlays, so close dialogs before navigating. The
  transition overlay lets pointer events reach the live sidebar. Public
  surfaces under `(public)` and `(auth)` have no template and no transition.
- **No flash between pages.** A list the user has already seen paints at once
  and revalidates in the background (stale-while-revalidate, see
  `apps/web/README.md` § Browser server state); the loading skeleton appears
  only for a first, uncached read. Skeletons reuse `components/ui/skeleton.tsx`
  with the real content's geometry (DataTable `loading` keeps the real header
  and column count; `(app)/loading.tsx` mirrors title row, toolbar and rows) so
  data landing moves nothing. Sections with a shared title or tab bar (Home) render it in a route-group
  `layout.tsx` so it stays mounted across their routes; the group's `loading.tsx`
  skeletons only the content below it. The generic fallback must never replace
  shared chrome. Route skeletons fade in only after 400 ms (`.loading-delayed`),
  so fast navigations show none. Sidebar links and table rows prefetch on hover
  and focus, and sidebar links also warm the destination list's cache
  (`lib/list-resources.ts`).
- Tooltips open after 500 ms (instantly for an adjacent one) and on keyboard
  focus, through the shared `TooltipProvider`; do not set a shorter delay per
  provider.

Uppercase/letter-spacing is not a hierarchy tool — use scale, weight, and
color; reserve uppercase for real codes (badge IDs, room codes).

### Edition standard: HackUDC 2027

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
| Components | `components/ui/*` + `components/common/*` | Accessible structure, behavior, variants and composition; no edition-specific colors |

`components.json` keeps shadcn's `cssVariables: true` and points at
`globals.css`, which imports the edition. Its `baseColor: zinc` is the CLI's
scaffolding preset, not the active product palette. Keep existing components
and Radix behavior; do not regenerate the library to change an edition.
When adding/updating a primitive, preserve this token-backed visual contract.

| Landing foundation | Edition token | Web application |
| --- | --- | --- |
| Ink `#030846` | `--brand-ink` | Text in light mode, primary actions and light outlines; brand accent |
| Cream `#fafafa` | `--brand-cream` | Light canvas/surfaces; dark text |
| Blue `#a3d5ff` | `--brand-blue` | Secondary and active surfaces; dark primary actions |
| Red `#bf2100` | `--brand-red` | Errors and destructive actions; lighter derived destructive color on ink |
| Yellow `#f5dc8f` | `--brand-yellow` | Warning marker/wash, paired with normal foreground text |
| Inter | `--brand-sans` | Body, labels, navigation and dense data; loaded by `next/font` in the root layout |
| Arvo | `--brand-display` | Page/section/dialog titles and public headlines. Self-hosted regular and bold WOFF2 files in `public/fonts/hackudc-2027/`. |

Focus uses `--ring`: ink in light mode, pale blue in dark mode. Never use red
for ordinary field hover or focus; reserve it for invalid and destructive states.

The edition follows the **system appearance** for new visitors (Apple HIG:
respect the person's choice of light or dark). `next-themes` retains an
existing light/dark/system preference. Dark mode uses a near-black canvas and
charcoal surfaces. Decorative cards and dividers use the quiet `--border` token;
interactive field and unchecked-checkbox boundaries use `--input`, resolved from
the stronger outline-action boundary (`--button-outline-border`). Keep at least
3:1 boundary contrast against background, card, shell and secondary surfaces in
both themes; do not darken decorative framing to meet control requirements. Edition blue is reserved for interactive accents. Light
mode retains its edition palette. Shared `Input` and `Textarea` controls use
`--field-foreground`: neutral black text in light mode and the foreground token
in dark mode. Native date/time
values also consume this token so Safari follows the same field palette across
all screens (H55). Semantic status roles remain distinct: green is success, red is danger, yellow is
warning, blue is information. Components request `tone`/semantic utilities,
never raw brand swatches or chart-series tokens for status.

Primary buttons use ink/cream in light mode and blue/ink in dark mode.
Secondary/outline interactions use blue-tinted surfaces. Buttons are pills;
inputs/selects retain the compact control radius, inline surfaces remain lightly
framed, and navigation consumes `rounded-frame`/`shadow-floating`. All geometry
comes from the edition, with no changes to staff density. Use flat color blocks;
no decorative gradients, glows or glass on auth/public page surfaces. Keep the
hackOS product wordmark: an event's logo belongs to its configured event identity.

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
security notes. See [`notifications.md`](./notifications.md#transactional-email-theme-h7-h52).

### Web button standard

The button audit also reviewed the landing at commit
`5e3b1f743d2bb1e2cc7d7776dcb2a1c113a7cee2`: the header/fixed/sponsor CTAs,
illustrated hero plaques, gallery/media controls, language selectors, social
icons, and text links. The platform retains the palette, Inter labels and pill
actions, adapting the marketing red hover/focus and illustrated plaques to an
operational interface with semantic danger colors and explicit loading states.

`components/ui/button.tsx` and `styles/buttons.css` own action appearance and
interaction. `styles/theme.css` owns `--button-*` state tokens, derived from the
edition's semantic colors. `Button`, `IconButton`, `SubmitButton`, dialog header
actions and `buttonVariants()` share this contract. The public `/design-system`
shows every variant, all six states, all eight sizes, icon-only actions,
link navigation, and working loading demonstrations in es/gl/en and both themes.
Hover/focus/pressed specimens use `data-preview-state` only to display CSS;
this attribute must not be used on product controls or to fake keyboard focus.

Pills need more horizontal room than rectangles: text buttons pad 12/16/20/28 px
(tiny/compact/default/prominent) per side, and a leading icon trims only the
start side by 2-4 px so the icon does not crowd the curve.

| Variant | Purpose | Default appearance |
| --- | --- | --- |
| `default` | One primary action per scope | Ink/cream in light mode; blue/dark text in dark mode; slight shadow |
| `secondary` | Supporting action that benefits from a filled surface | Quiet filled semantic secondary surface |
| `outline` | Supporting action alongside the primary | Canvas surface and a solid, contrasting outline |
| `ghost` | Toolbar, overflow, and low-emphasis action | Transparent surface; text/icon remains visible |
| `destructive` | Confirm a destructive operation | Semantic danger fill; keep `AlertModal` for confirmation |
| `link` | Text action, or navigation composed with `asChild` | Semantic primary text; underline on interaction |

| State | Shared behavior |
| --- | --- |
| Default | A visible label or named icon; stable edition geometry |
| Hover | A small opaque color change; outline strengthens; links underline. Only inside `(hover: hover) and (pointer: fine)`, never required to discover an action |
| Focus | `:focus-visible`, solid 2 px `--ring` perimeter with 3 px separation. Native rows/cells use an inset perimeter to avoid clipping. Forced colors use `Highlight` |
| Pressed | A distinct surface and removal of the primary shadow; links thicken their underline. Pill actions scale to 0.96 for tactile feedback only without reduced motion |
| Loading | `loading={pending}` adds a decorative Phosphor spinner inside the action, preserves its label, sets `aria-busy`, and blocks activation. Existing decorative icons are replaced visually. Loading stays at full contrast |
| Disabled | Native `disabled`, reduced opacity, no hover/press feedback, no shadow, and an unavailable cursor. `asChild` exposes `aria-disabled` and blocks click, auxiliary click and activation keys |

The primary hover visibly lightens the ink fill in light mode and darkens the
blue fill in dark mode; pressed is darker than hover in either theme.
Feedback transitions last 150 ms and target only explicit properties. Reduced
motion removes transitions and press transforms; the loading glyph stays visible
without spinning. Drag handles opt out of press scaling with `button-static`.
Focus follows the platform's ink/blue `--ring`, deliberately adapting the
landing's red-focus suggestion: red stays reserved for invalid/destructive
states in this operational product.

Use `loading` on the action performing a request; a neighboring Cancel or menu
trigger is merely disabled while that request runs. `SubmitButton` maps its
existing `pending` prop into this same primitive; do not hand-code a spinner in
another action. Keep labels specific to the action rather than replacing them
with generic “Loading”. Icon-only actions use `IconButton` with a localized
`label`; loading replaces the glyph without changing the accessible name.

Native composite controls (editable cells, row disclosures, sort headings,
permission segments and picker options) use `button-interaction` for cursor,
hover, pressed and solid focus feedback while retaining their layout and
keyboard model. Shared dialog icon classes consume `buttonVariants`. Official
Apple/Google Wallet artwork stays intact; Google adds an adjacent spinner and
`aria-busy` while fetching its save URL. Do not replace these badges with generic
pill buttons.

A whole list row that navigates (a challenge, person, company, repository or
activity in an open section) uses `row-link`: the hover wash runs past the text
by the same amount it is outdented, so the label stays aligned with the section
heading while the row clearly reads as clickable. The wash is a foreground tint,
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
<Button asChild variant="outline"><Link href="/schedule">{t("schedule")}</Link></Button>
```

### List filter standard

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

### Web icon standard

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
`Button`/`IconButton` of `sm` size or larger are 16 px (`size-4`, the button default);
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

### Changing the next edition

1. Read the new landing's brand guidelines. Update the palette and font stacks
   at the top of `styles/theme.css`; add supplied font files and update its
   `@font-face` declarations. A different interface font also needs its loader
   changed in `app/layout.tsx`.
2. Adjust semantic aliases and geometry in that same file when the new brand
   needs a different action/surface hierarchy. Keep the semantic names stable.
   Do not restyle individual management pages or replace shadcn primitives.
3. Preview `/design-system`: it uses real `Button`, `Input`, `Textarea`,
   `TabBar`, `StatusBadge`, `SectionCard`, `DataTable` and `Modal` components,
   with synthetic data and no operational mutations. Check light/dark,
   es/gl/en, narrow/wide layouts, keyboard focus and disabled controls. Also
   inspect real auth, table/form and judging screens for content-specific fit.
4. Run `pnpm lint`, web typecheck/tests and the Chromium UI smoke suite.
   `src/styles/warning-contrast.test.ts` checks WCAG AA text on semantic surfaces
   and status washes, plus 3:1 field-boundary contrast across adjacent surfaces in both themes.
   Capture screenshots outside the source branch per `docs/ui-testing.md`.
5. Update this edition section's reference and the web README in the same change.
   Keep event names, dates, logos and copy in their existing configuration/i18n
   owners; a visual refresh is not a reason to hardcode event content.

The theme is a single **local** source of truth for the web. Synchronizing it
with another repo or native tokens still requires an explicit update; there is
no remote theme fetch or new theme-provider abstraction.

### Authenticated shell aesthetic

**The authenticated product is one quiet operational canvas, with navigation
as its only floating frame.** It should feel composed rather than assembled:
content, header and surrounding canvas share one base tone; hierarchy comes
from spacing, type, borders and the small number of deliberately elevated
surfaces — never from stacking rounded rectangles around every region.

- **One canvas, one floating navigation panel.** `SidebarProvider` and
  `SidebarInset` use the shell tone; the inset is a plain container and the
  canvas inside it is the page's only `main` (§9). The desktop `AppSidebar` uses the
  `floating` variant: a 12 px rounded, subtly bordered panel with a small
  shadow. The content canvas has no outer border, shadow or radius. Do not
  turn the page area into a second card beside the sidebar.
- **The first content surface aligns with navigation.** Wide operational
  surfaces (`data-wide`) keep a small top inset so their first component begins
  on the same horizontal rhythm as the sidebar header. Standard desktop pages
  retain the larger page-header breathing room; on narrow web screens, the
  fixed sidebar control shares the top band and `PageHeader` reserves adjacent
  inline space for its title. The narrow content inset matches the control's
  12px top inset so the title starts beside the button. In `PageHeader`, the
  back link sits below the title row and its arrow aligns with the sidebar
  control's leading edge. The trailing `mobileAction` slot shares the title row.
- **Sibling views keep their geometry.** Grouped Home and Projects views share
  their content width and parent header/navigation tracks. Route-specific titles
  and controls sit below them. The app reserves its scrollbar gutter so a long
  list does not shift the shared header horizontally.
- **Shell notices are inline, not strips.** Verify-email and finish-onboarding
  notices (`ShellBanner`) open the content canvas as a bordered notice on the
  page gutters, level with the floating sidebar's top edge; the page continues
  below. They are never a full-bleed band glued to the viewport edge, which the
  rounded floating sidebar would visibly cut off.
- **Curvature follows ownership.** Fields use the 6 px control radius and
  buttons use the pill radius; inline `Surface`/`SectionCard` groupings use 8 px; the floating sidebar uses
  12 px; overlays use their token-backed 8 px radius. A rounded edge signals a
  bounded, movable or elevated thing — it is not decorative chrome for the
  page canvas.
- **Quiet chrome, clear content.** There is no global workspace bar. The page
  canvas begins with its own `PageHeader`; the desktop sidebar header owns the
  collapse control, while narrow web screens place the same control in the
  fixed leading corner. This preserves vertical space and prevents a second
  title hierarchy from competing with the page `h1`.
- **Depth is scarce.** Inline cards remain border-only. The sidebar, menus,
  sheets and dialogs earn elevation because they sit above or beside the task.
  Avoid background washes, gratuitous shadows and inset outlines that create
  several competing planes.

### Public surfaces: one top bar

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
  signed out (returning to the current page), "Go to app" when signed in.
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

### Branding a deployment

A deployment's look comes from these places; change nothing else:

| What | Where |
|---|---|
| Palette (`--brand-ink`, `-red`, `-blue`, `-cream`, `-yellow`) and the tints derived from them (`--secondary`, `--muted`, `--hackos-shell`, …) | `apps/web/src/styles/theme.css`. Mix tints with `color-mix` at the proportions in the edition's brand guide (HackUDC: <https://hackudc.com/brand>); never hard-code a hex in a component. |
| Typefaces (`--brand-display` for titles, `--brand-sans` for text) | `theme.css` and the `@font-face` files in `apps/web/public/fonts`. |
| Illustration on the auth screens and error pages (flyer, landmark, mascot, cloud) | `apps/web/src/lib/brand-artwork.ts` (files under `public/brand`); set `BRAND_ARTWORK` to `null` for none. |
| Wordmark | `components/common/brand.tsx` and `public/icons/brand-mark.svg`. |
| Event lockup (onboarding header, link preview card) | `BRAND_EVENT_LOCKUP` in `apps/web/src/lib/brand-artwork.ts` (a single-colour SVG under `public/brand`, drawn in the text colour); the mobile journey reads the same-named entry in `apps/mobile/lib/brand-artwork.ts` (`assets/brand`, tinted to the backdrop ink). |
| Link preview card (lockup, mark and display face) | `BRAND_SHARE` in `apps/web/src/lib/brand-artwork.ts`; its colors come from `theme.css`. |

The mobile app's mark, in its icon and in the middle of the wallet code, is
`apps/mobile/assets/images/iso.svg` (the icon bundles carry their own copy).

Auth screens sit on `--hackos-auth-canvas` (the edition's sky, the page
background in dark mode) with the card on the theme surface, so a new palette
restyles them with no component change. The HackUDC brand and artwork are not
open-licensed: see `BRANDING.md` for what a fork must replace.

### Link previews

A shared link previews where it goes (`/og`, 1200×630): the event lockup at the
top left, the destination as one large headline, and at most one fact (a form's
deadline, a challenge's sponsor, otherwise the event dates; the event's own card
leads with the dates and adds the venue). A light oversized mark enters from the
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

## 3. Containers

**Summary: three explicit levels — border-only `Surface`, titled `Section`,
elevated `Overlay` — replacing the overloaded generic "card".**

| Container | Use when | Never for |
| --- | --- | --- |
| `Surface` | Untitled inline grouping inside a page; compact padding | Anything needing a title or elevation |
| `Section` / `SectionCard` | A titled domain section with optional state/action; 16–20 px padding. `SectionCard` composes title/state/action/body — **the** form/detail container | Floating/interaction-owned content |
| `Overlay` | Dialog, popover, menu — interaction-owned, Radix-rendered, focus-managed; consumes `overlayVariants` | Inline content (never overlay shadows on the page) |

`Card` remains only as a compatibility wrapper over `Surface`; new domain
sections use `Section`/`SectionCard` so their responsibility is explicit. In
`app/(app)` the raw `Card`s that are deliberately *not* page sections are the
my-queue ticket stub. `schedule/page.tsx` uses the Users `ListToolbar` above its bounded editable
grid. Search, filters and columns share a control row; active chips have their
own row and do not push the filter control out of alignment.
Every dashboard-style panel is a `SectionCard` (#300); a panel that re-builds
title/description/action out of `CardHeader` also re-invents the spacing and
re-introduces the description-restates-the-title pattern.
Public marketing cards may use more whitespace but keep the same radius and
color tokens.

Use `SectionCard variant="plain"` for open page sections: it retains the
heading, actions and semantic section without a border, background, inset
padding. Header/body spacing anchors a titled section without an automatic
divider; lists may use hairlines between rows where separate states need clear
boundaries. The title row reserves the compact-control height, so adjacent plain
sections align even when only one has an action. A multi-record project
list uses one surface per project to clarify ownership, not nested row cards.
Choose layout and spacing first; a card needs a
bounded unit to justify it. Never put a bordered card around every member or
challenge inside another section. Names, preferences and mandatory flags are
ordinary text, not status pills; reserve badges for meaningful changing state.

**Counts beside titles.** A number earns its place only when it changes what
the reader does: progress against a quota ("1 of 3"), pending items that need
action (including tab and filter badges), or the size of a result while a
search or filter is active. Never total the rows of a short list that is
already on screen; the size of a paginated population that organizers track
(registered people) stays under the page title. A count or state beside a section title goes in `SectionCard`'s
`state`, which shares the title's baseline (`.heading-pair` in `globals.css`);
do not build a second title-plus-count row.

### Authenticated navigation

**Navigation explains the available work without becoming another dashboard.**

- The brand is the visual anchor of the header and may be larger than a nav
  row; it is not a second sidebar toggle.
- Render the stable personal destinations first, then one breathing divider,
  then the capability-filtered workspaces. `navigationPersonal` and
  `navigationWorkspaces` are structural labels, not destinations.
- Workspace labels are low-emphasis group headings. They may disclose their
  children, but they never receive the selected-row surface. Only the active
  leaf route gets the active background and inset border. When route prefixes
  overlap, select the deepest matching leaf — never show two selected rows.
- Children revealed by an expanded workspace are indented one navigation level
  (`pl-8`) from their group heading. The indent is structural, not another
  color treatment; it disappears in the icon rail, where every item returns
  to the shared icon alignment.
- Workspace expansion is independent, not an accordion: opening a different
  category must not close the category containing the current route. Navigation
  changes the selected leaf; it never removes context before the reader has
  moved away from it. Keep exactly the category containing the current route
  plus, at most, the most recently opened category; opening another replaces
  that secondary expansion.
- Expanded children animate as one compact disclosure (height, opacity and a
  2 px settle) rather than appearing row by row; collapse is slightly faster
  than expand. The chevron follows the same motion, and all of it disables for
  `prefers-reduced-motion`.
- Use vertical breathing room around category changes and workspace headings;
  do not solve categorization with repeated heavy dividers or all-caps labels.
  In the collapsed icon rail the labels reduce to non-interactive separators
  and every destination remains directly reachable.
- The footer is an account utility row: identity combines name/email with a small `UserAvatar`, repeated in the
  account menu header. When no account photo is available, use the shared
  deterministic HackUDC mascot and its independently selected background. The appearance
  control sits at the row's trailing edge. The account menu contains Profile,
  the quick language switcher, and Sign out. On the icon rail, text can hide
  but the account action remains a labeled control, showing the same photo
  or deterministic mascot.

```tsx
<SectionCard
  title={t("yourSlots")}
  state={<span className="type-meta tabular-nums">{t("slotsClaimedCount", { held, limit })}</span>}
  action={<Button variant="outline">{t("viewAll")}</Button>}
>
  {children}
</SectionCard>
```

## 4. Page and action hierarchy

**Summary: title-first `PageHeader`, one primary action per scope,
descriptions only for risk/policy, disabled actions explain themselves.**

`PageHeader` anatomy: optional `leading` (avatar/logo on record pages) →
optional `context` (breadcrumb or workspace label) → title → a line under it
holding `state` (the record's status) followed by optional `meta` (identity
metadata: email, badge id) → one `primaryAction` + optional
`secondaryActions`. A status never sits beside the title as bare text: without a
capsule it reads as stray there, so it leads the line below. A status *capsule*
may instead use `aside`, anchored to the trailing edge level with the title
(application detail), which saves a row.

- **Record pages carry one back link in `context`.** `BackLink`
  (`components/common/back-link.tsx`): a quiet arrow plus the parent's name
  ("Users", "Applications"), the same on every record route. It uses the known in-app origin and its visible page heading, including
  cross-links such as profile → company → representative; search, filters, page
  and scroll return intact. A direct visit or unknown origin uses the canonical
  parent. The origin is kept only in window memory, never persisted. Don't hand-roll arrow links or put "Back to…" buttons in
  `secondaryActions` or empty states. Tab changes inside a record use
  `replace`, so Back leaves the record in one press. In-page drill-downs that
  change `?role=`/`tab` state, not the route, use `DrilldownBackButton`, which
  looks the same.

- **Record pages use the same header as every other page.** An avatar goes in
  `leading` and the identity line in `meta` — don't hand-roll a second header
  layout with its own `h1` size and an `ml-auto` action block, which strands
  the actions on their own right-aligned row as soon as the title row wraps.
- **The page carries its own name.** There is no global workspace title bar;
  every destination has one `h1` in its `PageHeader`. Navigation communicates
  the containing workspace, so never add a second, competing page title. A
  fixed operational workspace with no room for a header (Judging) renders its
  `h1` visually hidden instead (§9).
- **Persistent utilities belong in the navigation footer.** Account and
  appearance controls stay together below navigation; language is a quick
  setting in the account menu. The top bar is reserved for orientation and the
  sidebar control.
- **Keep return navigation direct.** Project detail headers provide a labeled
  back arrow to their project list. Do not hide this primary return path in an
  overflow menu. Other records retain browser history and sidebar navigation.
- **Descriptions are exceptional.** Add one only for a policy, risk,
  consequence, or unfamiliar state — never to restate the title or enumerate
  the content visible below.
- **Page-wide settings sit behind a header gear.** A sharing switch,
  instructions editor or similar setting that applies to the whole page is an
  item of one gear menu before the primary action, never a row above the
  content. Show the gear only to people who can change something in it.
  The instructions themselves are reading content: Markdown, above the sheet,
  in a section each account can collapse.
- **Header navigation gives way before the title.** Where the content column is
  too narrow for title, sibling navigation and actions, `PageHeader` moves the
  navigation to its own row.
- **One primary action per scope.** Supporting work uses outline/ghost
  buttons; rare or exceptional actions live in a dropdown/overflow menu.
- Destructive styling appears only on the destructive action and its
  confirmation.
- Disabled transactional actions keep their blocking reason next to the
  control (helper or status text), connected with `aria-describedby` when it
  isn't in the accessible name.
- Icon-only actions require a localized accessible name and visible focus.

```tsx
<PageHeader
  title={t("queueOperations")}
  primaryAction={<Button>{t("generateQueues")}</Button>}
  secondaryActions={<Button variant="outline">{t("openJudging")}</Button>}
/>
```

## 4b. Web page surfaces and interaction patterns

**The page is a composition, not a stack of cards.** Start with the task,
reading order and scroll owner, then choose boundaries. The runnable contract
is `/design-system` → Page patterns; `PageLayout`, `PageHeader`, `PageToolbar`,
`SearchField`, `ListToolbar`, `SectionCard`, `TabBar`, `FormActions`, `Modal` and `SidePanelEditor` are the
shared implementations. Geometry lives in `styles/surfaces.css`.

### Choose the page before choosing its containers

| Task / real web examples | Composition | Width / scroll |
| --- | --- | --- |
| Scan, filter, compare, select: Users, Applications, Audit, Projects, Challenges, Enterprises, Activities and Accreditation/Presence | Header → optional tabs → search/filter toolbar → count/selection feedback → one table or drill-down list → pagination | `PageLayout` (content), max 1280 px, matching Users. Use `workspace` only when columns require more space. Document scroll. Never constrain a table tab to the width of its sibling form. |
| Read or edit one subject: challenge editors, compact catalogs | Header → optional category tabs → open sections → one save owner per form | `PageLayout width="reading"`, max 896 px. Fields themselves stay in one or two readable columns; never stretch a single text field across a wide dashboard. Document scroll. |
| Operate live data: queue operations, schedule grid, logistics analytics | Header → compact scope/data controls → operational surfaces | `width="workspace"`, available shell width. Document scroll unless simultaneous panes require a fixed workspace. |
| Judge while watching queue and evaluation | Header/scope controls → sibling panes; queue and evaluation are separate bounded units | Existing judging desktop breakpoint (`xl`): fixed viewport, `min-h-0` throughout, scroll only pane bodies, fixed pane actions. Below it, normal document flow. No page-scroll trap on small/zoomed screens. |
| A small amount of content | Same header and alignment, open content and useful next action | Do not center everything vertically, inflate cards or add filler descriptions. Empty space is acceptable. |

Application management and user/enterprise detail use the same 1280 px content
canvas as Users. A full route page does not mean unlimited
width: user detail needs its own route, header and tabs, not a stretched canvas
or a side editor. Libraries and Profile and account (`/settings/profile`) use the 896 px reading canvas;
project details and event settings use the 1280 px content canvas. Profile and account
(H28, #1083) is content-width tabs: Public profile, Mentoring, Attendance (RSVPs), Wallet (ticket and badge,
certificates) and Account (personal details with photo and meals, email/password/GitHub rows,
roles, danger zone). A single-line control is never paired in a row with a `Textarea` (its 64 px minimum is a separate token, so the two edges never line up): the dietary select and notes stack. Account is identity and sign-in (photo, names, email, security, active devices, roles, danger zone); Preferences holds language, shirt size and dietary answers. Account and Public profile lead with the same identity row (photo, name, email). Public profile keeps its fields in view while sharing is off, disabled, so people see what sharing would show; the master switch is a bordered row and the visibility switches a quiet divided list. Each is a run of open sections divided by hairlines; a section the tab
label already names has no heading of its own; never a second navigation rail beside the app sidebar. Ticket and badge are the
only bounded objects. Each editable section owns its `FormActions` (sticky only for the long
public profile); tabs stay mounted while hidden, so switching keeps drafts, and a tab with
unsaved edits carries a dot. No disclosures: roles, capabilities and the danger zone are
shown expanded. Field grids follow the column's width with container queries (`@container`,
`@xl:`), not viewport breakpoints, so a narrow column never squeezes two fields side by side.
Project details and event settings group project content and challenges, or category
navigation and settings. Keep individual form fields and descriptions readable within
that canvas. These contexts use bounded SectionCard surfaces with plain rows
inside; avoid nested cards around each person, link or challenge. Neither route name nor settings category chooses width.
Activities and Accreditation/Presence share this 1280 px canvas, including
their tabs and control alignment. A scanner may be compact within that canvas;
it does not give the destination a different outer width.
Reserve the workspace canvas for simultaneous operational panes or columns that
actually need more room. Restrict individual text/form groups, never table tabs. Verify the last column is visible at
normal desktop widths before accepting a layout. Horizontal scroll is for a
genuinely narrow viewport or an exceptionally wide operational grid, not an
artificial reading-width container.

The shell supplies horizontal margins (16 px mobile, 24 px from `sm`) and top
clearance. Page blocks share a 24 px rhythm. Within a block use 16 px, between
closely related values/controls use 8 px; independent form groups may use 32 px.
Align labels/control tracks, not the bottom of helper text: multi-column field
grids use start alignment (`grid items-start`) so one field's help or error
never shifts its neighbours' label or input. Rows and tables
retain their compact established density. Do not add a second inset wrapper
around a `PageLayout` or override its width for visual guesswork.

### Reusable compositions and ownership

Use the app composition layer over shadcn/Radix primitives. The primitives own
keyboard navigation, focus, portals and control behavior; compositions own
alignment, width and slots. Pages retain domain queries, permission checks,
URL state, validation and mutations. Do not duplicate primitive behavior or
build a universal page component with domain flags.

| Component | Shared contract |
| --- | --- |
| `PageLayout` | Content 1280 px, reading 896 px, or a genuinely wider operational workspace. One canvas; shell owns viewport padding. |
| `PageHeader` | One page title with optional real identity, metadata/state and page actions. |
| `SearchField` | Labeled search input, decorative search icon and accessible clear action that returns focus to the input. `/` focuses it (§9). |
| `ListToolbar` | Users-style broad search, shared `FilterMenu`, trailing view/export actions and optional feedback; applied filters form one horizontally scrollable row directly below search. `stackActionsWhenNarrow` keeps search beside its filter trigger and moves wide trailing actions to their own row when the toolbar is narrower than 42 rem. It measures the toolbar, not the viewport: the sidebar takes its share of a mid-width window. |
| `PageToolbar` | Lower-level labeled control region for specialized operational controls that do not fit the list composition. |
| `TabBar` | One segmented selector using Radix Tabs. `full` distributes width; `content` hugs labels. Same selection/focus behavior. |
| `SectionCard` | Common heading/state/actions/body; `plain` for related open sections, bounded default for independent objects. |
| `FormActions` | Actual save status first (empty until the first change), secondary actions then Save last; one pending spinner, owned by the submit button. Save is the scope's ⌘S target (§9). |
| `Modal` / `AlertModal` / `SidePanelEditor` | Shared geometry and focus/close behavior; content-driven size. Domain dirty/pending guards remain with the editor. |

Users and application responses consume `ListToolbar`; the generic `DataTable`
uses `SearchField` within `PageToolbar`. Event settings and profile share
`FormActions`. Specialized compositions may differ in content while retaining
these same controls and alignment contracts. The playground uses the actual
components and local synthetic operations, so examples can be interacted with.

### Side-by-side columns share one baseline (hard rule)

Whenever sections, cards or panels sit beside each other (a page's main and
side columns, a two-column grid, a list next to its detail), their headings,
heading rules (hairlines), box edges and first rows start at the same height in
**every state**: with and without a heading action, loading, empty, failed
(an error box replaces the rows, not the heading) and at every width where the
columns are side by side. A heading's height never depends on what it holds:
`PageSection` fixes it inside the rule, so an action button cannot push one
column's hairline down. Form fields side by side follow the same rule: a
field's error or hint grows only its own cell, and `FormItem` packs its label,
control and message to the top (`content-start`) so a taller neighbour never
pushes them apart. Check a new side-by-side composition by measuring the
rules in a running browser, in each state, and keep a Playwright check
(`e2e/browser/company-section-alignment.spec.ts` and the password fields in
`e2e/browser/settings-layout.spec.ts` are the models).

### Form builders and selection groups

A builder distinguishes ownership from presentation: a section bounds its
questions; each question has a compact toolbar (drag handle, field type and
secondary actions) above its editable content. A subtle dashed section boundary
is a drop destination, not an extra decorative card. Empty sections keep a
visible destination. Use the existing Stats/questionnaire drag primitives,
keyboard sorting, placeholder and floating preview rather than a second drag
interaction. The section title editor is its header, with the handle beside it;
never repeat it in a second title bar. A question opens from its whole card,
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

### Chrome budget: two rows above content

A list page spends at most two rows on controls before its content:

1. **Header row**: title, then the section's sibling-route navigation inline
   (`PageHeader` `nav` slot; Home, Help desk, Projects, Contacts), then the
   page actions at the trailing edge. On narrow screens the navigation wraps
   under the title.
2. **Toolbar row** (`ListToolbar`): `[scope] [search] [filters] [view/action]`.
   What the list shows (My requests / Open, days of the schedule) is the `scope`
   slot, a segmented `TabBar`, not a row of its own. A second level of tabs
   outside the toolbar is not allowed. The schedule's day selector is the
   calendar's sticky header.

Controls with the same function share one style: segmented for "what am I
looking at", outline button for "refine" (Filters), and no button that merely
repeats the active state (Today appears only when it moves you somewhere).

### Headers, controls and tabs

- A destination has one `PageHeader` and one `h1`. Title and data start at the
  same edge; the mobile header reserves the sidebar trigger. The header has
  no colored band, border, shadow or surrounding card. Use the same hierarchy
  for lists and records. Keep the title visible when its actions wrap.
- No decorative page symbol by default. `leading` is a real record identity
  (logo/photo); section icons need a concrete recognition or state purpose,
  rather than merely matching the heading's noun. Omit redundant symbols and
  icon-only section headers. Never fabricate avatars.
  When the reader may edit that image (user staff on a person's record), the
  avatar itself opens a small change/remove menu, marked with a camera badge;
  it never carries other page actions.
- Status belongs next to the subject it describes. A count is neutral text
  with tabular numerals; email/date/ownership are metadata. A description only
  earns space when it explains policy, risk, consequence or an unfamiliar state.
- Header actions affect the page/record. `PageToolbar` controls affect the data
  immediately below. Search first, filters next, view/column settings last.
  On mobile they wrap or become labeled icon controls; filter chips occupy
  their own horizontally scrollable row. Never hide the only way to clear filters.
- Selection actions replace/augment the data toolbar only while selection
  exists, with its count. A row's actions belong to its trailing cell/menu;
  avoid a second primary action competing with page creation.
- `TabBar` uses the statistics selector's segmented treatment everywhere.
  `width="full"` (default) distributes tabs across the useful width;
  `width="content"` hugs the tab labels and leaves room for adjacent controls.
  Width is the only visual variant; never reintroduce an underlined second style. Tabs select sibling
  views of the same subject; they are not headers, filters, or action buttons.
  Keep the page header above them. The selected tab already names the panel:
  do not repeat it as an immediate `h2`; give distinct subsections their own
  headings. Statistics phase uses `width="content"` in its control row. Use a route for a different subject/workflow.
  The challenge editor (H44) opens with the record hero (`HeroBleed`, as a
  project does); below it, and in the creation form, it is laid out like
  Profile and account: content-width tabs (Content, Judging, Winners,
  Publish) over open sections divided by hairlines, a dot on a tab with
  unsaved edits.
  Record management pages with several distinct views (company: Summary, Profile,
  Judges, Members, Stand tags) keep the header (the company page's is a `HeroBleed`
  with its logo tile) fixed above the `TabBar` and
  render each tab as a single column of open sections (hairlines, no nested
  cards). A tab's only section carries no title; sections that differ from the
  tab name keep theirs. The selected tab is synced with `?tab=` through
  `useUrlTab`, the bar scrolls the selected tab into view on a narrow line, and
  panels crossfade (§2). Do not force tabs onto a record with one view.
- Tabs stay on one scrollable line; never wrap or clip their last item. Event
  settings does not add a second vertical rail beside the app sidebar:
  `/settings/event` is a plain list of the sections the caller may manage, and
  `?tab=<section>` opens one section with a back link in the header context slot; a section's own views
  stay horizontal tabs. Settings forms are titled blocks of rows
  (`SettingsSection` with `RowGroup`), title beside the rows from `md`, on the
  open page without an outer card, with one Save per section. The same layout serves desktop and mobile. Use
  meaningful labels and keyboard arrow navigation. Deep links, per-category save
  scope and the dirty-section guard (links, browser Back and unload) are
  retained (#932).

### Creation, reading and editing

| Interaction | Surface and behavior |
| --- | --- |
| Create/edit one bounded record from a list (room, schedule item, invite, announcement) | `SidePanelEditor`; retain list filters/selection/scroll behind it. Its header and action footer stay fixed, its body scrolls. One save/submit owner. |
| Short creation with a few related fields, a decision, or acknowledgment | `Modal` only if it fits a short interaction. A modal is not a miniature settings page. |
| Destructive or irreversible operation | `AlertModal`, name the target and consequence; cancel is secondary, only confirmation is destructive. |
| Multi-section creation/editor, deep detail, version history, shareable workflow | Dedicated route, e.g. challenge creation, project details and application builder. Navigate with a real link where possible; keep native browser history useful. |
| Secondary explanation/detail attached to a section | Explicit inline disclosure. Large expansion/collapse preserves the trigger's viewport anchor. |
| Supplementary information on pointer hover | Tooltip for a short nonessential label, or a focus/click-operable popover. Never put required data, row actions, editing or the only explanation of an error behind hover. Touch uses explicit activation. |

Creation and editing share field ordering and save behavior; editing pre-fills
existing values rather than introducing a second custom form layout. A panel
may contain open groups, never stacked bordered cards for every field group.
Keep actual multi-record objects independently bounded when ownership matters.

### Overlay geometry and content ownership

- The live statistics activity chart can expand to the viewport minus 32 px,
  using the shared modal focus and close controls. This is a focused read-only
  chart view, not a record editor.
- The CV viewer is the other read-only document view: up to 1152 px wide and
  the viewport height minus 32 px on desktop, the whole screen below `sm`,
  with the PDF as its only content.
- Modal `sm`: 384 px, short confirmations/decisions; `md` (default): 512 px,
  compact forms. `lg`: 672 px, exceptional paired fields/review content; `xl`:
  896 px, existing specialized review tools only. Larger sizes are not a
  license to move a route into a dialog. Width is always capped by viewport
  minus 32 px, height by `100dvh - 32px`; body is the only scrolling region.
- Side editor sizes: `default` 512 px for a compact record; `wide` 672 px for
  paired fields / rich text (Schedule and Announcements); `expanded` 896 px
  for an editor with a genuine adjacent preview. Choose by content, not by
  making every panel wider. Deep multi-domain records such as user detail
  stay full route pages (`PageLayout`, 1280 px content canvas), never side editors.
  All panel sizes use a desktop inset of 12 px on top/bottom/trailing edge and
  8 px overlay radius. Below `sm`, full viewport width and `100dvh` height,
  no decorative gap or rounded desktop frame. Body has 20 px padding; header
  and actions stay outside its scroll. Footer respects the bottom safe area.
- Dialogs and side panels are placed with insets, never a resting `transform`
  (see Lists that open).
- Both use the shared overlay/backdrop, close affordance and focus management.
  Clicking outside, Escape, X and Cancel all dismiss through the same open
  change handler and restore focus to the trigger. Alert confirmations treat
  a backdrop click as Cancel; it never executes the destructive action.
  A pending confirmation cannot dismiss while its mutation is in flight. A dirty editor must not silently
  discard input: retain it or use the existing discard guard. Pending writes
  cannot submit twice. Do not automatically close on a failed save.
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
- Essential header controls wrap in header flow on narrow screens rather than
  covering the title. Menus/comboboxes use the nearest overlay scope and keep
  their keyboard behavior; no hand-built nested portals or stacked editor modals.

### Persistent actions and save feedback

| Situation | Action placement / feedback |
| --- | --- |
| Short form fully visible with its submit action | Normal-flow footer. No floating bar needed. |
| Long page editor/settings category | Sticky footer inside the owning form/section (`stickyFooter` / `.form-action-footer`), opaque surface and top hairline. Save and persistent `SaveStatus` travel together. Respect safe areas and allow focused final fields to scroll clear. |
| Side editor / fixed operational pane | Fixed footer outside the scrolling body; no nested sticky bar. |
| Long, frequently extended operational table | Keep its existing compact trailing sticky create action (Schedule/Rooms). Do not add a floating create button to every short/paginated catalog. |
| Immediate cell edit / autosave | Show saving/saved/error at the cell or its shared scope, not a page-level claim that unrelated data is saved. |

The first-visit cookie notice floats over the viewport, so it publishes its
footprint as `--cookie-notice-inset` on `<html>`. The page reserves that space
(`body` bottom padding), and anything sticky or floating at the bottom edge
adds it to its offset (`.form-action-footer`, Schedule's create button), so a
primary action is never hidden behind the notice at any width (#1179).

`FormActions` places the scope's current save status at the leading edge;
secondary actions (Cancel/Reset) and the primary Save follow at the trailing
edge, with Save last. At narrow widths the groups wrap without changing this
reading order. The button owns the pending spinner; the adjacent state text
does not duplicate it. Autosave without a button keeps its own indicator.
This is the shared action-bar anatomy, not a per-page choice.
Nothing is shown until the first change, also when a saved draft is reopened: a
"Saved" nobody caused reads as a claim about work not yet done. A real edit becomes
unsaved; request start becomes saving; only a successful response becomes saved.
`useSaveMade` owns this rule for `SaveStatus` and the judging form, and the
live region stays mounted while empty so later states are announced. Failure retains the
input and shows an inline error, plus optional toast. Never show saved merely
because the button was clicked. A category's sections share one form,
transaction and dirty guard; independently saved resources retain their own
owner. Do not attach an independent save button to each cosmetic subsection.
Unsaved navigation uses the established guard. Conflict/offline feedback may
only claim these states when the underlying save flow detects them; it must
explain the available retry/reload path, never silently overwrite another edit.

### Cards, rows, badges and feedback

- Use an open `SectionCard variant="plain"` for related content or fields on
  the same subject; spacing and headings supply hierarchy. Use a bounded
  surface for a selectable object, an independent operational pane, comparative
  table, metric or object with a distinct lifecycle. Use `StatCard` for a metric.
- No card inside a card merely to label a subsection. Use open groups, rows,
  inset spacing, or a quiet hairline/wash when ownership needs a boundary.
  A headerless `SectionCard` must not render an orphan top separator.
- Badges communicate a meaningful categorical state (pending, confirmed,
  published, paused, conflict), with a localized label and semantic tone.
  The default presentation is a quiet label with a semantic marker, without a
  border, tinted background or capsule padding. The marker is the tone dot, or
  an `icon` in its place when a glyph names the state better (trophy, lock,
  sync). A state always has exactly one marker: a bare label reads as stray
  text and loses its tone, and a dot beside an icon repeats it. Text that
  needs no marker is not a state: render it as ordinary (usually muted) text.
  Do not repeat the same state through a dot, border and background at once,
  or beside a heading or description that already says it.
  Operational status labels use foreground contrast and the label type scale.
  Adjacent states retain individual dots and enough spacing to read as separate
  facts; removing their capsules must not turn them into muted running text.
  The narrow logistics directory uses drill-down rows so its states stay visible
  alongside identity rather than outside a horizontally scrolling table.
  Static names, dates, preferences, roles listed as metadata, mandatory flags,
  descriptions and quantities are text. Filter chips are controls, not badges.
  When a state-specific action already names the state (for example, **Discard draft**), show the action instead of
  a duplicate state badge; retain badges for states without an available action.
  Never rely on color alone or turn every attribute into a pill.
- A collapsed object has a visible disclosure control; essential state and
  next action stay visible. Actions inside a row stop row navigation and stay
  keyboard/touch reachable. Hover can strengthen affordances, not reveal the
  only route to the action.
- Toasts acknowledge completed actions without moving focus. Brief success
  may arrive compact; supplementary detail can expand on hover/focus. A toast
  with an action opens expanded and stays long enough to discover/use it;
  a long/essential explanation opens expanded too. Touch must not need hover.
  Use an action only for a real Undo, Retry or relevant destination. No pretend
  Undo for an irreversible operation. Critical failure, conflict and partial
  batch results remain inline/durable; a toast is never their only channel.
- Toast headings identify the action, bodies explain the outcome. Reuse the
  shared adapter's queue limits, reduced motion, focus behavior and localized
  copy. Do not add per-page toast renderers.

### Audit coverage and maintained exceptions

The shared page canvas is applied across the list, record, settings, participant,
sponsor, audit, logistics and queue routes. Users retains its audited desktop
layout; its toolbar now has the common semantic boundary. Event/profile forms
use persistent save ownership; challenge editors and application settings use
open sections and the common sticky footer. Announcement editor groups are
open inside the side editor. All shared modals/panels consume the same geometry,
and all shared category tabs use the same presentation.

Judging deliberately keeps its fixed desktop split workspace. Permissions keeps
its role tree/editor split. Verification keeps a small centered acknowledgment;
public/auth pages and TV/kiosk surfaces have their own existing contracts.
Specialized application-review tooling retains its dedicated rich review modal
and file viewer; this does not establish a default for new detail workflows.
Its desktop file viewer shares Statistics' dnd-kit sensors, grip, full-size
DragOverlay, destination placeholder and reduced-motion policy. Dragging previews
the destination and moves the adjacent modal to make room before drop; cancel
restores the committed position. Keyboard Space/Enter picks up and drops,
Left/Right chooses a side and Escape cancels the drag without dismissing the
review. File fields retain their empty viewer slot when no file was uploaded.


Validate any change with multiple adjacent records, empty and filtered states,
loading/error/saved/dirty states, keyboard and pointer, both themes, and desktop
and narrow screenshots. Shared geometry is not evidence that every domain flow
has identical semantics: preserve permissions, state transitions, draft scope,
and specialized operational behavior.

## 5. Component decision logic

**Summary: the shared library is canonical — pick by job, extend by props,
never fork. Decide *whether* something is a dialog before deciding *which*
dialog. Inventory: `apps/web/README.md`; representative live examples in
`/design-system`.**

Shared dialogs and sheets (H55) use the shadcn New York/Radix backdrop:
`bg-black/50`, without backdrop blur. Dialog content uses the opaque `bg-popover`
surface so underlying page text cannot interfere with the dialog. Both backdrop and content use
`z-index: 50`; the portal renders the content after the backdrop.

### Is it a dialog at all?

A dialog is an **interruption**: it steals focus, hides the page behind it,
cannot be linked to, cannot be reopened where the reader left it, and has no
room to grow. Reach for one only when the interaction is short, self-contained
and genuinely modal — a confirmation, a single decision, one short form.

Everything else has a better home. Work down this list and stop at the first
match:

| The content is | Use | Not |
| --- | --- | --- |
| A record's own detail — several sections, its own data, something a reader will link to, come back to, or read alongside a list | A **route** (`/thing/[id]`, or a detail pane beside the list) | A `Modal`, however big |
| Secondary detail that belongs *with* a section and is only sometimes wanted | Inline disclosure (`Collapsible` / `Accordion`) inside the `SectionCard` | A dialog opened from a row |
| A whole alternative view of the same page's subject | A `TabBar` sub-view (§4) | A dialog per view |
| A focused record editor that benefits from keeping the parent list visible | `SidePanelEditor` | A modal that turns into a scrollable mini-page |
| One short decision, confirmation, or small form | `Modal` / `AlertModal` | A route for a two-field form |

Two smells that mean a dialog has outgrown itself: it scrolls internally on a
laptop, or it contains its own tabs, its own list *and* its own form. Both mean
it should have been a route.

### Side-panel editor anatomy

**A focused editor is a companion to the current page, not a replacement for
it.** `SidePanelEditor` opens from the right on desktop with an inset, rounded
sheet, preserving enough of the parent list or workspace to maintain context.
Its title/description header and action footer stay fixed; only the form body
scrolls. The trigger belongs at the trailing edge of its action group so the
direction of travel (page → panel) is visually predictable. On narrow screens,
the same primitive may use the platform's full-height sheet behavior rather
than squeezing a desktop panel into the viewport.

**Never put a table, a live-updating list, or a record's primary content in a
dialog.** A queue, a roster, a set of results are things people scan, sort and
return to; behind a modal they can't be linked, shared, or kept open next to
anything else.

### Which component

| Job | Use | Not |
| --- | --- | --- |
| Confirm an irreversible/destructive action | `AlertModal` | `Modal` with a red button, `window.confirm` |
| A short, self-contained dialog that passed the test above | `Modal` (controlled or `trigger`) | Hand-rolled Radix Dialog; anything the table above sends to a route |
| A single-record editor opened from a list or workspace | `SidePanelEditor` | Recreating a right sheet's focus, close, header and footer behavior in a route component |
| Report a failed load/submit in place | `ContextualError` (+ retry) | A toast alone |
| Inline notice about the surrounding content (error, warning, success) | `Alert` with `variant` `destructive`, `warning` or `success`, plus `AlertTitle`/`AlertDescription`; one tint (`/40` border, `/10` fill) for every tone. Keep the role the situation needs (`role="status"` for non-urgent updates) | Hand-rolled `border-warning/40 bg-warning/10` boxes with their own opacities |
| Confirm a completed action | Toast (Sileo) | A modal interrupting the flow |
| Communicate entity status | `StatusBadge` with a `tone` and its dot, or an `icon` replacing the dot (queue states: `QueueStatusBadge`); `StatusDot` is the shared quiet dot/label presentation. Neither needs a pill or outline. | Colored prose, custom pills, badges for static metadata |
| A dashboard metric | `StatCard` (delta/footer slots for meters/sparklines); compact definition lists for supporting scanner totals, with the primary count emphasized | An identical card for every supporting count |
| Comparative data, sorting, bulk selection | `DataTable<T>` | Custom table markup |
| A horizontal tab bar | `TabBar` (scrolls itself when the triggers outgrow the container) | Bare `TabsList` with a per-page `overflow-x-auto` wrapper or `flex-wrap`, which the fixed pill height clips |
| A group of adjacent actions | `ActionGroup` (wraps with the shared 8 px gap) | Repeated per-page flex/gap wrappers with divergent wrapping |
| An icon-only action | `IconButton` (localized `label`, token-backed hit area) | A bare `<button>` or `Button` with a hand-written `size-*` override |
| A combobox/multi-select inside a `Modal` or `SidePanelEditor` | `MultiSelect`/`UniversityPicker`/`UserPicker`/`EntityCombobox`, with no extra props | A hand-rolled `absolute` list, which the dialog's scroller cuts |
| An interactive overlay inside another overlay | Use the shared `DropdownMenu`, `Select`, or `Popover`; their content stays in the nearest overlay scope (see Lists that open) | A body-ported child that steals focus, clips, or makes the parent dismiss when its trigger is clicked again |
| Pick one row from a table-backed list (users, enterprises, activities, …) | `UserPicker` (server-searched) or `EntityCombobox` (client-filtered, already-fetched list) | A `Select` dumping every row flat — unusable once the table grows past a handful of rows |
| A set of same-shaped objects users drill into (esp. mobile) | Cards / drill-down list rows | A horizontally scrolling table |
| Zero-state | `EmptyState` (title, optional line, one direct CTA) | Prose explaining where to navigate, or an icon in a tinted circle |
| Long-form save feedback | `FormActions` + `SaveStatus` (`lib/save-state.ts`), sticky within the owning form | Silent autosave, per-section save buttons |
| Application-template fields (any kind) | `TemplateFieldControl` — the single renderer both applicant form and staff review use | A second field renderer |
| Gate UI by permission | `useCan(cap)` | Checking `me.role` |

The primitives layer (`components/ui/*`, shadcn) keeps vendored behavior and
structure. Its token-backed visual defaults are maintained as part of the web
design contract, so control geometry and interaction states may be aligned
there; domain behavior never belongs in the primitives. Project-specific
compositions wrap them in `components/common/`. If a widget is needed twice,
it moves to `components/common/` — one canonical component configured by props,
never a forked second version.

### Lists that open (select, menu, combobox)

A list belongs to the window, not to the panel that holds its trigger. It may
extend past a dialog's edges; it is never squeezed, cut or given its own tiny
scroll because the dialog is short.

- Use `Select`, `DropdownMenu`, `Popover` or the shared pickers. Never position a
  list by hand (`absolute` + `z-50`).
- The overlay only provides the focus and scroll-lock scope (the portal
  container). Never pass it as `collisionBoundary`.
- A panel that hosts lists is `overflow-visible`; its body scrolls, the panel
  does not. Center or dock a panel with insets (`inset-0 m-auto`, unequal
  `left`/`right`), never a resting `transform`: a transform makes the panel the
  containing block of its lists.
- A `Select` in a dialog, confirmation or side panel uses item alignment, so a
  list that fits neither above nor below its trigger covers the trigger and
  still fits the window. In a popover or menu it is trigger-anchored.
- A list is capped by the window (Radix's `available-height` and
  `available-width`), and long option names wrap.
- Verify in a real browser at 390 px and desktop, from the **shortest** dialog
  that uses the control, with a long option name
  (`e2e/browser/overlay-lists.spec.ts`). jsdom has no layout and cannot see this.

## 6. Tables, forms, and states

**Summary: keyboard-real rows, labeled search, visible save state,
skeleton loading, contextual errors, one-CTA empty states.**

Tables and lists:

- Narrow table lists are open on the canvas with quiet row separators.
  Lead with the record name and its supplementary identity, such as an email.
  Show status and compact, wrapping metadata next. Keep field labels next to
  their values, and use the panel for actions that need more editing space.
  Keep the mobile sort control sized to its label.
- A native `<button>` is only for whole-row disclosures, sortable headings,
  selectable cards, drag handles and menu items; it carries `button-interaction`
  (or its own ring) and a 24 px target. Ordinary actions use `Button`/`IconButton`.
- Navigation rows are links or fully keyboard-operable controls with focus
  styling and an accessible name — never mouse-only `onClick` rows.
- Search gets a real label (persistent or visually hidden), a clear action,
  and a result count — placeholders are not labels.
- An empty dataset and zero filter results are different states; the filtered
  one offers "Clear filters".
- No two columns in one table share a header: a repeated header makes sorting
  do two different things depending on which one is clicked (#299).
- A sort heading click sorts by that column alone (ascending → descending →
  off); Shift+click adds it as the next tiebreaker (or flips/removes it),
  keeping the other keys. With more than one key each sorted heading shows its
  priority number, and once any sort is active the headings carry a tooltip
  explaining Shift+click. `aria-sort` stays on the primary key's header.
- A table adapts to its own width, not the viewport: `DataTable` switches to
  `renderMobileRow` rows when its container is narrower than 48 rem (the
  sidebar makes a mid-width window narrower than its breakpoint suggests).
  Only the active layout is mounted: the width is measured after layout, and
  until then (server render, first paint) both are emitted and CSS-switched so
  hydration matches.
  Those rows have no headers to click, so a table with sortable columns shows
  a field picker plus an ascending/descending toggle above them, sharing the
  table's persisted sort (the picker edits the primary key).
  A fixed-layout table keeps a minimum width (14 rem per unsized column plus
  the sized ones; a percentage column counts 9 rem) and scrolls rather than
  letting a flexible column collapse under its neighbor. Size a status column
  for its longest translated label.
- Row context actions go through `DataTable` `rowActions`, which renders
  `RowActions`: icon buttons with their name on hover, at most three slots,
  and beyond three actions two buttons plus a "⋯" menu. The column is sized
  from the busiest row. Text (`showLabel`) is only for a row's single action
  that applies at once and has no self-explanatory icon (revoke, undo). Don't
  hand-roll buttons or menus there; a drag handle or a primary claim button uses `rowControl`, which declares
  its width.
- Sibling tables with the same columns (grouped lists) declare column widths,
  so they line up.
- Record metadata in a header is label + value (`Grants` muted, `Participant`
  in foreground weight), not a lowercase sentence fragment.
- Bulk actions appear only after selection and state what set they affect.
- Wide operational tables preserve readable column widths and scroll
  horizontally instead of compressing every field into an overlapping grid.
  Long free-text cells may truncate to preserve dense table geometry. When a
  cell's content overflows, the cell shows the full value on hover, becomes
  keyboard-focusable and opens it on focus or press; its accessible name remains the visible cell
  text. Use wrapping or clamping when the column allows it. Row actions stay in
  a stable trailing column. Primary create actions for a table align to that
  trailing edge, close to the side-panel origin.
- User tables keep the visible name as the identity label. A small `UserAvatar`
  leads the name cell, decorative beside the text: the real account photo when
  available, otherwise the same deterministic HackUDC mascot and background used
  in profiles, mobile and social sharing. Keep its size consistent across rows.
- An inline-editable grid navigates like a spreadsheet: arrows move between
  cells, Tab/Enter commit and move, Escape reverts — and both the row-selection
  checkbox and the row actions are cells too, so nothing in a row needs a
  mouse. While a cell is *open for editing* the horizontal arrows belong to the
  caret, not to the grid, and ending an edit hands focus back to that cell
  rather than dropping it on `<body>`. A cell that can't be edited in the
  current state (a publish date on an already-shown item) renders as read-only
  text and drops out of the navigation order instead of offering a dead editor.
- Batch operations that can partially fail report a durable result panel
  (skipped rows + reasons), not only a toast.
- **Management tables follow Rooms** (`DataTable` with `grid`: Rooms,
  Enterprises, Badges, Announcements, Reports, Reviews, Invitations, Libraries,
  certificates and Company tags). The table sits open on the page under a tinted header, with
  hairlines and no frame or boxed controls in cells. Short fields are edited in
  place (`InlineTextCell`, `InlineSelectCell` on `editable` columns); state is a
  dot and label, with its date beside it rather than in a second column. Each row
  ends in a labelled Edit and a "⋯" menu (`EditableRowActions`), or in icons
  (`icons`) when the row has at most three actions. A view has one export button. Search, filters
  and the create action share one toolbar row; narrow screens show the name, one
  line of metadata and the menu, with create in the page header. When the
  container gets tight, hide the least useful column instead of scrolling.
  Drop what a row cannot use: no Edit when nothing but the name is editable (the
  name is edited in place) or when the record is closed, and the one action the
  table exists for stays visible in its place (Review session, Mark handled).
  The programme sheet keeps its own frame, sticky header and frozen columns.
  Totals close the table in one row under a heavier rule (`TOTALS_ROW`), never in
  the header.
- In a table whose order carries meaning (a run-of-show ordered by time), a row
  is added *where it belongs*: a hairline between two rows reveals a "+" that
  inserts a draft row in that slot, and the slot supplies what the position
  already implies (its start and end), so the draft asks only for the name.
  Everything else is filled in the row itself once it exists; the full form
  stays available for the details that have no column. Every such gesture keeps
  a keyboard-reachable equivalent — a mouse-only affordance (double-click,
  drag) is an accelerator, never the only way in.
- A page whose primary action creates rows in a long table keeps that action
  reachable from anywhere in the scroll (a sticky button over the table's
  bottom corner), instead of only in the page header where a scrolled-down
  user can't see it. The table block keeps bottom padding so that button never
  rests on the last rows, and a table that scrolls sideways at narrow widths
  uses `.table-scroll-cue` (edge shadows toward the side it can still scroll).

Forms:

- Labels stay visible; placeholders hold examples, never instructions.
- Validate fields on blur, including telephone numbers and compound pickers. Do not wait for Submit or interrupt the initial typing. Revalidate on blur after correction; submission still validates the full form and focuses the first invalid control.
- Errors appear next to the field and are announced.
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

Loading / empty / error:

- Loading uses structural skeletons matching the layout they replace. On
  mobile, `components/skeleton.tsx` draws them as `Section`-shaped gray blocks
  that breathe gently (static under Reduce Motion) and the real content fades
  in; what a list already knew (a name, a photo) renders instead of a skeleton.
- A failed region keeps its error and retry in that region; toasts are never
  the only channel for a critical failure.
- An empty state adds an action only when the page has no other way out — if a
  persistent back/escape control is already on screen, don't repeat it (#299).
- `EmptyState` is a title, an optional line saying what is true or what to do,
  and at most one action. It takes no icon and has no tinted container: type and
  spacing carry the hierarchy. Say what is actually the case ("No applicant has
  completed the form."), not that something "will appear here". A bordered
  drop destination in a builder is a target, not an empty state, and keeps its
  dashed outline. A section that is empty under its own heading (landing and
  Home: challenges, sponsors) uses `<EmptyState inline>`: left-aligned quiet
  text with no vertical padding, so sibling sections never mix centered blocks
  with plain paragraphs.
- Confirmation and error pages (sign-up, verify email, link expired, account
  deleted) lead with their heading; they do not stack an icon in a tinted circle
  above it. Circles are for avatars, initials, presence dots and timeline markers.
- **Capability-denied pages render `<AccessDenied ask={t("…")} />` and nothing
  else** (`components/common/access-denied.tsx`, issue #298). The heading is
  the same everywhere because the fact is the same everywhere; the only
  per-page string is the ask, which names the access to request ("Ask an
  administrator for project access."). Never hand-roll a lock `EmptyState`, and
  never name a capability key in it. It is a rendering component, not a gate —
  the page keeps its own capability check and the API still enforces it.
- Non-capability empty states (no results, nothing yet, failed load) stay
  bespoke `EmptyState`s; `AccessDenied` is only for "you may not see this".

## 7. Information architecture

**Summary: a stable personal area for everyone + additive capability-gated
workspaces; nothing hides to make room. Implementation and full
capability→workspace mapping: [`navigation.md`](./navigation.md).**

- Personal area (always, for any authenticated account): Home, Schedule, My
  applications, My project, My queue, Inbox, Profile (with the Wallet inside). Concepts that
  aren't available yet don't become permanent empty nav items.
- Work area: capability-gated workspaces in the order organisers need them —
  People, During the event, Program, Sponsors, Oversight, Event setup. Each
  destination has one name, shared by its nav item and page `h1`. A
  participant who also judges keeps their personal queue *and* gains During
  the event.
- Keep the last workspace per device; order time-critical work above
  configuration during the event.
- Sidebar workspaces share one list with 4 px between destinations, matching
  the personal menu. Keep section spacing outside that list; do not add top
  margins to individual workspace headers. Expanded child links have a 4 px
  gap below their header.
- Counts and state communicate attention — not "Soon" badges.

## 8. Domain state models that must stay visually distinct

**Summary: these distinctions are business-critical; blurring them is a
product bug, not a styling choice.**

- **Internal vs communicated admissions decisions** (H14–H15): "accepted
  internally" must never resemble a communicated acceptance. Review → Outbox →
  Sent decisions are separate spaces.
- **Queue physical states** (H29–H40): Called → In room → Presenting →
  Scored. "Bring in" and "Start presentation" stay separate primary actions.
  Judging shows persistent collaborative save state (saving/saved/offline/
  conflict, who's editing, draft vs submitted, attribution of changes).
- **Scanner truth** (H22–H26): Ready → **Saved on this device** → Confirmed /
  Needs attention. A locally queued scan must never look like
  server-confirmed completion; pending device operations stay visible across
  navigation and restart.
- **Ticket vs badge** (H22–H23, H28): visibly distinct objects everywhere.
- **Import preview vs write** (H16): the preview visibly states it performs no
  writes ("Nothing imports until you confirm").
- **Mandatory vs optional notifications** (H51): mandatory categories render
  as a locked "Always on" row, not a disabled switch.
- **Delete vs anonymize** (H54): eligibility is checked first; the
  confirmation names what is retained and what access is revoked.

## 9. Accessibility

**Summary: keyboard-complete, labeled, announced, and never color-alone.**

- Keyboard: every interactive element reachable and operable; visible focus on
  buttons, rows, tabs, menus, dialogs; dialogs return focus to their trigger.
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
  clip it.
- Labels: all inputs labeled independently of placeholders; helper/error text
  associated via `aria-describedby`.
- Announcements: critical form errors and sync failures are announced; busy
  states are programmatically exposed and prevent accidental repeat submits.
- Never rely on color alone for queue, decision, connection, or scan state.
- Mobile text follows Dynamic Type at every size, including AX1–AX5: content
  text wraps and its container grows (no fixed heights or truncation around
  it). Primary row labels and choices release single-line limits when
  `isAccessibilityTextSize(fontScale)`; secondary metadata may remain one line.
  Only fixed chrome — the tab bar, React Native titles inside native
  navigation-bar items, overlays on the live camera — uses the shared cap in
  `apps/mobile/theme/dynamic-type.ts`, and capped single-line labels shrink to
  fit rather than truncate. Side-by-side label/value rows (`InfoRow`) stack
  the value under its label at accessibility sizes, and at any size when the
  value does not fit beside it.
- Charts expose exact values outside hover-only tooltips (table or text
  alternative for every chart).
- Pointer targets are at least 24×24 CSS px everywhere and 44 px on coarse
  pointers (§2 Controls); `axe` `target-size` must report nothing on the
  dense tables (`/schedule`, `/users`).
- Honor `prefers-reduced-motion`, `prefers-contrast: more` and
  `prefers-reduced-transparency` through the global rules in §2, not per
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

Rules:

- Never claim a browser or screen-reader command: ⌘F stays the browser's find,
  and ⌘L/⌘T/⌘W/⌘R/⌘P/⌘D are off limits. Extra modifiers (⌥, ⌘⇧, Ctrl on a
  Mac) never match, and IME composition is ignored.
- Single keys never fire while focus is in an input, textarea, select,
  contenteditable or textbox/combobox role; only chorded keys may.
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

## 10. Copy and localization

**Summary: every string lives in the i18n dictionary in es/gl/en; copy names
tasks and objects, never internals. Machine-enforced by `pnpm check:copy`.**

`scripts/check-copy.mjs` (part of `pnpm lint`) checks every i18next resource
under `packages/shared/locales/{en,es,gl}/{common,web,mobile,email}.json`:
every key carries **es / gl / en**, and copy never leaks story IDs (`H29`) or
capability-key syntax (`queue:admin`).

All translation resources under `packages/shared/locales/{en,es,gl}/` are
canonical runtime JSON and must be edited directly. The four namespaces are
`common.json`, `web.json`, `mobile.json`, and `email.json`; `check-copy.mjs`
validates their locale coverage and copy rules.

Writing rules:

1. Titles name the object or task.
   Do not add an eyebrow that repeats the title or labels an obvious preview.
   Keep a short label when it distinguishes a real state or identifies a metric;
   use normal capitalization and spacing rather than all caps or tracking.
2. Buttons use a verb + concrete object where ambiguity exists.
3. Descriptions explain only risk, consequence, policy, or an unfamiliar
   state.
   Toast headings name the action/event in two or three words (for example,
   “Añadir reto”). Use a single line for simple actions, confirmations and brief
   errors. Reserve title + expanded body for long messages or specific failures
   needing an explanation, and define a contextual heading for long
   feedback in all three languages. Never use a generic failure as a substitute
   for reviewing the operation's copy.
4. Placeholders contain examples, not instructions.
5. Avoid "below", "navigate", "manage", "seamlessly", "get started", and
   enumerations of visible content.
6. Never expose story numbers, capability keys, API concepts, or internal
   state names to ordinary users. Capability-denied states say "Ask an
   administrator for … access", not the capability key.
7. Preserve deliberate brand personality when it is specific and human — the
   cookie notice's political/Ursula joke is explicitly retained (localized and
   tokenized, but not sanitized).

Calibration examples:

| Instead of | Write / do |
| --- | --- |
| "Sign in to hackOS." | Omit — title and fields suffice |
| "Venue preview", "Pass preview" above an obvious configuration preview | Omit the eyebrow; retain labels that distinguish front/back or real/draft state |
| "Upload a standard logo and, optionally, an alternate logo…" above upload buttons | Omit; the upload buttons and fallback hint explain the choice |
| "No applications yet" + "This user hasn’t started any application form" | Keep only the empty-state title |
| "Choose a mode" below "Display mode" | Keep a screen-reader legend; omit the repeated visible heading |
| "Create rooms in Administration to start building queue views." | Empty state "No rooms yet" + **Create room** |
| "The accreditation scan capability is required." | "Ask an administrator for accreditation access." |
| "H19: lets each participant create…" | "Participants can create their own projects." |
| Generic "Pending" on an offline scan | "Saved on this device" |
| "Nothing to show" | Contextual: "No users", "No applications", "No results" |
| "Turn off" on mandatory queue alerts | Locked "Always on" row |

### Event time

Every date and time a person reads or types, on web and mobile, is the
**event's** wall clock: the timezone in event settings (H45/H47), delivered to
any signed-in account as `eventTimezone` on `GET /api/me`. It is never the
device's or browser's. This covers the schedule roster and its CSV export, the
schedule forms, every `DateTimeInput` / `DateTimeField`, and clock readings in
queue, presence and application views. Convert only through
`@hackos/shared/event-time` (`instantToWallClock`, `wallClockToInstant`,
`formatInZone`): Intl only, DST-safe (a wall time that repeats when clocks go
back means its first occurrence; one skipped when they go forward moves ahead by
the gap). Web reads the zone through `lib/event-time.ts`, mobile through
`lib/event-time.ts` (`useEventTimeZone`). Show a terse zone name ("CEST") next to
a time or column header only when the event zone differs from the device's;
otherwise add no label. Native mobile pickers only speak the phone's zone, so
`DateTimeField` hands them the event wall clock as device-local fields
(`toPickerDate`) and converts the answer back (`fromPickerDate`). Public pages
and the TV already format with the zone in `GET /api/public/event`.

On web there is one display path: `formatEventDate(value, language, preset)`
(or `eventDateFormat` for a reusable formatter) in `lib/datetime.ts`. It
follows the UI language and the event zone, never the browser's. Any stored
timestamp ("submitted", "created", "opens", "expires", a publish time) uses the
`dateTime` preset ("05 Jan 2026, 14:30"), so it reads the same on every screen.
Presets spell out their fields instead of `dateStyle`/`timeStyle`, because
browsers differ on the glue ("," versus "at"). Add a new named preset for a
genuinely different shape (compact `dayMonthTime`, chart buckets, `clock`);
do not call `Intl.DateTimeFormat` or `toLocale*String` for a displayed
timestamp. Only `datetime-local` input values use `toDatetimeLocal` /
`fromDatetimeLocal`.

## 11. Web specifics

**Summary: Next.js 16 + shadcn (vendored) + Tailwind v4 tokens; sidebar
workspaces with per-device persistence; conventions in
[`apps/web/README.md`](../apps/web/README.md).**

- File organization: when a route outgrows a single `page.tsx`, follow the
  "Page structure" rule in `apps/web/README.md` — split by independently
  meaningful parts (tabs, modals, decision logic), never by line count alone.
- Landing-derived edition identity; light and dark both fully supported via
  `next-themes`, following the system appearance by default — every screen must
  read correctly in both.
- Navigation: `lib/nav.ts` (`PERSONAL_NAV` + `WORKSPACES`) rendered by
  `AppSidebar`. Workspaces are collapsible groups; the expanded workspace
  persists per device (`localStorage` `hackos-last-workspace`); the icon rail
  and mobile sheet bypass the accordion so every item stays directly
  reachable. Route hrefs are stable — deep links and bookmarks must keep
  working; don't move routes for IA reasons.
- Primitives (`components/ui/*`) come from the shadcn CLI
  (`pnpm dlx shadcn@latest add <name> -y`) and are biome-ignored. Keep their
  behavior/structure vendored; token-backed visual defaults may be maintained
  there as part of the shared control contract. Wrap project variants in
  `components/common/`.
- The `/design-system` route previews the shared theme on representative
  primitives and widgets — check it before building UI.
- Errors from the API surface `ApiError.message` verbatim (already
  human-readable and localized server-side).
- Multilingual text fields show one writing locale at a time with the shared
  `WritingLanguageMenu`; filled locales carry a marker and the active locale a
  check. Do not fork expandable translation grids for individual forms.
- Domain models/pure logic live in `lib/<domain>.ts` with colocated
  `*.test.ts(x)` (vitest) — visual behavior that encodes state machines
  (workflow tabs, judging access, nav gating) is unit-tested, not just eyeballed.

## 11b. TV / kiosk surfaces

**Summary: one screenful, no scroll, no hover; sized in `em` off a measured
scale so the same view fills a 1080p panel, a 4K wall and a portrait totem.**

Venue screens (`apps/web/src/app/(public)/tv/`) are read-only, unattended, and
viewed from across a room. Full behavior in [`tv-screens.md`](./tv-screens.md);
the rules that bind UI work:

- **Never scroll the page.** `TvScreen` is `h-dvh` with `overflow-hidden`.
  Content that doesn't fit must shrink, window, or marquee — never rely on a
  scrollbar nobody can reach.
- **Size in `em`, not rem steps.** `TvScreen` sets the root font size from
  `useTvScale()`; a `text-3xl` inside it stays pinned to the browser root and
  ignores the screen entirely. Use `text-[1.75em]`, `p-[2em]`, `gap-[1em]`.
- **Nothing may require hover, focus, click, or scroll to be read.** Overflowing
  text uses `MarqueeText`, never a truncating ellipsis or a tooltip.
- **One shared top bar.** Every TV mode uses `TvHeader`; dense room grids use
  its compact variant instead of rebuilding brand, event name, and clock.
- **Announcements are content, not a TV mode.** An active announcement may
  temporarily replace the base view at full screen or occupy reserved space
  inside it. Embedded announcements never cover schedule, room, sponsor, or
  Wi-Fi content, and a null end keeps them present until deletion.
- **Assume portrait exists.** `TvScreen` reports `portrait`; stack rather than
  squeeze.
- **Set leading explicitly on anything that wraps.** `globals.css` puts a fixed
  `line-height: 1.25rem` on `body`; an `em`-sized TV paragraph inherits that
  20px line box and prints its lines on top of each other. `TvScreen` resets to
  a unitless leading — don't re-introduce a rem line-height underneath it.
- **QR codes are functional, not decorative.** Dark-on-light with a quiet zone
  (`WifiQr` carries its own white plate), generated locally — never through an
  external QR service, which both breaks on a venue with no uplink and hands the
  venue Wi-Fi password to a third party.
- **Data visualizations are silent and guided.** The connections graph
  (`(public)/tv/connections-view.tsx`) has no legend or stats row. A camera
  tours the network on a timer — overview, then one community at a time with
  its names and companies, the rest faded; there is no caption. Never hover, focus or roam. Labels are collision-free and capped,
  node positions stay stable between refreshes, the tour pauses while the page
  is hidden, and `prefers-reduced-motion` steps without animating. All
  people share one color and are sized strongly by degree; companies are their
  logo (negative variant on dark, neutral initial disc as fallback). Dark is the
  hero look, with a tuned light variant.
- Semantic tokens and both color schemes apply as everywhere else — venues run
  screens in both.

## 12. Mobile specifics

**Summary: Expo Router with a custom platform-adaptive tab bar, the system
Wallet button, native confirmations — plus offline-first scanner UX. Full
architecture: [`mobile.md`](./mobile.md).**

- **One token set, Apple look everywhere.** `apps/mobile/theme` is the only
  source of visual values; import from `@/theme`. Colors (`colors`) are UIKit
  semantic colors on iOS and the same palette as fixed light/dark pairs on
  Android (never Material You, never a Material ripple). `space` (4-pt grid plus
  the 6/10 UIKit half-steps), `radius` (`chip` 10, `control` 12, `container` 24, `sheet` 22,
  `full` capsule, `pass` 40 for the card a code is held up on, always with `borderCurve: "continuous"`). One radius per role:
  fields and glass controls `control`; cards, grouped sections, banners and
  floating menus `container`; modals `sheet`; buttons and badges `full`; a
  segment nested in a padded track is the track radius minus the padding
  (`chip` inside a `control` track). Circles derived from their own size
  (44 pt icon buttons, 50 pt glass buttons) keep half their side as the radius, `type` (Apple text
  styles, plus `compact` 14) and `motion` (durations and springs) are in
  `theme/tokens.ts`. Font weight stops at 700. Text is `AppText` (or `type.*`
  spread into a style); screens
  do not write font sizes, hex colors or radii. Android colors resolve at read
  time, so never freeze a `colors.*` value at module scope. Use
  `secondaryLabel` for readable supporting text; reserve `tertiaryLabel` for
  placeholders, disabled content and non-text decoration. Semantic label tokens
  adapt to Increase Contrast, and readable text on tinted surfaces uses that
  surface's matching `on…Surface` foreground token.
- **Content pages (activity, person, company) are flat (H55).** No cards,
  colored tiles, placeholder icons, date blocks or timelines on them:
  - A faint wash of the page's color (category, photo or logo) behind the content.
  - One heading (`SectionTitle`), one list (`PageSection` / `RowList`) and one
    row (`PageRow`, `components/page-section.tsx`): picture or logo when there is
    one, title, one line under it, chevron. `ProfileRows` (people, companies) and
    `ChallengeRow` are that row with its picture; never draw another. What belongs to a row
    is a compact row under it, never a pill.
  - Activities on a person or company are such rows (title, date and place).
    The timeline and its cards belong to the agenda only.
  - Long lists show three entries and open the rest in a glass sheet.
  - Controls float on glass; the title joins them once it scrolls away.
  - Web mirrors them with `components/common/page-section.tsx` (`PageSection`,
    `RowList`, `PageRow`, `LimitedSection`), `ChallengeRow` and
    `ActivitySection`; round controls use `ROUND_ACTION`. Below `sm` the
    timetable is the same clock, category timeline and card
    (`schedule-agenda-row.tsx`); wider screens keep the hour grid.
  A person's page (`ProminentSectionsProvider`) titles its sections in `title2` over a
  hairline instead of the secondary headline, and takes `ImageBackdrop strong`: a long, varied
  profile reads as chapters on a wash that is clearly theirs (#935).
- **A whole mobile form is the form card (H55, #935).** Creators and editors that fill the screen
  (activity create, help request, public profile, mentor profile) are `FormCard`
  (`components/form-card.tsx`): a card that rises over the page that opened it, its wash running
  under the foldable side column, grabber and centered title on the soft edge, X and checkmark as
  glass buttons at `useCardChromeTop`, rows padded clear of the column. Its own route wraps it in
  `RisingFormCard` (`transparentModal`, `formCardOptions` in `app/_layout.tsx`); a form opened from
  a screen pushes it through `/form-screen` (`FormModalShell immersive`). Never a `fullScreenModal`
  or a hand-drawn header for a form. Pickers it opens stay glass sheets.
- **iOS blur is one soft edge (H55).** Wherever content scrolls under floating
  controls or a title the app draws itself (detail screens, part-height sheets),
  use `TopEdgeBlur` (`components/top-edge-blur.tsx`): a light blur that fades out
  downwards. Draw the controls and title above it. No material slab, hairline,
  solid fill or hard clip, and no native bar added just to get a background. If
  the strength or reach is off, tune its height; do not swap the technique.
  Android paints the page color instead. Native large-title bars keep UIKit's
  own scroll edge effect.
  Android has no live blur there: pass the page's wash as `backdrop` so the band
  matches the page, and never give a content page an opaque header bar.
  The profile page (`ProfilePage`) has no native bar to take the system edge, so its band is
  `painted` on iOS too: the page's wash through the bar, then soft, never the pale material.
- **Mobile typography.** Auth headings and the shared `SCREEN_TITLE` style
  use the platform typeface and the mobile `type.*` tokens, like body text,
  controls and tab labels.
- **Settings rows are three primitives (Apple HIG lists).** `ToggleRow` (a switch),
  `InfoRow` (a value or a disclosure) and `MenuRow` (a value picked from a menu, shown as a
  pull-down: the value in body-size `secondaryLabel` and `chevron.up.chevron.down`) in
  `components/native-ui.tsx`. They share one shape: `space.lg` leading and trailing insets,
  `ROW_MIN_HEIGHT` (52), the label in `type.body`, an optional one-line subtitle in
  `type.footnote` `secondaryLabel`, and hairlines from `Separator` at the label's inset. A row
  whose label also opens a page shows a chevron after the label and a hairline divider before
  its control. Don't hand-build a settings row, and don't put an icon tile on one row of a
  group whose other rows have none.
- **Actions on a wash use the backdrop's tones.** Under `BACKDROP_INK`, `ActionButton` draws a
  plain action in `onBackdrop` (`onBackdropDestructive` when destructive) and a filled one as a
  light pill with `onBackdropInverse` text: the page's blue and red sink into the wash.
- **A pinned action floats.** An action held at the bottom of a wash page has no backing panel:
  a soft bottom `TopEdgeBlur` and bottom padding its height let the page scroll clear beneath it,
  and over a field it rides just above the keyboard.
- **One pressed vocabulary.** `PressableFeedback` (`feedback`: `row` highlight for
  list cells, `opacity` for text/icon buttons, `scale` for filled buttons and
  cards, `none` when the control draws its own) replaces ad-hoc
  `({ pressed }) => opacity` styles. Same springs on both platforms, Reduce Motion
  swaps the spring for a short fade, disabled is `pressed.disabledOpacity`.
  Pointer and keyboard (iPad trackpad, Mac, Android mouse): hover washes `row`
  with `colors.hover` and dims `opacity`/`scale` (`pointer.*` tokens); keyboard
  focus draws a 2 pt `colors.accent` ring (`focusRadius` matches the control,
  cleared on press). Touch and disabled never get either; custom controls use
  `usePointerState()` and `focusRingStyle()`.
  Navigation stays the custom `RouterTabs` shell with the overflow menu; this
  system does not change it.
- **Drift ratchet.** `pnpm check:mobile-tokens` fails when a file gains raw hex
  colors, `fontSize` or `borderRadius` literals beyond
  `scripts/mobile-token-baseline.json`. Migrating a file lowers its count; run
  `node scripts/check-mobile-tokens.mjs --update` to record it. Migrate a screen
  when you touch it. The font-size budget is zero (#1165); the guard checks
  numeric values in conditional branches too and rejects weights 800/900.
  Avatar initials sized proportionally to their artwork remain geometry-derived.
- **Design for width, not for a device.** Layouts answer to the window the app has
  now (compact < 600 dp, medium < 840 dp, expanded from 840 dp), never to a
  manufacturer, model or fold posture. Bound reading content (720 dp on smaller
  windows, 960 dp on expanded ones), not the entire tablet navigator. In large
  landscape windows (at least 1100 × 800 dp), `AdaptiveFrame` gives navigation
  the full display width and panes apply their own reading limits. Sheets keep
  their content cap. Every screen paints `colors.background` (stacks get it from
  `useTabStackScreenOptions` and the root navigator), never the fixed-black
  navigation canvas. Top-level titles share one bar row beside a side column
  (`useBarTitleOptions`). A capped form column in an expanded window starts at
  the leading edge under the native title instead of floating centered.
  Nothing may remount or reset on a resize, because foldables resize mid-task. Details in
  [`mobile.md`](./mobile.md#foldables-and-large-screens).
  iPad keeps bottom tabs in both orientations, never a sidebar. A foldable iPhone's
  side column is the system's own tab bar. Content reflows without remounting.
- **Tab budget is hard.** Every platform uses the custom Expo Router shell in
  `components/router-tabs.tsx`: iOS 26+ renders Liquid Glass surfaces, while
  earlier iOS and Android use the same geometry with solid surfaces. Five total
  destinations are rendered directly on compact screens; tablet-width layouts
  can fit up to six before using a separate `Others` circle. The complete route
  registry remains mounted so hidden screens stay routable. The direct group is
  a single finger-scrub surface: its
  selection lens moves under the finger on touch-down, follows it in both
  directions, and release selects the cell
  under the final finger coordinate, including a jump across several direct
  tabs. `Others` stays a separate native menu trigger.
  - **Participants** (no scan capability): schedule, queue, wallet,
    notifications, and **Account** are all direct because the set has five
    destinations. Queue remains visible before the first queue entry so its
    empty state can explain what to expect and expose the tutorial.
  - **Operators** (any scan capability or admin `*`): daily tools win the
    bar — schedule, **Scanner**, Activities (only with `activity:scan`),
    notifications — and the separate **"Others" overflow selector** holds
    the less-frequent personal tabs (Queue, Wallet, Account) and any queue
    operations destination as pseudo-tabs (`lib/tabs.ts`
    `primaryTabs`/`overflowTabs`).
- **The overflow selector is a separate circle that opens a dropdown, not a
  screen.** `Others` is a direct custom button, not a fake `role="search"`
  tab. It opens a native `MenuView` (`@expo/ui/community/menu`) listing the
  overflow pseudo-tabs with icon + localized label; the compact layout uses a
  64pt bar and circle, while tablet-width layouts use a slightly thinner 56pt
  pair. Both keep 16pt horizontal display padding so iOS SwiftUI and Android
  Compose share the same target.
- **Pseudo-tabs simulate tab navigation, with a dedicated contract**
  (`lib/operations-navigation.ts` `resolveOperationsNavigationAction`):
  selecting the section you're already in is a **no-op**; selecting another
  always uses `router.replace()`, never `push()` — a tab switch, not a
  stack push, so overflow screens never stack duplicates and back behavior
  stays sane. Direct tabs use the headless Expo Router tab state (`JUMP_TO`)
  and emit `tabPress`, preserving each tab's stack and its scroll-to-top/live-
  activity handlers. Within a section, deeper screens push normally on top of it.
  Normalize Expo Router route groups before matching paths (`/others/...`
  vs `/(tabs)/others/...`). Do not re-implement overflow entries as plain
  stack links — earlier versions regressed exactly this way.
- **Offline scanner UX is the flagship constraint**: scans persist to SQLite
  before any network call, replay in order with the persisted scan id as
  `Idempotency-Key`, and render the §8 scanner states. Business rejections
  (4xx) surface to the operator; network failures stay "Saved on this
  device" and never look done.
- **Native controls where the platform mandates them**: Apple Wallet uses the
  system `PKAddPassButton` (never custom artwork, per Apple's guidelines);
  destructive actions (delete message, sign out) use native confirmation
  alerts; lists use native section/grouped styling.
- **Navigation actions follow native chrome.** On iOS with native glass, route
  close/back actions use toolbar symbols, including title-less screens. A
  transparent header can own the controls without adding a visible top bar.
  Let the native scroll inset clear that toolbar once; do not add a second
  floating-button row. Floating controls remain for camera/modal surfaces and
  the platform fallback, aligned within their own safe-area coordinate space.
- Touch and layout: primary targets ≥ 44 pt; safe-area insets respected for
  fixed actions and scanner feedback; critical scan actions never depend on
  small overflow menus.
- **Android chrome is not iOS chrome, and the code has to say so.**
  `headerTransparent` / `headerLargeTitle` and `contentInsetAdjustmentBehavior`
  are iOS-only: on Android they leave a floating header over unshifted content.
  Gate those options on `process.env.EXPO_OS === "ios"` and let Android keep its
  opaque compact app bar, or pad the scroll content by the full header height
  yourself. Header-less Android tab screens draw edge-to-edge under a
  transparent status bar, so they need `AndroidStatusBarScrim` (`native-ui`) to
  keep scrolled rows from sliding behind the clock. Person and company profiles
  are the exception: their tinted hero runs to the top edge and content scrolls
  under the status bar with no band, as on iOS.
- **One Android header look.** Every Android bar leads with the 44pt glass
  back circle and a bold 22pt title on the page color, with no Material arrow
  or elevation: `nativeStackScreenOptions` gives native bars this through
  `AndroidStackBack` (so a screen that needs the default back passes
  `nativeStackScreenOptions.headerLeft`, never `headerLeft: undefined`, and
  keeps `headerBackVisible` iOS-only), and the drawn headers use
  `LegacyBackButton` / `AndroidDetailHeader`. Bar icon actions sit in the same
  glass circle (`LegacyGlassIconButton`), never bare.
- **Sheets, menus, alerts, switches, spinners and pickers are drawn Apple-style
  on Android, one shared implementation each** (H55, H59). Use `SheetModal`
  (`app-sheet.tsx`: scrim, 22 pt top corners, grabber, top edge below the status
  bar; `pageSheet` on iOS) instead of `Modal presentationStyle="pageSheet"`, so
  sheet content never adds the status-bar inset. Use `MenuView` from
  `app-menu.tsx` (UIKit menu on iOS, `MenuPopover` on Android) instead of
  `@expo/ui/community/menu`, `alert()` from `lib/alert.ts` for every dialog
  (including three-button ones), `AppSwitch`, `AppActivityIndicator`,
  `AppRefreshControl`, `DateTimeField` (wheel sheet on Android) and never
  `ToastAndroid`, `elevation`, `android_ripple` or `@expo/ui/jetpack-compose`.
  Text-cursor and selection colors come from the Android theme
  (`plugins/withAndroidAppleTheme.js`, needs a native rebuild).
- **Semantic colors resolve per platform, per scheme.** `theme/colors.ts` is the
  only place that knows which system palette a token comes from: UIKit's dynamic
  colors on iOS, the *same palette as an explicit light/dark pair* on Android.
  Material You was tried and rejected — its neutrals are lavender-tinted with
  almost no contrast between page and card, and its `*Container` roles look
  nothing like this app's tinted banners. Android tokens are read lazily against
  the current scheme, never resolved once at module load (that froze the palette
  to the scheme the app launched in), so avoid capturing a token in a
  module-scope `StyleSheet.create`. Text or icons on a tinted `…Surface` use the
  matching `on…Surface` token; the base tone is for a tinted mark on the
  ordinary page background.
- Mobile authentication (H4) shares the activity editor's language: the dark
  wash (white content in both appearances: a few shades lighter and bluer in
  light mode, the deep category wash in dark mode, as do the entry cover and the launch screen) with the app mark large
  and faint in a top corner. The wash stays still between the flow's screens:
  only the content slides, and the mark travels from the right corner (sign-in)
  to the left one (recovery). Recovery screens are also left
  by dragging their content to the right. The mark drifts very slowly while a
  screen is open (still under Reduce Motion). The event name is a leading title, one translucent
  card whose rows are the fields (leading symbol, placeholder as the name), a
  white capsule button, "Forgot password?" under it, and the account note at the
  bottom. A whole row focuses its field and nothing shifts with focus or typing.
  Fields are uncontrolled (AutoFill and suggested passwords own the text).
  Sign-in pairs `username`/`current-password` for the keychain; the form scrolls
  so the keyboard never covers the button. Submit stays enabled. Missing values
  are reported in their row and the first one is focused. A refusal shows the
  editor's `ErrorToast`, saying whether credentials, verification or the
  connection failed; wrong credentials also turn both field symbols red until
  typing. Each rejection shakes the card with an error haptic (no motion under
  Reduce Motion). Password reveal keeps a localized name and a 44-point target.
- The signed-out forms hang from the bottom over a footer of one height, so the
  button and the link under it ("Forgot password?", "Back to sign in") stay in
  place between screens.
- **Signing in opens the app (H4).** The button spins while the request runs.
  Once accepted the screen crossfades to the bare wash (the button never moves),
  where the app mark is drawn like a circuit while coming closer: the rim and tower as one line, then the inner
  tracks from the outside in, both sides at once, each ending in its node
  (`assets/images/iso-strokes.ts`). It flies past the edges while its hexagon
  opens as a window onto the first screen. The
  screen loads behind the cover, which waits for its data (6 s at most), so there
  is no loading state after the transition. The cover sits above modals, so a
  pending onboarding is what the window opens onto. Reduce Motion crossfades.
- **The launch screen is that cover at rest**: the white mark, 190 pt wide, on the
  wash's middle colour (`expo-splash-screen` in `app.json`).
- **Update required** uses the sign-in backdrop, drifting mark included: Emilia
  with an inked thought cloud full of question marks (still under Reduce Motion),
  and one button.
- **Onboarding is not a card to dismiss.** It takes the full screen, with no
  swipe, close button or Android back; only its own actions ("Later" included)
  leave it.
  It wears the activity editor's surfaces:
  a vivid category wash in both appearances (changing with the step) with its
  symbol large and faint, translucent cards and white text. Docked at the bottom:
  the ways out as quiet links, "Remind me later" always the last of them, then a
  round back button where there is somewhere to go back to and "Continue", which
  fills the row. The symbol drifts like the signed-out mark.
  Rejected answers use `ErrorToast`. Answering "No restrictions"
  removes the food options. It only scrolls when the step does not fit.
- **An Account page that edits an onboarding answer wears its step** (`WashPage`): the same
  category wash, faint drifting symbol and white large title on the page, with Back alone in a
  clear bar. RSVPs and Notifications (with its subpages) do; a choice among a type's channels is
  a native multi-select menu at the row's end, labelled with what is on.
- **Mobile charts are ink, not a palette** (`components/stat-charts.tsx`, H27). `ColumnChart`
  draws one column per time bucket in the tertiary ink, the busiest in the full label ink, over
  a separator baseline, with the first and last bucket named under it and no axis. `ShareBar`
  draws parts of a whole as nested capsules on a separator track, the last part solid. Both read
  `useInk()`, so they work on a wash and on the plain page alike. A chart is one image to
  VoiceOver/TalkBack whose label states its exact values; a share bar is hidden because its row
  already says the numbers. Headline numbers come before any chart.
- **The web onboarding takes that composition and keeps the web's look**
  (`components/onboarding/journey/`, `styles/journey.css`): one question per
  screen, the large drifting symbol, progress segments and the docked actions come
  from mobile; canvas, cards, fields and buttons are the web's own in both themes.
  It speaks for the event, so its header carries the edition lockup
  (`EventLockup`, `BRAND_EVENT_LOCKUP`) instead of the hackOS wordmark, alone:
  no control sits beside it. A step's dock is its quiet ways out (Skip, Remind me
  later, by step policy) at the leading edge, then Back and one primary at the
  trailing edge, disabled until the step can be finished; declines are
  single-choice cards answered with Continue, never extra footer links. The
  overview has a quiet "Finish later" beside Start.
  Each step tints the canvas flat with its `--schedule-*` category, which also
  colours the symbol, the progress and the icons that explain a step; no gradient,
  white-on-colour text or control variants. From 64rem the lockup, title,
  progress and lead take a left column and the step the right one; below that it is
  one column. The stage owns Back and the ways out, so they sit in the same place
  even while a step loads or fails; a step supplies only its primary. In a window under 30rem high the dock scrolls with the content.
- **The networking profile is a full screen like the activity editor**, on the
  same wash: sharing is a glass panel docked at the bottom as wide as the cards ("More info" opens the notice on
  a glass card and turning it on confirms it); its "Preview" button opens the pending card in the same screen a scan opens,
  translucent cards, white
  text and actions (the accent blue does not read on it) and the drifting
  symbol. The system appearance is never overridden: a washed screen paints
  itself through `InkContext` (`BACKDROP_INK`), and native controls that take
  a scheme (keyboard, switch track) read `ink.scheme`.
- Password recovery follows the same composition and error handling. Session restoration uses a neutral surface for the first 500 ms and
  only presents a progress announcement when the operation is genuinely slow,
  preventing transient content and VoiceOver noise during normal launches.
- A successfully authenticated account without role-derived mobile/event
  access is signed out and receives one native modal alert with a clear
  dismissal action. This access boundary must not be represented only as
  transient inline copy.
- Notifications render in the foreground too (Expo's default suppresses
  them); a tapped queue notification navigates to the queue tab.
- Copy comes from `lib/i18n.tsx` (react-i18next), reading
  `packages/shared/locales/{en,es,gl}/mobile.json` plus the shared
  `common.json` subset — intentionally smaller than web's resource file,
  same `check-copy` enforcement.
- Capability changes apply without reinstall: tabs recompute from a shared
  `/api/me` fetch that refetches on app foreground (H55).

### Editors that rise over a screen (H48, H59)

- **Group, don't list.** A form shows what every entry needs (title, time, place,
  description) and one row per concern for the rest (type, audience, publishing,
  attendance, people, staff information). A row opens its own sheet or screen and
  says what is chosen.
- **What a toggle reveals stays with it**, in the same card, directly under the
  control that caused it.
- **Long lists and writing get a whole screen**, with the grabber and a down
  chevron (the back control turned), never a back arrow.
- **Chosen entities** (`entity-picker.tsx`): add, and reorder where order means
  something, sit beside the heading; reorder mode shows trailing drag handles and
  a check. Swipe a row to remove it. Rows animate in, out and into place.
- **Delete** is quiet red text at the end of the form, with a native
  confirmation. After deleting, the screen of what was deleted closes too.
- **Any failed action** (save, send, delete, join) uses `showError` /
  `showFailure` (`lib/error-toast.ts`), drawn by `ErrorToastHost`; the pill is
  Liquid Glass tinted `destructiveGlassTint` (an opaque red where glass is
  unavailable), swiped up with a native pan so a scroll view under it never takes
  the gesture, offers Retry only for transient failures and
  waits 8 s instead of 5 s when it has one. Load failures stay inline.
- **A rejected save** shows `ErrorToast`: it drops in under the header buttons,
  never over them, is announced, can be tapped away and always leaves after 5 s.
  Nothing about the error stays behind. This is the one exception to "a toast is
  never the only channel": the form keeps what was typed and Save is still there,
  so nothing is lost and the next attempt says it again. Reduce Motion skips the
  entrance.
  never over them, is announced, can be tapped or swiped up away and leaves after 5 s. The
  form keeps what was typed. Reduce Motion skips the entrance.
- **Markdown** keeps space above a heading that follows text, in the editor too,
  and links over a dark backdrop are underlined in the label color.

### Activity fields (H48, H59)

In the mobile editor, top to bottom:

| Field | Decision |
| --- | --- |
| Title | Large, multiline, first. The language menu beside it switches the writing language of title and description and offers to translate only the empty ones. |
| Starts, ends | One timeline card, one picker open at a time. Moving the start carries the end, keeping the duration. An end on the same day shows only its time. |
| Location, description | One card. The description row previews plain text and opens a full-screen Markdown editor. |
| Type | Native menu. It colors the editor's backdrop. Meals always require scanning, so their switch is on and disabled. |
| Audience | Publicly visible roles, several allowed. None chosen reads "Everyone"; there is no separate everyone option. It does not restrict scanning. |
| Publishing | Draft, Scheduled or Shown. The "Publish at" date sits under Scheduled. The Live Activity switch lives here. |
| Attendance | QR scan and RSVP. The roles asked to RSVP appear in the same card under its switch, and RSVP cannot be saved without one. |
| Speakers and companies | One screen. Their order is the display order, so both can be reordered. Without access to companies the row is just "Speakers". |
| Staff information | Coordinators, contact note and internal notes, grouped away from the public fields. Internal notes are staff only; coordinators and the contact note also reach sponsors on activities for their role. A coordinator without an account is added by name. |
| Delete | Only on an existing activity. |

Every option row shows its current value, with "and N more" for lists, so the
form can be reviewed without opening anything.

The web editor is the same creator in a side panel, with its grouped cards, row
symbols, round check rows and full-width Confirm in subviews, the header symbol in a
circle with no rule under it
(`components/common/form-rows.tsx`): title and language menu;
starts and ends; location and description; then Options with type, audience,
publishing, attendance, speakers and companies, sponsorship and staff
information. Every row shows its current value. A row opens its subview in the
same panel, with a back control, Done and Escape returning to that row; one Save
on the main view persists everything. Sponsorship (normal item, slot, reference
and the company that holds the slot) exists only on web. An invalid save shows
the reason at its field or row, opens the group that holds it and focuses it,
and closing with edits asks before discarding them. Publishing is Draft, Scheduled
or Published in one click, with the date under Scheduled; the title and the
description are written without a box.

### Wallet pass (H28)

- **It comes out of its button.** A card grows from the control that was pressed
  to the whole display and folds back into it. Closing is timed, not sprung, so
  nothing lingers on the button, and the card is clear by the time it arrives.
- **Pull down to close**, as in any iOS zoom: the screen follows the finger and
  shrinks; a long pull or a flick closes it, anything less returns. Surfaces that
  scroll or pull to refresh keep their own gesture instead.
- **A code to be scanned gets a stage**: dark in both appearances (`colors.stage*`)
  with a white card (`radius.pass`), a large code with rounded modules around the
  app mark, and the holder's name. The close control is top-left, the holder's
  role top-right, the Ticket/Badge segmented control above the card and the
  platform's wallet button below. Add no action that the screen is not for.
- **Nothing moves between passes.** Lines and areas one pass lacks keep their
  height. The card does not scroll or bounce unless large text needs it, and the
  slide between passes never plays on opening.
- **The code draws itself** from the center outwards, about 0.6 s, with error
  correction H so the mark cannot make it unreadable.
- **Liquid glass never sits under a parent whose opacity animates** (it stops
  rendering). Keep glass controls outside the fading layer and bring them in by
  scale.
- Reduce Motion fades the screen in and out and shows the code whole.
- A decision the holder owes (an accepted spot) uses the ordinary wallet page,
  not the stage.

### Live Activities on iOS (#966)

All five kinds share one visual grammar, following [Apple's Live Activities
HIG](https://developer.apple.com/design/human-interface-guidelines/live-activities):

- Lock Screen: 14 pt system margins, 10 pt between rows; icon + title and
  optional state on the first row, secondary context leading and the primary
  metric trailing on the second, then full-width progress. Scan sits beside
  secondary context in the second row.
- Expanded island: leading identity (or queue position, matching compact),
  trailing primary metric; the bottom region contains title, context and
  finally progress. Staff/desk put the circular Scan action in the leading
  top slot to stay inside the expanded height budget (4 pt row gaps and bottom
  inset); other
  kinds use 8 pt row gaps and bottom inset. Keep controls clear of the curved
  corners. Leading and trailing sit beside the TrueDepth camera: their
  content must shrink to the region the system gives it (never `fixedSize`),
  or it grows into the sensor housing; a ratio too wide for it shows only the
  count. Preserve the relative placement of changing values
  across compact, expanded and Lock Screen presentations.
- System typography: 17 pt semibold Lock Screen titles, 15 pt semibold
  expanded titles, 28 pt primary metrics, 17 pt secondary values, 12 pt medium
  captions and 13 pt medium context. Timer width fitting may reduce the hero
  size; names truncate before primary values. Submitted deadlines demote the
  remaining timer and promote the completed state.
- Minimal island: a recognizable 20 pt category or phase symbol; live activity
  adds a dot, and operational progress keeps its ring. Multi-unit countdowns
  belong in compact trailing, expanded and Lock Screen presentations.
- Icons are bare SF Symbols: 17 pt in Lock Screen headers, 24 pt in expanded
  identity slots, 15 pt compact. No nested icon containers or decorative badges.
- Scan is the only explicit action on staff/desk surfaces: a 44 pt circle
  with a 20 pt NFC symbol and a localized accessibility label. Place it leading
  beside secondary context on the Lock Screen and in the expanded leading slot;
  progress always occupies its own full-width row. The opaque blue fill is
  `#0066CC`, reduced to neutral `#3A3A3C` in Always-On.
- Countdowns use `2h 34m` / `34m` normally; only the last five minutes show
  seconds (`4m 59s`, then `48s` below a minute) on every countdown surface, including small.
  Always-On removes the seconds field and its spacing, leaving `4m` or `<1m` below a minute;
  waking restores seconds. Never render a seconds placeholder.
- The submission window's elapsed bar remains visible after submission.
- Keep semantic color, dynamic light/dark Lock Screen accents and reduced
  luminance handling. Color never replaces a state label or symbol. Continuous
  progress bars share a treatment; the queue retains its meaningful stage track.
- Watch (`.small` family, `bannerSmall`): glyph + title in secondary, one 26 pt
  hero, at most one 13 pt status line; the accent tints the glyph only and
  disappears in Always-On. Red is for urgency, once per surface and never on a
  countdown or progress bar (closing deadline: the "Not submitted" status).
- Height follows content: upcoming sessions do not reserve space for absent
  progress or actions. Do not make every kind equally tall or add filler copy.

The small scale here is specific to system Live Activity surfaces; do not apply
web heading fonts or page/container tokens to the Dynamic Island. Runtime layouts
must remain self-contained inside each serialized `'widget'` function; see
[`mobile.md`](./mobile.md#live-activities-and-live-updates-966) for rendering
constraints and [`live-activities.md`](./live-activities.md#design-rationale-apple-hig)
for per-kind content.

## 13. Definition of done for UI work

Every UI change, web or mobile:

- References its Hxx stories; supports capability *combinations*, not fixed
  roles.
- Covers loading, empty, error, success, disabled, and permission-denied
  states.
- Provides keyboard, focus, accessible-name, and announcement behavior.
- Updates Spanish, Galician, and English together.
- Uses shared tokens and primitives — extends the shared layer rather than
  forking.
- Includes responsive verification, and real-device verification where
  native/offline behavior applies.
- Adds or updates tests for state transitions and interaction semantics.
- Keeps cross-surface UI hooks in `@hackos/shared/ui-test-ids` when a flow needs
  a stable contract across locales; tests prefer accessible roles and names,
  never styling classes or layout text.

## 14. Implementation hotspots

| Concern | Where |
| --- | --- |
| Edition color/radius/type tokens | `apps/web/src/styles/theme.css` |
| Tailwind token mapping and type classes | `apps/web/src/app/globals.css` |
| Interactive component preview | `apps/web/src/app/(public)/design-system/page.tsx` |
| Tones | `apps/web/src/lib/tones.ts` |
| Page hierarchy | `apps/web/src/components/common/page-header.tsx` |
| Sections/surfaces | `apps/web/src/components/common/section-card.tsx` |
| Tables, search, rows | `apps/web/src/components/common/data-table.tsx` |
| Shared actions and control geometry | `apps/web/src/components/common/action-group.tsx`, `icon-button.tsx`, `apps/web/src/components/ui/{button,input,select,tabs}.tsx` |
| Web navigation | `apps/web/src/lib/nav.ts` |
| Mobile tabs | `apps/mobile/lib/tabs.ts` |
| Mobile wallet transition and pass | `apps/mobile/components/{account-wallet,wallet-immersive,reveal-qr}.tsx`, `apps/mobile/lib/{wallet-reveal,qr-reveal}.ts` |
| Mobile pseudo-tab navigation | `apps/mobile/lib/operations-navigation.ts` |
| Scanner sync state model | `apps/mobile/lib/scanner-sync.ts` |
| Product copy | `packages/shared/locales/{en,es,gl}/{common,web,mobile,email}.json` |
| Copy enforcement | `scripts/check-copy.mjs` |

Inventory commands for staged migrations (redundant descriptions, tracking
utilities):

```sh
rg -n '<PageHeader' apps/web/src/app apps/web/src/components
rg -n '<SectionCard' apps/web/src/app apps/web/src/components
rg -n 'tracking-(tight|wide|wider|widest)' apps/web/src/components
```

## 15. Don'ts

The system never does these. Treat a diff that introduces one as a bug:

1. No role-based UI. `me.role` is display-only; gating is always by
   capability or association fact (`queue:status`, `isEnterpriseJudge`,
   `isSponsorRep`).
2. No hardcoded colors (hex/oklch) or off-token spacing in components.
3. No hardcoded user-facing strings — everything through the i18n dictionary,
   all three locales at once.
4. No story IDs, capability keys, or API/database concepts in user-facing
   copy.
5. No shadows on inline surfaces; elevation belongs to overlays only.
6. No second version of a shared component — extend by props or wrap.
7. No one-off control geometry — use the shared `size` variants and tokens;
   `SelectTrigger size="content"` is the only wrapping opt-in.
8. No mouse-only interactions: no clickable rows without keyboard semantics,
   no hover-only data.
9. No color-alone state communication, and no toast-only critical failures.
10. No descriptions that restate the title or enumerate visible content;
   no "Soon" badges as attention devices.
11. No UI that makes a locally queued scan look server-confirmed, or an
    internal decision look communicated.

## 16. History

This document absorbs the former `design-system-migration.md`, the UX/UI
audit, and its agent launch guide, delivered through the UX audit epic
([#197](https://github.com/danicallero/hackOS/issues/197), issues #185–#196):
shared tokens/surfaces/hierarchy (#185), accessible data and error states
(#186), capability-based workspaces (#187), identity/application continuity
(#188–#189), queue/judging states (#190), scanner sync truth (#191), the
sponsor/programme/statistics/settings workspaces (#192–#195), and the
copy/localization sweep (#196). The audit narrative and per-issue sequencing
live in those GitHub issues; the durable rules all live here.

Web schedule categories use dedicated `--schedule-*` tokens, never operational status
colors: activity slate, meals green, workshops purple, talks blue, ceremonies gold,
deadlines orange and other neutral gray. Category identity is stable across dates,
filters, grid/agenda, light/dark themes, and never depends on audience or list order.
Event metadata retains the category label; filter options repeat its color marker.
On the compact mobile schedule, each timeline dot uses the leading color of its
activity detail gradient; the card stays neutral and names the category.

Authenticated personal sections use labeled rounded navigation buttons for sibling
routes (Home and Projects). Within a destination, use the existing rectangular
TabBar for local views such as Inbox Messages/Preferences. Do not duplicate primary
actions below this navigation: they belong beside the page title in PageHeader.

The schedule current-time marker uses red as a temporal locator (time badge, dot
and line), following the calendar convention; event categories retain their own
colors and are never recolored because they overlap the current time.


Account beside a navigation rail follows Contacts: leading native title, trailing Ticket action, matching canvas and no root back button (H55). On the ordinary wallet page, credentials use a compact selector and QR in the leading pane with identity/actions in the trailing pane from 720 pt of measured content width; compact windows stack the same mounted groups (H28). Profile avatars collapse within the page when the camera island is lateral rather than in the top band (#935).
