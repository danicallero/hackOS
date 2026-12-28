# hackOS UI standard (web)

One generation per element. This file is the contract: every web screen is
built from the components named here, with no local variants. Other web rules
(tokens, brand, layout, overlays) are in [`design-web.md`](./design-web.md) and
cross-surface ones (accessibility, copy) in [`DESIGN.md`](./DESIGN.md); where
those two disagree about a component, this file wins. `pnpm check:patterns` enforces the
bans in the last section.

The numbers come from WCAG 2.2 (2.5.8 target size) and from measuring 50 organiser
screens on 2026-12-20.

When and how to use each component is in `/design-system`, which wins over this
file (`pnpm design-system [entry…]`).

## 1. Seven page templates

Every route is exactly one template. No hybrids. Wireframes, benchmarks and the
screen-by-screen mapping behind these choices: the 2026-12-20 template analysis.

| Template | Use for | Anatomy |
| --- | --- | --- |
| **T1 Index** | N records you search, filter and open | header → `UnderlineNav` views → `ListToolbar` → `DataTable` → pagination |
| **T1s Short index** | ≤10 fixed records (forms, queues, catalogues) | header (create action) → plain list, no search, no filters. When people compare records before opening one (roles), `ListPreview`: the list takes half the page, the row under the pointer is summed up beside it, and pressing it opens the record |
| **T2 Record** | One person, company, project, challenge, role, form | way back + title → its status right after it → the key facts on the line under it → `UnderlineNav` → main column (max 760) + `PropertyList` panel (360, sticky); project and challenge workspaces expand the main column. Person, company and project pages are tinted by `HeroBackdrop`: the record's own image blurred, else its color |
| **T3 Inbox** | Work through items one by one (help desk, reports, accreditation review) | `SplitView`: list 360 + detail; the first item is selected on arrival, J/K move |
| **T4 Settings** | Event, module and catalogue configuration | `SettingsNav` 220 + sections (max 800, label above field); `ContextualSaveBar` appears only when dirty; single switches apply at once; a searchable catalogue keeps Add beside its search, an editable form list grows from its end |
| **T5 Dashboard** | Overview and statistics | `KpiStrip` (3–5 figures in one band, no boxes) → `ChartPanel`s in a 2-column grid; every figure links to the filtered list |
| **T6 Live console** | Judging desk, rooms of the event, TV control | sticky `LiveBar` (scope + connection) → lanes |
| **T7 Planner** | Schedule, talks, help desk hours | `TimeGrid` (resources × time) with a list view as the alternative representation |

Common to all:
- The title, its actions and the `UnderlineNav` views stay on screen while the page
  scrolls (`components/common/sticky-top.tsx`), in windows of at least 1024 × 640 px.
  Company pages are the exception: their header also holds the company's data.
- Floating 240 px sidebar (an 8 px inset card with the frame radius and
  floating shadow); labels of one or two words
  (`navTitle`), never truncated. Group labels are `type-label`, muted,
  never uppercase; items 14/20, 32 px high. A group header folds its group;
  the group holding the current page stays open, and folded groups are
  remembered per account.
- Layers follow the elevation ladder ([`design-web.md`](./design-web.md#elevation-ladder-h72-h55)): canvas, then
  `Surface` (`--card`, hairline), then overlays (`--popover`, floating
  or modal shadow). Higher is lighter in dark and
  darker or shadowed in light; fields sit on the canvas rung, chips and hover
  washes on `--muted`. A `CountChip` is a neutral inset pill with a
  hairline.
- Tables, lists, inboxes and workspaces take the whole width (`PageLayout
  width="workspace"`); forms and prose keep their maximum. `check:patterns`
  rejects a `DataTable`, `ListToolbar`, `SplitView` or a page of `RowList`s under a
  `PageLayout` without a `width` or with `reading`. A person's own short lists
  (My companies, My applications) are no exception; a `RowList` that is a section
  of a record keeps the record's width.
- Content starts 32 px from the sidebar, 24 px from the top, left-aligned at
  every width; nothing is centred. The `h1` top is the same on every page.
- Vertical rhythm: 24 → title row 36 → 12 → views 36 → 16 → toolbar 36 →
  16 → content. Sections are 24 px apart (`--page-section-gap`) and columns 32 px
  (`--column-gap`), both in `surfaces.css`; pages add no margins of their own.
- Box insets: 12 px inside another box and in notices, 16 on the page, 24 in dialogs,
  side panels and whole-screen cards (16 below 640 px). The header, body and footer
  of an overlay share one edge.
- Title row 36 px. The way back is an arrow at the start of the title row.
- A record's picture, logo or initial in `PageHeader` is never shorter than the title's line
  plus the line under it: `size-header-mark` (50 px). A company's logo and a person's photo
  are larger on their own record. The text is centred beside the picture, with or without
  that second line and when the title wraps, and so are the arrow and the actions from
  768 px. `e2e/browser/record-header.spec.ts` measures it.
  Below 768 px, a record with an avatar or logo keeps the sidebar control and
  the arrow in a bar above the identity, with the page's actions at its end:
  actions never get a row of their own there.
- A person profile is one centred column: photo, name, one line, facts, bio,
  links with their network's symbol (`SocialLinks`), then its sections.
- `h1` uses the display face; in the app nothing below it does,
  except the state under a project's drawing (`ProjectStatus`): section 16/24
  semibold, group 14/20 semibold, record name and field label 14/20 medium, meta
  13/18 muted, table head and view tab 13/18 medium muted, status text regular.
  Roles, sizes and exceptions:
  [`design-web.md`](./design-web.md#type).
- Sibling views: one `UnderlineNav` (36 px, hairline across the canvas)
  under the title. It is the ONLY view switcher. A segmented control only
  changes the representation of the same data (Table | Calendar) and sits at
  the toolbar's end.
- A row that scrolls sideways fades only on the side that hides something
  (`useEdgeFade` + `edge-fade`): filter chips at any width, views and table
  columns on phones (`max-md:edge-fade`).

## 2. Sizes

| Token | px | Used for |
| --- | --- | --- |
| `--control-height-inline` | 28 | Controls inside a row or chip: row icon buttons, filter chips |
| `--control-height-default` | 36 | **Every other control**: buttons, icon buttons, inputs, selects, search, segmented control |
| `--control-height-prominent` | 40 | Auth and public pages only |
| touch (`pointer: coarse`) | 44 | All of the above grow to 44 |
| row | 40 / 56 | One-line rows 40, identity rows (name + meta) 56: tables, `PageRow`, form `Row` |
| table head | 40 | 13 px medium, muted |
| search | 320–400 | `SearchField` in a toolbar; full width only below 768 |

Switch 40×24, checkbox 16 px box in a 24 px target.

**Fields on touch.** Below 16 px drawn, iOS zooms the page into the focused field and
leaves it cut off. `globals.css` sets every field to `--font-size-touch-field`, over any
class of its caller, and `usePageZoom` makes up for a Safari page zoom under 100 %. Never
stop it with `maximum-scale` or `user-scalable`.

**Width of a phone.** No page scrolls sideways from 320 px. A button that keeps only its
icon there takes `iconOnly="phone"`, not a padding of its own.
`e2e/browser/phone-width.spec.ts` checks the main routes.

**Height on a phone.** The content starts as high as it can: one title row, one
view row, one row of controls. Below 768 px:

- Header and section actions stay on their title's row. `PageHeader` and
  `PageSection` turn labels into icons, secondary actions first
  (`useCompactActions`), so every action there has an icon before its label. Only
  when icons do not fit either do they take a row, with their labels. A
  `PageSection` does the same in a narrow column at any width, so the rules of
  side-by-side columns stay level.
- The header holds what people open the record for. A rare command (delete, return
  to the team) is a text button at the foot of the record.
- The facts of a row wrap on one line (`MobileRow`, `MobileLinkRow`), never one
  line each.
- The order of a list is an icon in its `ListToolbar`; `DataTable` puts it there.
  Without a toolbar, a list of 10 rows or fewer has no order control.
- The representation, and anything that only applies to it, share one row. A
  legend is one line that scrolls sideways.
- A choice of two or three states in a row uses icons beside the label, not a
  row under it (`PermissionStateControl`).
- A segmented control beside a search passes an `icon` per option, which replaces
  the label.
- What filters or scopes the content leaves the header for the page, as in
  Statistics. A third header action goes into its `⋯` menu.

`e2e/browser/compact-rows.spec.ts` checks the header, the toolbar and the footer.

| Radius | px | Used for |
| --- | --- | --- |
| control | 6 | Inputs, selects, search, filter and every toolbar button |
| surface | 8 | `Surface` |
| overlay | 8 | Menus, popovers, dialogs, side panels |
| full | pill | Chips, avatars, and the brand pill buttons in headers and form actions only; never mixed with control radius in one row |

A control inside another keeps the same gap on every side it is near (4 px in a
field) and a concentric corner: the outer radius minus the gap, or a pill in a pill.
Its hover wash never touches the outer border. `FieldAction` is the only button at
the end of a field.

## 3. Components

**Header.** `PageHeader` only: way back (arrow), title, optional count (`count`), the
status right after it (`state`), the facts on the line under the title (`meta`), then
actions at the trailing edge: one primary (the page's create action lives
here, never in the toolbar), at most two secondary, the rest in `⋯` (`MoreMenu`). No
subtitle unless it states a policy or consequence.
A record whose title is a sentence (an audit entry) passes the same words with links as
`richTitle`; `title` stays plain text for the browser tab.

**Navigation depth.** Sidebar → `UnderlineNav` → toolbar. Never two view
switcher rows, layouts included (`check:patterns`). Saved subsets of one list
("All / Open / Mine") are `UnderlineNav` views only when the screen has no view
row yet; under a tabbed section, a layout or a record's views, a subset is a
toolbar filter or toggle (the URL may still say `?view=`). Never separate pages.
An object's `?view=` set is `ObjectViewsNav`.

**Views.** `UnderlineNav` only, passed as `PageHeader nav` (or above the
section it switches): 36 px row, hairline across the canvas, 2 px indicator
under the current view, optional count or unsaved dot. Views that do not fit
fold into "More ▾" (the current view always stays in the row); below 768 px
the row scrolls instead. Routes and `?tab=` views pass `items` with `href`
and `current`; in-page panels pass `value`/`onValueChange` inside a `Tabs`
root and get the ARIA tabs pattern.

**Toolbar.** `ListToolbar` only (below 768 px the applied chips scroll in
their own row): `[search 320–400] [Filter ▾] [applied chips…] … [representation] [Columns] [Export]`,
all on one row. `SearchField` clears with ✕ or
Esc, `/` focuses it; the page owns the query and any URL state. `Filter` is a labelled button. Each applied
category is one tinted `FilterChip` with its first two values and `+N`: its name reopens
that filter and its ✕ clears it. Toolbar buttons are outline, never primary.

**Table.** `DataTable` only, open (no frame); a custom `renderRow` returns a
`DataTableRow`.
- The whole row opens the record; the first cell is a real link. No chevron.
  (Editable sheets have no row click.) A press on a cut cell opens the record
  too: its full text shows on hover, or while the link has the focus.
- Cells are read-only by default: change a field in the record (`PropertyList`)
  or a `SidePanelEditor`. The tables that edit in place on purpose are listed
  under [In-place editing](#in-place-editing).
- Text is one line with ellipsis, and a tooltip only when truncated. Numbers
  are right-aligned and tabular. Empty cells are blank, never "—" or
  "No X".
- A column whose value is the same on every row is hidden by default; that
  value becomes a filter or a view (`hideConstantColumns`, `attribute`). Status
  columns and live figures stay visible.
- A column blank on every row is always hidden (`emptyColumnIds`), except the
  first column and one with a total.
- At most 6 columns by default; the rest go in `Columns`.
- Sort: the header cell is a button cycling asc → desc → default. The arrow
  shows only on the active column, other columns hint on hover. `aria-sort`,
  and a default sort per table.
- Row actions: at most one inline icon for the screen's main task, then `⋯`.
  `⋯` is hidden until row hover or focus, and always visible on touch.
  Destructive actions are never inline. A name over its meta line
  (`ROW_META`) makes the row 56 px.
- Selection: a checkbox column only if bulk actions exist. Selecting replaces
  the toolbar with "N selected · actions · Clear" (`ListToolbar` `selection`).
  A `selectionMenu` sits beside Select all: in the header on a table, in a row
  above the list on phones, never in the toolbar.
- Creating in an editable table (merchandising, catalogues) happens in the
  table: a "+" under it, always in view and with a box only on hover, and the header's create action append
  an empty row (`TableAddRow`, `TableDraftRow`). Enter saves, Escape drops it.
  Never a panel or dialog; phones keep one, the row does not fit.
- Paging: one row, with arrows below 640 px. 50 per page, "1–50 of N", "Page 1 of N"
  with the number typed to go to that page, and no footer while the rows fit one page.
  Below 768 px, `renderMobileRow`.
- `DataTable` requires `label`, which names the list for a screen reader, and
  `empty`, which names what is missing.
- Loading shows 8 skeleton rows.

#### In-place editing

In-place editing is intentional where the work is filling or correcting single
values across many records, or one property of a record being read. Keep it
there. Anything with several dependent fields, or that needs a Save for the whole
set, goes to a `SidePanelEditor`.

| Where | Edited in place | Use it because |
| --- | --- | --- |
| Programme sheet (`schedule/`, `schedule-cells.tsx`) | Status, times, type, audience, scanning, publish date, texts, owners | Organisers work the run-of-show as a spreadsheet |
| Merchandising (`sponsor-merch`, `SponsorSheet inlineEditing`) | Location, item, observations; "+" appends a row | Companies fill a list cell by cell. Phones open the panel |
| `SponsorSheet` detail panel (merchandising) | The record's fields and its company | The panel is the record. The challenges sheet only reads |
| Catalogues (Libraries, `library-table.tsx`) | Category and directory names; "+" appends a row | A name is the whole record. Entries with more fields get an edit action |
| Judging queues while planning (`queue/`, `QueuesTable`) | Teams and number of rooms of each queue | Trying numbers is what a plan is for, and nothing changes in the event until it is applied |
| Record properties (`PropertyList`: person, role, company, challenge, project, application form) | Every simple field, name included, one at a time | The reader changes what they are looking at |
| Single settings | Switches, applied at once | No form to submit |

A table that is mostly read and sometimes planned as a whole opens without a field. One button
turns its numbers into fields in the same place, so no column or figure moves, and
`ContextualSaveBar` applies, discards or leaves (`QueuesTable`).

Text cells commit with Enter or the save button under the cell, confirm with one
toast and its Undo, and revert with Escape or Cancel; leaving a cell never saves
(`InlineTextCell`). A failed save says why at the cell. Selects save on selection
(`InlineSelectCell`). A blank required or invalid value keeps the field open with
its `FieldError` floating under the cell, so the row keeps its height. Every state
is drawn on the cell's own box by `styles/cells.css` (`.cell-control` closed,
`.cell-editor` open), 1 px inside the cell so no scroll container cuts it. A
one-line field is exactly its cell and grows over the next ones only while its
text does not fit. A cut text shows whole in a tooltip through `HoverHint` with `whenCut`;
a text that fits has none. `e2e/browser/editable-cell-states.spec.ts` measures
the box and the text. Moving with
Tab or the arrows opens the text it reaches; menus, dialogs and dates only take
focus. Every cell with a typed value builds on `useInlineCell` and
`InlineCellEditor`. Escape inside an editor in a panel cancels the editor, not the
panel (`data-inline-editor`, `overlay-guard.tsx`). Only the
caller's writable rows show editors. In `PropertyList`, click a text value to
edit in its row, save with the disk button or Enter (multiline keeps Enter for a
newline) and cancel with Escape; selects save on selection, with a toast and
Undo. The editor takes the value's own box, so the text does not move when it
opens, and free text (`multiline`) grows with what is written. Save and cancel
sit to the right of the panel when a `RecordLayout` leaves room there, and at the
end of the row otherwise. Every value, including a multiple choice, reads as
plain text until it is opened.

Every other table only reads: Rooms, Enterprises, Announcements, Invitations and
the rest open the record or its panel. The RSVP matrix is a read-only grid.

**Records.** `PropertyList` (label fit-content up to 160 px, muted, value 14 px;
rows 32; in a side column it is titled “Properties”, its rule level with the
heading or control beside it; `compact` for read-only facts inside a list row or panel); main column
sections are `PageSection`s.
Components: `RecordLayout`, `KeyFacts`, `UnderlineNav` for the record's
views, `PropertyList` with `Property`, `SelectProperty`, `TextProperty`,
`MultiSelectProperty`, `NumberProperty`, `DateProperty`, `DialogProperty` (the
change warns or needs more than the value) and `PublicationProperties`.
One record per object across audiences: `ProjectRecord` (gallery, team,
staff, judging demo), `CompanyRecordHeader` (attendee, rep, staff),
`ChallengeRecordHeader`.

**Filtered lists (H55).** Reading or acting on an item never makes it vanish:
it stays in place until the person leaves the view or changes the search,
filter or page. Only an explicit delete or archive removes it. Every list whose
filter can depend on what a row action changes goes through `useHeldList`
(`@hackos/shared/held-list`, web `hooks/`, mobile `lib/`); `check:patterns`
requires it beside every `SplitView`. The open item lives in `?item=` through
`useSplitItem`, which `check:patterns` requires too; on phones it adds a history
entry, so the phone's back button returns to the list.

**Inboxes.** `SplitView`. Keep the toolbar in the list column at the same width and position when filters produce an empty result; the empty state can fill the remaining page.

**Sections.**
- Each thing is said once (`/design-system`, Principles, "Each thing once").
- `PageSection` (16/24 semibold heading, hairline, `RowList` of `PageRow`s)
  is the only titled section.
- `Surface` is the only bordered box, for an independent object (a judging
  pane, a ticket, a scanner, a chart). Prefer not to nest a box in a box; it is
  advice, not a hard rule, and sometimes nesting helps.

**Dashboards.** `KpiStrip` (figures) and `ChartPanel` (charts), T5.

**Live consoles.** `LiveBar` (scope, figures, connection), `Lane` and `LaneSection` (one titled column of live rows), T6. Lanes beside each other go in a `LaneGrid`, which keeps their headings level (`e2e/browser/room-lanes-alignment.spec.ts`).

**Planners.** `TimeGrid` (resources across, hours down) and `TimeGridRows` (one line per resource), with `timeWindows` and `timeAxis` folding empty hours, T7.

**Settings.** `SettingsLayout` (with `SettingsNav`), `AnnotatedSection`,
`ContextualSaveBar`.

**Status.**
- A record's status sits on its title's line, right after the last word
  (`PageHeader` `state`), never under the title or among the actions. It follows
  the title when it wraps. `state` holds only a status: facts and save states go
  in `meta`, the unsaved mark on its view (`UnderlineNav` `unsaved`).
  `titleControl` holds a control, such as the judging room selector.
- A badge marks what needs attention. The expected state is plain text or
  nothing, and the domain wrapper or predicate decides, not each caller.
- `StatusBadge` has one icon per tone (check, warning, cross,
  info, record) in the tone's colour and the word in the text colour, from one tone
  map per domain. An `icon` of its own replaces the tone's. A domain wrapper
  (`QueueStatusBadge`) only picks the word and tone and renders `StatusBadge`; it
  never draws its own marker.
- Only the page header contains it: 22 px, `rounded-mark`, a quiet wash of the
  tone. Callers do not choose. Everywhere else it is icon and text.
- In a table the status has its own left-aligned column, one per cell. In rows
  drawn by hand, `PageRow` `status` or `RowStatus` gives it that column;
  in a table's phone rows, and in a `PageRow` with `actions` on a phone, it joins
  the facts under the name.
- Every tone has an icon; a domain may give its own. A state
  somebody chose is neutral, not a warning: a paused room is `RoomStatus`, everywhere. Static metadata is plain text.
- A `CountChip` is for pending or hidden work, never a total of what is on
  screen. At most two statuses per row, and never two that say the same thing.

**Controls.**
- Switch applies immediately (optimistic, rolls back with a toast on error).
- Checkbox is committed by a button such as Save or Create, or selects rows. No
  switch waits for a button.
- `SegmentedControl`: 2–4 options that change representation, never
  navigation, never on/off.

**Overlays.**
- One field, or picking one item to add, needs no overlay. A text value edits in
  its row with `InlineTextForm` (contact note, stand tag label), and a picker
  opens inside its section with `DisclosureButton` (company members, reminders).
- `SidePanelEditor` (512 / 672 / 896 px) creates or edits one record from a
  list. One save, in the footer, sends every field in one request; the record's
  status goes in `state`. `check:patterns` refuses a second save inside.
- `Modal` `sm`/`md` (384 / 512 px) for a short decision; `lg`/`xl` (672 / 896) only for the review tools in `docs/design-web.md`.
- `AlertModal` for an irreversible action, naming the target and the
  consequence, with Cancel focused. A reversible one runs at once with Undo
  (§4). Started inside a dialog or side panel, the same confirmation is an
  `InlineConfirm` in that surface, never a second dialog.
- A dialog that needs scrolling or a second dialog becomes a page. Never raw
  `ui/dialog`.

**States.**
- Empty: `EmptyState` only, always centred in what holds it: the page, the
  section, the column or the panel. `art` is required and names what is missing.
  The title states the fact ("No rooms yet") with no full stop; one line only if
  it says what unlocks it; one action if the reader can fix it.
  - A first-time empty replaces the table and toolbar.
  - A filtered empty keeps them and offers "Clear filters".
  - Inside a `PageSection`, a lane, a dialog or a side panel it takes the small
    size by itself; `inline` asks for it anywhere else.
  - `EmptyLine` (centred muted text) only where a drawing does not fit: repeated
    lanes, pickers, search results in a popover, a chart's plot area.
- A route with nothing to show (not found, no access, failed to load, deleted
  record) is one column centred both ways in the content area: `EmptyArt`, the
  title in the display face, one muted line, the way out. No header row, nothing
  else. Inside the shell it is `PageState`, which derives "Back to <place>" from
  the closest destination the person can open (else home); pass `back` only when
  the record was opened from somewhere else, `onRetry` only when retrying can
  help. Outside the shell it is `FullPageError`, under the public top bar. A missing page or
  record draws `art="lost"`; `search` belongs to
  a search with no results, `warning` to failures.
  `check:patterns` rejects other whole-page error states. A failed region inside
  a page that has content is a `LoadFailure` in the place of its content (the
  same centred layout, the reason, Retry only when it can help). A failure beside
  content that stays on screen, or a failed action, is a `ContextualError`.
  The illustrated full-page error is only for unknown URLs outside the shell.
- Auth and single-card public pages use `AuthFrame` + `AuthCard` (448 px,
  title left, anchored at one height).
- Loading: nothing for loads under 300 ms, then skeletons; actions use the
  button's own spinner. A whole page shows a lone `Spinner` only while the
  session is checked, before there is a shape to reserve.
- Errors show in the failed region with a translated cause. Pass the caught error, never its text, beside `onRetry`: the component hides Retry when trying again cannot help (R038).
  Backend text is never shown raw.

## 4. Action intention

| Action | Pattern |
| --- | --- |
| Reversible (archive, remove tag, mark done) | Runs at once, toast with Undo for 6 s |
| Irreversible or mass (delete, send email to N, reset queue) | `AlertModal`: title is a question naming the object ("Delete “North room”?"), consequence line, button repeating the verb, red only when it deletes or revokes data (`alert-modal-titles.test.ts` checks the question) |
| One usual action with variations (export, and other exports) | `SplitButton`; a `DropdownMenu` when no option leads |
| Single setting | Switch, applies at once, inline "Saved" |
| Multi-field form | Explicit Save in `FormActions` (Save first, status last), dirty guard |
| Reversible for some records only (deleting a role whose members would lose their Wallet passes) | Undo where the API restores everything, `AlertModal` for the rest |
| Critical mutation | Button locks while in flight, idempotency key |

One primary button per view and per dialog footer. Destructive styling only
on the button that confirms deleting or revoking data; sending is irreversible and
still not red.

## 5. Motion

What moves, when and for how long is a closed list with every case to try:
`/design-system?view=motion`. What is not on it does not move, and a new one is
added there in the same change. How it is built:

- Times and curves are tokens in `theme.css`. `--ease-fade` is for opacity and
  colour; `--ease-move`, a critically damped spring, for all that moves or grows.
  A dialog is solid long before it settles.
- dnd-kit rows take `sortTransition`, so sorting uses the same curve.
- Overlays open and close with a CSS transition both ways, in one place
  (`globals.css`, by `data-slot`), so closing one halfway goes on from there. A
  keyframe always starts at its beginning, and that is a visible jump. Radix
  unmounts at once unless an animation is running, so the closed state also runs
  `leaving`, which moves nothing.
- Menus, popovers, lists and hints are there at once and only fade out, evenly.
  Dialogs grow and panels slide.
- `CommandDialog` opens with a shortcut, so it passes `instant` to
  `DialogContent`. A Radix tooltip opens as `delayed-open` or `instant-open`,
  never `open`, and the second one does not animate.
- `HoverHint` is the only hover hint: never the browser's `title` (`check:patterns` fails on
  it). `IconButton`, and an action that lost its label for lack of room, already
  carry one.
- An overlay stays mounted while it leaves: never `{item && <Modal open />}`;
  use `useOverlayPresence(item)` and pass its `open`, `value` and `key`.
- `Fold` opens `CollapsibleContent` and `AccordionContent`. It sits inside
  Radix's element, which stops its own transitions to measure itself. A
  `DisclosureButton` in a heading or a toolbar opens a `DisclosureRegion`, never
  `{open && …}`.
- `useTravel` carries every `data-travels` from its old place to the new one,
  also between lists, and marks the one that went furthest. Give it an `order`
  that only changes when the data does.
- `useSlidingMark` does the same for the mark of a segmented control or an
  underline nav. `data-enter` is only for a state that replaces another in the
  same place, never for a page that loads.
- `RowList` closes the gap when one row leaves and opens it when one enters
  (`useClosingGap`). Several rows at once are a search or a new order, and never
  move.
- Code animates through `animate(element, frames, { time, curve })` in
  `lib/motion.ts`, which asks for both tokens and does nothing with reduced
  motion. `mark(element)` tints something for a moment.
- `pnpm check:motion` (`scripts/check-motion.mjs`, in `pnpm lint`) fails on a time
  or curve written by hand, `transition-all`, a keyframe entrance, keyframes
  without a still version, an animated width or position, a direct
  `element.animate()` and an animation library. Loops have no duration to share,
  and the drawings (`styles/drawings.css`, `auth-cast.css` and the files the
  script names) act at their own pace.
- Under `prefers-reduced-motion`, one global rule leaves transitions only colour,
  opacity and shadow. A keyframe animation of your own adds
  `motion-reduce:animate-none`.
- `e2e/browser/motion.spec.ts` covers it, closing halfway included.

`EmptyArt` outlines "boil": a continuous loop of three redraws at 5 fps, with no
movement or change of pose, only while on screen in a visible tab, and still
under `prefers-reduced-motion`. It lives in `boiling-line.ts`; drawings do not
animate on their own.

## 6. Enforced bans (`pnpm check:patterns`)

In `apps/web/src/app` and domain components (the Retry rule also covers mobile):

- `SectionCard`, `Card`, `ui/badge`, raw `ui/dialog`, raw `<table>` / `ui/table`
  outside `DataTable` and the documented grids (schedule, RSVP matrix).
- `DataTable searchable` (search belongs to `ListToolbar`), `PageHeader actions`,
  a search button in `ListToolbar` `actions` (search applies while typing).
- A default-variant button as a `PageSection` action (one primary per view).
- `truncate` on a link or anchor without a block or flex display.
- Hand-rolled search inputs (magnifier + `Input`), hand-rolled empty text.
- A status in `PageHeader` `titleControl`, anything but a status in its `state`, a
  status in a row's `trailing`, in a right-aligned column or in the `name` column, and
  `ContainedStatusContext` outside `PageHeader`.
- A second status presentation: a component named `…StatusDot`, `…StatusPill`,
  `…StatusChip` or `…StatusTag`, or `TONE_DOT` / `TONE_ICON` / `TONE_WASH` used outside `Dot`
  and `StatusBadge`.
- A type role written by hand (`text-xs text-muted-foreground` for `type-meta`,
  and the other pairs in the script), `leading-*` beside a type size (`leading-none`
  in chips and keys excepted), `uppercase` or `tracking-*` outside TV and the
  wordmark, a field that sets its text by screen size, and a CSS `font-size` without a
  token.
- A colour outside `styles/theme.css`, or a retired second name for one
  (`bg-shell`, `text-card-foreground`, `bg-sidebar`).
- `Button` without text used as an icon button (use `IconButton`).
- `Button asChild` or `IconButton asChild` around a `Link` or `<a>` (use `LinkButton`
  or `LinkIconButton`).
- `DotsThreeIcon` outside `MoreMenu`: a hand-built `⋯` trigger (use `MoreMenu`, or
  `RowActions` in a list row).
- `<Alert variant="destructive">` outside `ContextualError`. The few alerts that hold
  a list, a choice or a warning are named in the script.
- An `Alert` restyled through `className` (colour, border, radius, padding), or a
  `Button` in its `action` (use `AlertAction`, or `LinkButton` with `ALERT_ACTION`).
- `UserAvatar` with a `userId` and `image={null}`: the account photo is lost.
- Native elements that have a shared component, outside `components/ui`, the shared
  components themselves and the design-system docs: `<input>` other than radio,
  checkbox, file or hidden (`Input`, `SearchField`, `PasswordInput`, `DateTimeInput`),
  `<textarea>`, `<select>`, `<kbd>` (`ShortcutKbd`), `<button>` (`Button`,
  `IconButton`), an `animate-spin` spinner (`Spinner`), and `<p role="alert">` error
  text (`FieldError`).
- Control height utilities (`h-7`, `h-8`, `h-9`, `h-10`, `size-7`, `size-8`) on
  controls, and `duration-*` / `ease-*` utilities.
- `CaretRight` chevrons in `DataTable` columns; form controls in a column's
  `cell` (except `schedule/`, the RSVP matrix and the Libraries table); "Select a
  …" placeholders in split views.
- Any view switcher but `UnderlineNav`: `SectionNavigation`,
  `ActionGroup role="navigation"` pills, a `SegmentedControl` with links or
  more than four options, or one passed as `PageHeader nav`.
- Two view switcher rows on one route.
- A section or page title with the same words as the view that opens it (`namedBy`), or
  repeated by a `CountFacts`, a heading, a label or the first column of its section.
- A list or table capped at the content width.
- A hand-drawn Retry in a file that never asks `canRetry` (web) or `isTransientError`
  (mobile), and `error={new Error(…)}` beside `onRetry`. The exceptions and their reasons
  are in the script. The types of `ContextualError`, `LoadFailure` and `PageState` also
  reject `onRetry` without the caught error, or with its text.
