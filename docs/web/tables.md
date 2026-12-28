# Lists, tables and filters

How management lists are built. How a table looks and what a cell may hold: [`ui-standard.md`
§3](../design/ui-standard.md#3-components) and [tables and lists](../design/web.md#tables-and-lists).

## `DataTable`

Every management list is the shared `DataTable` (`components/common/data-table.tsx`). Rows only read; a field
changes in the record or in a `SidePanelEditor`. `pnpm check:patterns` rejects chevrons, form controls and
`editable: true` in a `cell`, except in the grids edited in place (schedule, RSVP matrix, libraries).

| Need | API |
| --- | --- |
| Hide what every row shares | `hideConstantColumns`. Only `attribute` columns (type, group, location) hide, never a status or a live figure |
| Totals | `footer` on the columns. They cover all of `data`, not the page, and phones do not show them |
| Open a record | `getRowHref` makes the first cell a link; `onRowClick` is for rows without a page |
| Row actions | `rowActions`: one main task in view, the rest in `⋯` |
| Bulk selection | `selectable`, with the `selection` of `ListToolbar` in place of the toolbar |
| Phones | `renderMobileRow` with `MobileRow` or `MobileLinkRow`; labeled values are `MobileFacts` |
| A person | `PersonCell` |
| Nothing to show | `empty`, and `filteredEmpty` when a filter is the cause |

Change the look in the shared files, never in a screen. A table with `renderRow` mounts one layout at a time,
because sortable rows register their id when they mount.

## Pages from the server

- Pass `sort` and `onSortChange`, so a heading asks for the next order instead of sorting the loaded rows.
  Pair the table with `usePagedResource` and `RangePager`.
- `RangePager` goes right after its list, as a sibling. `useSteadyPager` reads the list before it to keep the
  buttons still between pages (`e2e/browser/pager-steady.spec.ts`).
- Its page field needs a total and an API that opens any offset. Never show it over a list that only reads
  forward.

## Filters

`FilterMenu` is the only menu of categorical filters. The page owns the values and the filtering.

- Options of one category combine with OR, categories with AND.
- The options are the values the list can show, with their counts, and stay the same while the text search
  changes.
- A category that is never empty gives its `resetValue`, so clearing returns to it.
- The counter adds up the chosen options, not the categories.

## People

The Users list and role membership read the whole directory through `lib/user-directory.ts`, 200 accounts at a
time, and page the filtered result in the browser. That 200 is the API's batch, not a limit of the list. A
directory that fails to load says so with a retry: missing members never look like an empty role.

## Libraries

Settings › Libraries shares `LibraryTable` and `LibraryToolbar`. A name is edited in place; only diet
restrictions, with three languages, open an editor. Catalogs whose values merge pass the `selection` of
`useLibraryMerge` and open `MergeDialog` ([merging values](../features/form-libraries.md#merging-values)). Put
`LibraryDuplicates` between toolbar and table, and keep the table loading until the [suggested
duplicates](../features/form-libraries.md#suggested-duplicates) arrive, or the list moves.

The catalogs of a question (`LibraryPicker`, `LibraryManager`) are managed in the question's editor, never
here ([form libraries](../features/form-libraries.md)).
