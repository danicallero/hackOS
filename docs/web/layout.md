# Page layout, navigation and shell

Part of the [web conventions](../../apps/web/README.md).

## Page canvas and headers

`PageLayout` is the authenticated page canvas: `content` (1280 px), `reading`
(896 px) for focused form/text workflows, and `workspace` (the whole page) for
tables, inboxes and lists of rows, however short. User and enterprise detail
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
never a hand-written string. Rules: `docs/design-web.md` § Keyboard shortcuts.
`RadioGroup`/`RadioOption` (ui/radio-group) is the single-answer choice: plain, inline or card options; no raw radios.

## Shared route headers

Views that share one header (Home, Sponsor logistics) keep it in their route
`layout.tsx` with an `UnderlineNav` in its `nav`. To put a view's buttons on that title
row, wrap them in `HeaderActions`; a `PageHeader` rendered inside such a host
does this for its own actions, and drops its `state` and `meta`.

## View switching

`SegmentedControl` switches the representation of the same data (2–4 options,
never navigation): `width="full"` stretches it and `width="content"` fits it
beside other controls. Preserve the specialized fixed judging
workspace and
role tree/editor layout.

Tabs that select client-rendered panels on the same route use `useUrlTab`.
It updates `?tab=` through the browser History API, which Next synchronizes
with `useSearchParams` without fetching a new server component payload.
`UnderlineNav` links to a view of the same route (`navItem(value, label)`
from `useUrlTab`, or its `hrefFor` alone; an object's `?view=`) switch the same way, with `replace`: the title, the view
row and the record stay mounted instead of falling back to the route's loading
state. Links to another route navigate normally; modified clicks open a tab.

## Settings pages and section headers

Settings pages use `SettingsLayout` (section nav + one section) with
`AnnotatedSection`s of `RowGroup` rows; a form saves through
`ContextualSaveBar`, shown only while dirty. Give it a `label` when what is pending is not
unsaved changes, as with the plan of the judging queues. Other forms keep `FormActions`
per save scope (`.form-action-footer` for a long one) and `SaveStatus`. Panel footers
are fixed outside their scroll body; short forms remain in normal flow.
Shared geometry is in `styles/surfaces.css`; the full decisions and exceptions
are in `docs/design-web.md` § Page layout, with interactive examples in `/design-system`.

Shared page, section, modal and panel headers use `heading-row` to align
visible title capitals with icons and `type-meta` counters. Useful section icons stay in the title row, independently of descriptions;
icons that merely decorate or repeat a heading are omitted.

## App shell: `components/layout/*`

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

## Browser tab titles

`PageHeader` sets the browser title to its localized heading followed by
` | hackOS`; loaded record names and language changes update it automatically.
Use `tabTitle` when sibling destinations share a visible heading (Home uses
Event, Schedule or Inbox). Embedded specimens (`headingLevel={2}`) do not set
a title. `PageTitle` retains ownership while mounted if Next.js streams route
metadata after hydration, and releases that ownership on unmount. When a record
header mounts alongside a section header, the last mounted title owns the tab
until it unmounts; other mounted titles do not compete with it. Repeated
whitespace in a title is collapsed before it is written, because the browser
collapses it on read: a `MutationObserver` that restores a value must compare
it in the form the DOM returns, or it loops and freezes the tab. Screens
without `PageHeader`, such as authentication, use `PageTitle`
with their localized screen or status heading. Avoid imperative `document.title`
writes in embedded content: the containing screen owns its title.
