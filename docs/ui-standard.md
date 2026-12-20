# hackOS UI standard (web)

One generation per element. This file is the contract: every web screen is
built from the components named here, with no local variants. `docs/DESIGN.md`
keeps foundations (tokens, colour, brand, accessibility, copy); where the two
disagree about a component, this file wins. `pnpm check:patterns` enforces the
bans in the last section.

Sources behind the numbers: WCAG 2.2 (2.5.8 target size), GitHub Primer
(DataTable, Button, SegmentedControl), IBM Carbon (data table, motion, loading),
Shopify Polaris (IndexTable), NN/g (tabs, toggles, confirmation dialogs,
skeletons), measured against 50 organiser screens on 2026-12-20.

## 1. Four page types

Every route is exactly one of these. No hybrids.

| Type | Anatomy | Width | Examples |
| --- | --- | --- | --- |
| **List** | `PageHeader` → `ListToolbar` → `DataTable` → pagination | content (1280) | Users, Applications, Projects, Rooms, Announcements, Enterprises, Audit |
| **Record** | `PageHeader` (or `HeroBleed`) with view nav → `PageSection`s of `PageRow`s | content (1280) | Person, company, project, challenge |
| **Settings** | `PageHeader` with back → `PageSection` + `RowGroup` rows → `FormActions` per save scope | reading (896), left-aligned | Event settings sections, Libraries, Profile |
| **Live** | `PageHeader` → scope controls → bounded panes (`Surface`) | workspace | Judging desk, queue overview, schedule grid, stats |

All canvases share the same left edge and the same `h1` top. Nothing is centred.

## 2. Sizes

| Token | px | Used for |
| --- | --- | --- |
| `--control-height-inline` | 28 | Controls inside a row or chip: row icon buttons, filter chips, inline selects in table cells |
| `--control-height-default` | 36 | **Every other control**: buttons, icon buttons, inputs, selects, search, segmented control, header nav |
| `--control-height-prominent` | 40 | Auth and public pages only |
| touch (`pointer: coarse`) | 44 | All of the above grow to 44 |
| row | 48 | Table body rows, `PageRow`, form `Row`. One line or two (title + meta) |
| table head | 40 | `DataTable` header row |

Controls that sit on one line share one height. There is no 24 or 32 px control.
Switch 40×24, checkbox 16 px box in a 24 px target.

## 3. Components

**Header.** `PageHeader` only: title, optional view nav (`SectionNavigation`
pills, the sibling views of this destination), then actions at the trailing
edge: one primary (the page's create action lives here, never in the toolbar),
at most two secondary, the rest in a `⋯` menu. A record's back link is the
`context` row of the header; every page reserves that row so the `h1` never
moves between pages. No subtitle unless it states a policy or consequence.

**Navigation depth.** Sidebar → header view nav → toolbar scope. Never more.
Page views are header nav pills. A list's scope ("Mine / Open", "Table / By
priority") is a segmented `TabBar` in `ListToolbar`'s `scope` slot. There is no
tab bar under the header.

**Toolbar.** `ListToolbar` only: `[scope] [search] [filters] … [view, export]`.
`SearchField` fills the free space, debounces 250 ms, writes `?q=`, clears with
✕ or Esc, `/` focuses it. Filters are one `FilterMenu`; applied filters are
removable chips on their own row with "Clear all". Toolbar buttons are outline,
never primary.

**Table.** `DataTable` only, open (no frame): header hairline and row hairlines
on the page background, like Room configuration. Rows 48 px, text one line with
ellipsis and a tooltip only when truncated; numbers right-aligned. Sort: the
header cell is a button, click cycles ascending → descending → default, the
arrow shows only on the active column, `aria-sort` on that one column, a
default sort per table. Row click opens the record (real link on the first
cell). Row actions: at most one inline ghost icon button for the most frequent
action, everything else (and every destructive action) in the trailing `⋯`
`RowActions` menu; the column has no heading. Selection replaces the toolbar
with "N selected", bulk actions and Clear. Pagination 50 per page, "1–50 of N".
Horizontal scroll only inside the table, first column sticky. Below 768 px
every table renders `renderMobileRow` rows. Loading: 6 skeleton rows of the real
columns; empty and error states keep the header and toolbar.

**Sections.** `PageSection` (open heading, hairline, `RowList` of `PageRow`s)
is the only titled section. `Surface` is the only bordered box, used for an
independent object: a stat panel, a judging pane, a ticket, a scanner. No box
inside a box. `SectionCard` and `Card` are gone.

**Status.** `StatusBadge` (dot + label, five tones: neutral, info, success,
warning, danger) for state that changes, from one map per domain. Static
metadata (role, company, size) is text. Counts are a `CountChip`. At most two
statuses per row.

**Controls.** Switch applies immediately (optimistic, rolls back with a toast
on error). Checkbox is committed by Save or selects rows. Segmented control is
2–5 options that change the view, never navigation, never on/off.

**Overlays.** `SidePanelEditor` (512 / 672 / 896 px) to create or edit one
record from a list; `Modal` (384 / 512 px) for a short decision; `AlertModal`
for an irreversible action, naming the target and the consequence, Cancel
focused. A dialog that needs scrolling or a second dialog becomes a page.
Never raw `ui/dialog`.

**States.** `EmptyState` only: fact as title ("No rooms"), one line only if it
says what unlocks it, one action if the reader can fix it; a filtered empty
says "No results" with Clear filters. Nothing shows for loads under 300 ms;
then skeletons for regions, the button's own spinner for actions. Errors show
in the failed region with the cause and Retry (R038), never a generic message.

## 4. Action intention

| Action | Pattern |
| --- | --- |
| Reversible (archive, remove tag, mark done) | Runs at once, toast with Undo for 6 s |
| Irreversible or mass (delete, send email to N, reset queue) | `AlertModal`: question naming the object, consequence line, destructive button repeating the verb |
| Single setting | Switch, applies at once, inline "Saved" |
| Multi-field form | Explicit Save in `FormActions` (status leading, Save last), dirty guard |
| Critical mutation | Button locks while in flight, idempotency key |

One primary button per view and per dialog footer. Destructive styling only
on the confirming button.

## 5. Motion

| Token | Value | For |
| --- | --- | --- |
| `--motion-instant` | 100 ms | Hover, press, colour |
| `--motion-fast` | 150 ms | Switch, checkbox, tooltip, exits |
| `--motion-base` | 200 ms | Menus, popovers, toasts, disclosure |
| `--motion-slow` | 250 ms | Dialogs and side panels entering |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Entering, expanding |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | Leaving |
| `--ease-move` | `cubic-bezier(0.2, 0, 0, 1)` | Position or size changes |

Animate:
- Side panels slide in from their edge over `--motion-slow` with `--ease-out`
  (fast start, soft landing) and leave over `--motion-fast` with `--ease-in`.
  Dialogs do the same with a fade and a small zoom; menus, popovers and selects
  use `--motion-base`. The timing lives in one place (`globals.css`, by
  `data-slot`), never in a component's classes.
- An overlay stays mounted while it leaves: never `{item && <Modal open />}`;
  use `useOverlayPresence(item)` and pass its `open`, `value` and `key`.
- Content that arrives after a load (`Surface`, `PageSection`, `EmptyState`)
  rises 4 px and fades in once, on mount, over `--motion-base` with
  `--ease-out`. No stagger.
- Disclosure height, rows entering or leaving, a status changing colour. Never animate:
sorting, filtering, pagination, skeleton → content, anything that delays
input. Exits are shorter than entrances. `prefers-reduced-motion`: opacity
only, at most 100 ms. Components consume the tokens; no `duration-*` or
`ease-*` utilities in screens.

## 6. Enforced bans (`pnpm check:patterns`)

In `apps/web/src/app` and domain components:

- `SectionCard`, `Card`, `ui/badge`, raw `ui/dialog`, raw `<table>` / `ui/table`
  outside `DataTable` and the documented grids (schedule, RSVP matrix).
- `DataTable searchable` (search belongs to `ListToolbar`), `PageHeader actions`.
- Hand-rolled search inputs (magnifier + `Input`), hand-rolled empty text.
- `Button` without text used as an icon button (use `IconButton`).
- Control height utilities (`h-7`, `h-8`, `h-9`, `h-10`, `size-7`, `size-8`) on
  controls, and `duration-*` / `ease-*` utilities.
