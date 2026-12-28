# Lists, tables and filters

Part of the [web conventions](../../apps/web/README.md).

## Management table (`DataTable`)

Every management list is the one shared `DataTable` (`components/common/data-table.tsx`):
frameless, 40 px header, rows of 40 px (one line) or 56 px (name over a `ROW_META`
line). Rows only read (docs/design/ui-standard.md §3); a field changes in the record or a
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
| Narrow screens | `renderMobileRow` returning `MobileRow` (`leading`, `title`, `name`, `control`, `actions`, `trailing`, facts as children) or `MobileLinkRow` (`title`, `href`/`onOpen`, `control`) from `mobile-row`; labelled values are `MobileFacts`. A person in a cell is `PersonCell` |

Change the look in those shared files, not in screens; spacing after a right-aligned
column belongs to `DataTable`. A table with `renderRow` (sortable rows) mounts one
layout at a time, because sortable rows register their id on mount. Manage schedule and
settings libraries are grids edited in place (`grid`, `editable`, `editable-cells`).

## Server-paginated tables

Tables that show one server page pass `sort`/`onSortChange` to DataTable so header clicks
report the next sort to the caller instead of reordering the loaded rows, and pair it
with `ListToolbar`, `usePagedResource` and `RangePager` (see the certificate lists).
`RangePager` goes right after its list, as a sibling: `useSteadyPager` reads the list before it to
keep the buttons still between pages (`e2e/browser/pager-steady.spec.ts`).
Its page field needs a total and an API that opens any offset; never show it over a list that
can only read forward.

## Filters

Management toolbars with several categorical filters use `FilterMenu` from
`components/common/filter-menu.tsx`: one category menu, desktop submenus,
mobile back navigation, and removable chips for active values. Values and
filtering remain controlled by the page. See the
[list filter standard](../design/web.md#list-filter-standard).

## Users roster and directory

The Users roster groups export, invitations and review accounts in an outlined
actions menu at the far right of its header. Search, filters and visible fields
share a separate toolbar. Filters allow multiple selections and match any selected
criterion; removable chips scroll horizontally below search. The counter totals
selected criteria, not categories. Its visible-field picker is called Columns on
desktop and Tags on mobile. Mobile entries keep the name as their drill-down
title and render each selected remaining field as a labeled tag, using the same
column selection as the table (including presence when authorized).

Users and permission-role membership resolve the full active user directory through
`lib/user-directory.ts`, following `/api/users` offsets in batches of 200.
The Users table paginates the complete filtered/sorted result with a persisted
page-size selector (25, 50, 100 or 200 rows; default 50; hidden below 640 px, where the page
field takes its room). Changing size returns
to the first page;
200 is the API batch size, not a roster limit. Joined displays date and time
in the event zone and sorts by the full creation instant. Directory failures remain
visible and retryable rather than silently leaving role members unresolved.

## Settings libraries

Settings → Libraries shares `LibraryTable` and `LibraryToolbar` (search and add in one
row) across its catalogs. A name is renamed in place (`libraryNameColumn`); merge and
delete are in the row menu; only dietary restrictions, with three languages, open an editor.
`LibraryAddButton` adapts its label to container width (full label,
short add label, then icon only) without forcing a second row. Keep filtering
with the owning manager over the loaded catalog. Catalogs whose values merge
(universities, degrees, categories) pass `selection` from `useLibraryMerge` and open the
shared `MergeDialog` ([merging values](../features/form-libraries.md#merging-values)). The same hook
reads the [suggested duplicates](../features/form-libraries.md#suggested-duplicates): put
`LibraryDuplicates` between the toolbar and the table, and keep the table loading until
they arrive.
