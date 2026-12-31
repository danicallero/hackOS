# hackOS UI standard (web)

The contract for web screens: page templates, sizes, how the shared components are put
together, and what `pnpm check:patterns` rejects. Code cites its section numbers, so
they are fixed.

When and how to use each component is in `/design-system`, which wins over this file
(`pnpm design-system [entry…]`). Tokens, layout, overlays and branding are in
[`web.md`](./web.md); accessibility and copy in [`README.md`](./README.md). Where those
two disagree with this file about a component, this file wins.

## 1. Seven page templates

Every route is exactly one template.

| Template | Use for | Anatomy |
| --- | --- | --- |
| **T1 Index** | N records you search, filter and open | header → `UnderlineNav` views → `ListToolbar` → `DataTable` → pagination |
| **T1s Short index** | ≤10 fixed records (forms, queues, catalogues) | header (create action) → plain list, no search, no filters. When people compare records before opening one (roles), `ListPreview` |
| **T2 Record** | One person, company, project, challenge, role, form | way back + title → its status right after it → the key facts on the line under it → `UnderlineNav` → main column (max 760) + `PropertyList` panel (360, sticky); project and challenge workspaces expand the main column. Person, company and project pages are tinted by `HeroBackdrop`: the record's own image blurred, else its color |
| **T3 Inbox** | Work through items one by one (help desk, reports, accreditation review) | `SplitView`: list 360 + detail; the first item is selected on arrival, J/K move |
| **T4 Settings** | Event, module and catalogue configuration | `SettingsNav` 220 + sections (max 800, label above field); `ContextualSaveBar` appears only when dirty; single switches apply at once; a searchable catalogue keeps Add beside its search, an editable form list grows from its end |
| **T5 Dashboard** | Overview and statistics | `KpiStrip` (3–5 figures in one band, no boxes) → `ChartPanel`s in a 2-column grid; every figure links to the filtered list |
| **T6 Live console** | Judging, rooms of the event, TV control | sticky `LiveBar` (scope + connection) → lanes |
| **T7 Planner** | Schedule, talks, help desk hours | `TimeGrid` (resources × time) with a list view as the alternative representation |

Common to all:

- **Header.** The title, its actions and the `UnderlineNav` views stay on screen while the
  page scrolls (`components/common/sticky-top.tsx`), in windows of at least 1024 × 640 px.
  Company pages are the exception: their header also holds the company's data. The `h1`
  top is the same on every page.
- **Sidebar.** Floating, 240 px, an inset card with the frame radius and the floating
  shadow. Labels are one or two words, or two joined by "and" (`navTitle`), and never truncated; group labels are
  `type-label`, muted, never uppercase; items are 14/20 and 32 px high. A group header folds
  its group; the group holding the current page stays open, and folded groups are remembered
  per account.
- **Display face.** Only the `h1` uses it, and the state under a project's drawing
  (`ProjectStatus`); other roles are in [`web.md`](./web.md#type).
- **Width.** Tables, lists, inboxes and workspaces take the whole width (`PageLayout
  width="workspace"`); forms and prose keep their maximum. `check:patterns` rejects a
  `DataTable`, `ListToolbar`, `SplitView` or a page of `RowList`s under a `PageLayout`
  without a `width` or with `reading`. A person's own short lists (My companies, My
  applications) are no exception; a `RowList` that is a section of a record keeps the
  record's width.
- **Position.** Content starts 32 px from the sidebar and 24 px from the top, left-aligned
  at every width.
- **Vertical rhythm.** 24 → title row 36 → 12 → views 36 → 16 → toolbar 36 → 16 →
  content. Gaps and insets are tokens ([`web.md`](./web.md#spacing-targets-and-tokens));
  pages add no margins of their own. The header, body and footer of an overlay share one
  edge.
- **Picture of a record.** In `PageHeader` it is never shorter than the title's line plus
  the line under it: `size-header-mark` (50 px); larger for a company's logo and a
  person's photo on their own record. The text, the arrow and the actions are centred
  beside it from 768 px, also when the title wraps. Below that, the sidebar control, the
  arrow and the page's actions share a bar above the identity
  (`e2e/browser/record-header.spec.ts`).
- **Person profile.** One centred column: photo, name, one line, facts, bio, links with
  their network's symbol (`SocialLinks`), then its sections (`RecordLayout centered`).
- **Sibling views.** One `UnderlineNav` under the title is the only view switcher. A
  segmented control only changes the representation of the same data (Table | Calendar)
  and sits at the toolbar's end.
- **Sideways scrolling.** A row fades only on the side that hides something (`useEdgeFade`
  + `edge-fade`): filter chips at any width, views and table columns on phones
  (`max-md:edge-fade`).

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

Switch 40×24, checkbox 16 px box in a 24 px target. Type sizes are in
[`web.md`](./web.md#type).

| Radius | px | Used for |
| --- | --- | --- |
| control | 6 | Inputs, selects, search, filter and every toolbar button |
| surface | 8 | `Surface` |
| overlay | 8 | Menus, popovers, dialogs, side panels |
| full | pill | Chips, avatars, and the brand pill buttons in headers and form actions only; never mixed with control radius in one row |

A control inside another keeps the same gap on every side it is near (4 px in a field) and
a concentric corner: the outer radius minus the gap, or a pill in a pill. Its hover wash
never touches the outer border. `FieldAction` is the only button at the end of a field.

**Fields on touch.** Below 16 px drawn, iOS zooms the page into the focused field and
leaves it cut off. `globals.css` sets every field to `--font-size-touch-field`, over any
class of its caller, and `usePageZoom` makes up for a Safari page zoom under 100 %. Never
stop the zoom with `maximum-scale` or `user-scalable`.

**Width of a phone.** No page scrolls sideways from 320 px. A button that keeps only its
icon there takes `iconOnly="phone"`, not a padding of its own.
`e2e/browser/phone-width.spec.ts` checks the main routes.

**Height on a phone.** The content starts as high as it can: one title row, one view row,
one row of controls (`e2e/browser/compact-rows.spec.ts`). Below 768 px:

- Header and section actions stay on their title's row. `PageHeader` and `PageSection` turn
  labels into icons, secondary actions first (`useCompactActions`), so every action there
  has an icon before its label. Only when icons do not fit either do they take a row, with
  their labels. A `PageSection` does the same in a narrow column at any width, so the rules
  of side-by-side columns stay level.
- The header holds what people open the record for. A rare command (delete, return to the
  team) is a text button at the foot of the record.
- The facts of a row wrap on one line (`MobileRow`, `MobileLinkRow`), never one line each.
- The order of a list is an icon in its `ListToolbar`; `DataTable` puts it there. Without a
  toolbar, a list of 10 rows or fewer has no order control.
- The representation, and anything that only applies to it, share one row. A legend is one
  line that scrolls sideways.
- A choice of two or three states in a row uses icons beside the label
  (`PermissionStateControl`).
- A segmented control beside a search passes an `icon` per option, which replaces the label.
- What filters or scopes the content leaves the header for the page, as in Statistics. A
  third header action goes into its `⋯` menu.

## 3. Components

**Header.** `PageHeader` only: way back (arrow), title, `count`, the status right after it
(`state`), the facts on the line under the title (`meta`), then the actions: one primary
(the page's create action lives here, never in the toolbar), at most two secondary, the
rest in `⋯` (`MoreMenu`). No subtitle unless it states a policy or consequence. A record
whose title is a sentence (an audit entry) passes the same words with links as `richTitle`;
`title` stays plain text for the browser tab.

**Navigation depth.** Sidebar → `UnderlineNav` → toolbar. Never two view switcher rows,
layouts included. Saved subsets of one list ("All / Open / Mine") are views only when the
screen has no view row yet; under a tabbed section, a layout or a record's views, a subset
is a toolbar filter or toggle (the URL may still say `?view=`). Never separate pages. An
object's `?view=` set is `ObjectViewsNav`.

**Views.** `UnderlineNav`, passed as `PageHeader nav` or above the section it switches.
Views that do not fit fold into "More", with the current one always in the row; below
768 px the row scrolls. Routes and `?tab=` views pass `items` with `href` and `current`;
in-page panels pass `value`/`onValueChange` inside a `Tabs` root and get the ARIA tabs
pattern.

**Toolbar.** `ListToolbar` only, on one row:
`[search] [Filter ▾] [applied chips…] … [representation] [Columns] [Export]`. Below 768 px
the applied chips scroll in their own row. Each applied category is one `FilterChip`,
whatever number of values it holds. The page owns the query and any URL state.
Toolbar buttons are outline, never primary. A command that is not about this list, such as the
page's settings, goes in the header.

**Table.** `DataTable` only, open (no frame); a custom `renderRow` returns a
`DataTableRow`.

- The whole row opens the record and the first cell is a real link, without a chevron.
  Editable sheets have no row click.
- Cells are read-only: change a field in the record (`PropertyList`) or a
  `SidePanelEditor`. The exceptions are under [In-place editing](#in-place-editing).
- Text is one line with an ellipsis, and a tooltip only when it is cut. Numbers are
  right-aligned and tabular. Only the sorted column shows its arrow. Empty cells are blank, never "—" or "No X".
- A column whose value is the same on every row is hidden and becomes a filter or a view
  (`hideConstantColumns`, `attribute`); status columns and live figures stay. A column blank
  on every row is always hidden (`emptyColumnIds`), except the first one and one with a
  total.
- At most 6 columns by default; the rest go in `Columns`.
- Row actions: at most one inline icon for the screen's main task, then `⋯`, hidden until
  row hover or focus and always visible on touch. Destructive actions are never inline.
- A checkbox column exists only if bulk actions do. Selecting replaces the toolbar with "N
  selected", the actions and Clear (`ListToolbar` `selection`). A `selectionMenu` sits
  beside Select all, never in the toolbar.
- Creating in an editable table happens in the table: a "+" under it, always in view, and
  the header's create action append an empty row (`TableAddRow`, `TableDraftRow`). Phones
  keep a panel, because the row does not fit. The toolbar never repeats the action.
- Paging is one row, with no footer while the rows fit one page.

#### In-place editing

In-place editing is for filling or correcting single values across many records, or one
property of a record being read. Anything with several dependent fields, or that needs a
Save for the whole set, goes to a `SidePanelEditor`.

| Where | Edited in place | Reason |
| --- | --- | --- |
| Programme sheet (`schedule/`, `schedule-cells.tsx`) | Status, times, type, audience, scanning, publish date, texts, owners | Organisers work the run-of-show as a spreadsheet |
| Merchandising (`SponsorSheet inlineEditing`) | Location, item, observations; "+" appends a row | Companies fill a list cell by cell. Phones open the panel |
| `SponsorSheet` detail panel (merchandising) | The record's fields and its company | The panel is the record. The challenges sheet only reads |
| Catalogues (Libraries, `library-table.tsx`) | Category and directory names; "+" appends a row | A name is the whole record. Entries with more fields get an edit action |
| Judging queues while planning (`queue/`, `QueuesTable`) | Teams and number of rooms of each queue | Trying numbers is what a plan is for, and nothing changes in the event until it is applied |
| Record properties (`PropertyList`: person, role, company, challenge, project, application form) | Every simple field, name included, one at a time | The reader changes what they are looking at |
| Single settings | Switches, applied at once | No form to submit |

Every other table only reads.

- A table that is mostly read and sometimes planned as a whole opens without a field. One
  button turns its numbers into fields in the same place, so no column moves, and
  `ContextualSaveBar` applies, discards or leaves (`QueuesTable`).
- Text cells commit with Enter or the save button under the cell and revert with Escape or
  Cancel; leaving a cell never saves (`InlineTextCell`). Selects save on selection
  (`InlineSelectCell`). Each save confirms with one toast and its Undo; a failed one says
  why at the cell.
- A blank required or invalid value keeps the field open with its `FieldError` floating
  under the cell, so the row keeps its height.
- Every state is drawn on the cell's own box by `styles/cells.css` (`.cell-control` closed,
  `.cell-editor` open), 1 px inside the cell so no scroll container cuts it. A field grows
  over the next cells only while its text does not fit. A cut text shows whole through
  `HoverHint` with `whenCut` (`e2e/browser/editable-cell-states.spec.ts`).
- Moving with Tab or the arrows opens the text it reaches; menus, dialogs and dates only
  take focus.
- Every cell with a typed value builds on `useInlineCell` and `InlineCellEditor`. Escape
  inside an editor in a panel cancels the editor, not the panel (`data-inline-editor`,
  `overlay-guard.tsx`). Only the rows the caller may write show editors.
- In `PropertyList` every value reads as plain text until it is opened, and its editor
  takes the value's own box, so the text does not move. Multiline values keep Enter for a
  newline. Save and cancel sit to the right of the panel when a `RecordLayout` leaves room
  there, and at the end of the row otherwise.

**Records.** `RecordLayout`, with `PropertyList` in the side column and `PageSection`s in
the main one. The label column fits its content up to 160 px, rows are 32 px, and the
list's title rule is level with the heading or control beside it. A text in several languages
is a `MultilingualProperty`, edited in its row like the rest. A property that warns or needs
more than its value is a `DialogProperty`. There is one record per object across
audiences: `ProjectRecord` (gallery, team, staff, judging demo), `CompanyRecordHeader`
(attendee, rep, staff), `ChallengeRecordHeader`.

**Filtered lists (H55).** Reading or acting on an item never makes it vanish: it stays in
place until the person leaves the view or changes the search, filter or page. Only an
explicit delete or archive removes it. Every list whose filter can depend on what a row
action changes goes through `useHeldList` (`@hackos/shared/held-list`, web `hooks/`, mobile
`lib/`); `check:patterns` requires it beside every `SplitView`. The open item lives in
`?item=` through `useSplitItem`, which `check:patterns` requires too; on phones it adds a
history entry, so the phone's back button returns to the list.

**Under the views.** Content starts 16 px below the view row, whatever it is: no `pt-*` on a
`TabsContent`, no padding above a `KpiStrip` or `SplitView`, no `PageHeader` inside a flex or grid
with a gap.

**Inboxes.** `SplitView`. Keep the toolbar in the list column at the same width and
position when filters produce an empty result; the empty state can fill the remaining page.

**Sections.** `PageSection` is the only titled section. `Surface` is the only bordered box,
for an independent object (a judging pane, a ticket, a scanner, a chart).

**Dashboards.** `KpiStrip` (figures) and `ChartPanel` (charts), T5.

**Live consoles.** `LiveBar` (scope, figures, connection), `Lane` and `LaneSection` (one
titled column of live rows), T6. Lanes beside each other go in a `LaneGrid`, which keeps
their headings level (`e2e/browser/room-lanes-alignment.spec.ts`).

**Planners.** `TimeGrid` (resources across, hours down) and `TimeGridRows` (one line per
resource), with `timeWindows` and `timeAxis` folding empty hours, T7.

**Settings.** `SettingsLayout` (with `SettingsNav`), `AnnotatedSection`,
`ContextualSaveBar`.

**Status.**

- A record's status sits on its title's line, right after the last word (`PageHeader`
  `state`), and follows it when it wraps. `state` holds only a status: facts and save states
  go in `meta`, the unsaved mark on its view (`UnderlineNav` `unsaved`), and a control such
  as the judging room selector in `titleControl`.
- A badge marks what needs attention. The expected state is plain text or nothing, and the
  domain wrapper or predicate decides, not each caller (`QueueStatusBadge`,
  `applicationStatusNeedsAction`).
- `StatusBadge` is one icon in the tone's colour and the word in the text colour, from one
  tone map per domain. An `icon` of its own replaces the tone's. A domain wrapper only picks
  the word and tone; it never draws its own marker.
- Only the page header contains it: 22 px, `rounded-mark`, a quiet wash of the tone.
  Everywhere else it is icon and text.
- In a table the status has its own left-aligned column, one per cell. In rows drawn by
  hand, `PageRow` `status` or `RowStatus` gives it that column; in a table's phone rows, and
  in a `PageRow` with `actions` on a phone, it joins the facts under the name.
- A state somebody chose is neutral, not a warning: a paused room is `RoomStatus`,
  everywhere. Static metadata is plain text.
- A `CountChip` is for pending or hidden work, never a total of what is on screen. At most
  two statuses per row, and never two that say the same thing.

**Controls.** A switch applies immediately (optimistic, rolls back with a toast on error).
A checkbox is committed by a button such as Save or Create, or selects rows. No switch
waits for a button. `SegmentedControl` has 2–4 options that change representation, never
navigation, never on/off, never which rows show: an "All" option means it is a filter, and
`check:patterns` sends it to `FilterMenu`.

**Overlays.** Whether something is an overlay at all is decided in
[`web.md`](./web.md#is-it-a-dialog-at-all).

- One field, or picking one item to add, needs no overlay. A text value edits in its row
  with `InlineTextForm` (contact note, stand tag label), and a picker opens inside its
  section with `DisclosureButton` (company members, reminders).
- `SidePanelEditor` (512 / 672 / 896 px) creates or edits one record from a list. One save,
  in the footer, sends every field in one request; `check:patterns` refuses a second one.
  The record's status goes in `state`. It always has the height of the window and the symbol
  of its record (`icon` is required).
- `Modal` `sm`/`md` (384 / 512 px) is for a short decision or a form of one or two fields;
  `lg`/`xl` (672 / 896) only for the review tools. It has no symbol.
- Cancel comes before the main button in every dialog (`modal-cancel.test.ts`), also in the
  ones that delete.
- An export is a `SidePanelEditor` titled "Export" and what it holds, whether it has one file or
  several (`ExportRow`).
- What fails in a dialog or panel whose form is still there is a `ContextualError` beside it, said once: no
  drawing, no toast with the same words.
- `AlertModal` is for an irreversible action (§4), with Cancel focused.
- Never raw `ui/dialog`.

**States.**

- **Empty.** `EmptyState`, always centred in what holds it. A first-time empty replaces the table
  and toolbar; a filtered one keeps them and offers "Clear filters". Inside a
  `PageSection`, a lane, a dialog or a side panel it takes the small size by itself;
  `inline` asks for it anywhere else. `EmptyLine`, without a drawing, is for repeated lanes,
  pickers, search results in a popover, a chart's plot area and a field with nothing to choose,
  under its label.
- **A route with nothing to show** (not found, no access, failed to load, deleted record) is
  one column centred both ways: `EmptyArt`, the title in the display face, one muted line,
  the way out. No header row, nothing else. Inside the shell it is `PageState`, which
  derives "Back to <place>" from the closest destination the person can open (else home);
  pass `back` only when the record was opened from somewhere else. Outside the shell it is
  `FullPageError`, under the public top bar. A missing page or record draws `art="lost"`.
- **A failed region** inside a page that has content is a `LoadFailure` in the place of its
  content. A failure beside content that stays on screen, or a failed action, is a
  `ContextualError`.
- **Errors** show a translated cause, never backend text. Pass the caught error, never its
  text, beside `onRetry`: the component hides Retry when trying again cannot help (R038).
- **Loading.** Nothing under 300 ms, then skeletons; actions use the button's own spinner. A
  whole page shows a lone `Spinner` only while the session is checked, before there is a
  shape to reserve.
- Auth and single-card public pages use `AuthFrame` + `AuthCard` (448 px, title left,
  anchored at one height).

### Coherence

Every part can be right alone and the screen still be wrong: these mistakes only exist once it is
composed, so no component prevents them. `e2e/browser/screen-coherence.spec.ts` opens every page and
view with data, on a desktop and on a phone, and fails on them:

- A region that shows its load failure instead of the content. The recorded data is missing an answer.
- A split button whose halves are rounded where they meet, so it reads as two buttons.
- Two buttons with the same name outside a list. An action has one place: the header, or the "+" of
  its table. An empty state offers it only when neither exists.
- The action that creates, above a table and again in its last row.
- More than 12 disabled controls. What nobody can change here is text: "Everything" for the superadmin
  role, and `TemplateFieldAnswer` for an answer that is only read.
- A toolbar search narrower than 130 px. `ListToolbar` moves its actions to a second line before that.
- The same heading twice, or a heading that repeats the open view.
- An empty state as tall as a page beside another one: `PageSection` gives it the small size.
- The same empty-state drawing twice. Give each section the drawing of its situation (`EMILIA_ART_NAMES`);
  never drop the drawing to pass, because the mascot is part of how hackOS sounds.
- A count of zero in a `CountChip`. No number is the zero.
- A placeholder with the words of its label, or a search that ends in "…".
- Text in capitals.
- A field with another gap than the fields beside it.
- Content that does not start 16 px below the views.

A new `page.tsx` is checked by itself, and fails until it has recorded data
([how](../testing/ui-testing.md#every-screen-checked-as-drawn)). Never silence a failure with an
exception for the page: change the screen, or change the rule here and in the check for all.

## 4. Action intention

| Action | Pattern |
| --- | --- |
| Reversible (archive, remove tag, mark done) | Runs at once, toast with Undo for 6 s |
| Irreversible or mass (delete, send email to N, reset queue) | `AlertModal`: title is a question naming the object ("Delete “North room”?"), consequence line, button repeating the verb, red only when it deletes or revokes data (`alert-modal-titles.test.ts` checks the question). Inside a dialog or side panel, `InlineConfirm` |
| Reversible for some records only (deleting a role whose members would lose their Wallet passes) | Undo where the API restores everything, `AlertModal` for the rest |
| One usual action with variations (export, and other exports) | `SplitButton`; a `DropdownMenu` when no option leads |
| Single setting | Switch, applies at once, inline "Saved" |
| Multi-field form | Explicit Save in `FormActions` (Save first, status last), dirty guard |
| Critical mutation | Button locks while in flight, idempotency key |

One primary button per view and per dialog footer. Sending is irreversible and still not
red.

## 5. Motion

What moves, when and for how long is a closed list with every case to try:
`/design-system?view=motion`. What is not on it does not move, and a new one is added there
in the same change. `e2e/browser/motion.spec.ts` covers it. How it is built:

**Tokens.** Times and curves are in `theme.css`. `--ease-fade` is for opacity and colour;
`--ease-move`, a critically damped spring, for all that moves or grows. dnd-kit rows take
`sortTransition`, so sorting uses the same curve.

**Overlays**

- They open and close with a CSS transition both ways, in one place (`globals.css`, by
  `data-slot`), so closing one halfway goes on from there. A keyframe always starts at its
  beginning, and that is a visible jump. Radix unmounts at once unless an animation is
  running, so the closed state also runs `leaving`, which moves nothing.
- Menus, popovers, lists and hints are there at once and only fade out. Dialogs grow and
  panels slide.
- `CommandDialog` opens with a shortcut, so it passes `instant` to `DialogContent`. A Radix
  tooltip opens as `delayed-open` or `instant-open`, never `open`, and the second one does
  not animate.
- An overlay stays mounted while it leaves: never `{item && <Modal open />}`; use
  `useOverlayPresence(item)` and pass its `open`, `value` and `key`.

**Content that opens, moves or leaves**

- `Fold` opens `CollapsibleContent` and `AccordionContent`. It sits inside Radix's element,
  which stops its own transitions to measure itself. A `DisclosureButton` in a heading or a
  toolbar opens a `DisclosureRegion`, never `{open && …}`.
- `useTravel` carries every `data-travels` from its old place to the new one, also between
  lists, and marks the one that went furthest. Give it an `order` that only changes when the
  data does.
- `useSlidingMark` does the same for the mark of a segmented control or an underline nav.
  `data-enter` is only for a state that replaces another in the same place, never for a page
  that loads.
- `RowList` closes the gap when one row leaves and opens it when one enters
  (`useClosingGap`). Several rows at once are a search or a new order, and never move.

**Code**

- Animate through `animate(element, frames, { time, curve })` in `lib/motion.ts`, which asks
  for both tokens and does nothing with reduced motion. `mark(element)` tints something for
  a moment.
- `HoverHint` is the only hover hint, never the browser's `title`. `IconButton`, and an
  action that lost its label for lack of room, already carry one.
- `pnpm check:motion` (`scripts/check-motion.mjs`, in `pnpm lint`) fails on a time or curve
  written by hand, `transition-all`, a keyframe entrance, keyframes without a still version,
  an animated width or position, a direct `element.animate()` and an animation library.
  Loops have no duration to share, and the drawings (`styles/drawings.css`, `auth-cast.css`
  and the files the script names) act at their own pace.
- Under `prefers-reduced-motion`, one global rule leaves transitions only colour, opacity
  and shadow. A keyframe animation of your own adds `motion-reduce:animate-none`.
- `EmptyArt` outlines "boil": a loop of three redraws at 5 fps, only while on screen in a
  visible tab, and still under `prefers-reduced-motion` (`boiling-line.ts`).

## 6. Enforced bans (`pnpm check:patterns`)

The script is the full list, with its exceptions and their reasons. In `apps/web/src/app`
and the domain components (the Retry rule also covers mobile) it rejects:

- **Second versions of a shared component.** Native `<input>`, `<textarea>`, `<select>`,
  `<kbd>`, `<button>`, `<details>` and date fields; raw `ui/dialog`, `ui/table` or `<table>`
  outside `DataTable` and the documented grids (schedule, RSVP matrix); hand-rolled search
  fields, spinners, error text (`<p role="alert">`), error boxes (`<Alert
  variant="destructive">`), skeleton heights, `⋯` triggers and link buttons (`Button
  asChild` around a link); a `Button` with only an icon.
- **Restyling.** An `Alert` changed through `className`, or a `Button` in its `action` (use
  `AlertAction`, or `LinkButton` with `ALERT_ACTION`); a type role written by hand;
  `leading-*` beside a type size; `uppercase` or `tracking-*` outside TV and the wordmark; a
  field that sets its text by screen size; a CSS `font-size` without a token; a colour
  outside `styles/theme.css` or a retired second name for one; control height, `duration-*`
  and `ease-*` utilities; a focus ring, row hover or box padding of its own.
- **Status out of place.** A status in `titleControl`, in a row's `trailing`, in a
  right-aligned column or in the `name` column; anything else in `state`; a second status
  presentation (`…StatusDot`, `…StatusPill`, `…StatusChip`, `…StatusTag`, or `TONE_DOT`,
  `TONE_ICON`, `TONE_WASH` outside `Dot` and `StatusBadge`); `ContainedStatusContext` outside
  `PageHeader`.
- **Tables and toolbars.** `DataTable searchable`, a search button in `ListToolbar`
  `actions`, `CaretRight` in a column, form controls in a `cell` (except `schedule/`, the RSVP
  matrix and the Libraries table), a list or table capped at the content width.
- **Views.** Any switcher but `UnderlineNav`: `SectionNavigation`, `ActionGroup
  role="navigation"`, a `SegmentedControl` with links, with more than four options or passed
  as `PageHeader nav`; two view rows on one route; "Select a …" placeholders in split views.
- **Actions.** `PageHeader actions`, a default-variant button as a `PageSection` action, a
  Cancel written in a side panel's footer, a Save that does not name its object.
- **Repeated or lost text.** A section or page title with the same words as the view that
  opens it (`namedBy`), or repeated by a `CountFacts`, a heading, a label or the first column
  of its section; `truncate` on a link without a block or flex display; a link that opens a
  new tab without `NewTabNote`.
- **Errors.** A hand-drawn Retry in a file that never asks `canRetry` (web) or
  `isTransientError` (mobile), and `error={new Error(…)}` beside `onRetry`. The types of
  `ContextualError`, `LoadFailure` and `PageState` also reject `onRetry` without the caught
  error, or with its text.
- **A discarded photo.** `UserAvatar` with a `userId` and `image={null}`.
