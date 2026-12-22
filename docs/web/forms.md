# Forms, pickers and search

Part of the [web conventions](../../apps/web/README.md).

## Date and time

Date and time inputs (`DateTimeInput`) and every formatter in `lib/datetime.ts`
work in the **event's** timezone (`GET /api/me` `eventTimezone`, published by
`SessionProvider` to `lib/event-time.ts`), not the browser's. Convert with
`toDatetimeLocal` / `fromDatetimeLocal` (DST-safe, from
`@hackos/shared/event-time`); never `new Date(localString)` or
`getHours()` on a typed value. When the browser sits in another zone,
`DateTimeInput` and the schedule's time columns add a terse zone name.

## Popovers and pickers

Popovers (`MultiSelect`, `UniversityPicker`, `TimezonePicker`, `UserPicker`,
`EntityCombobox`, `CityPicker`) find the overlay they live in by themselves
(`useDialogPortal`): call sites pass nothing. Sizing rules are in
[`docs/design-web.md` § Lists that open](../design-web.md#lists-that-open-select-menu-combobox).

Searchable pickers expose their real dialog popup through `aria-controls` and
`aria-haspopup="dialog"`; ArrowUp/ArrowDown opens it, then cmdk owns search and
option navigation. `Command` supplies a localized search name by default; pass
`label` for a more specific purpose. Controlled dialogs, confirmation dialogs
and side panels restore their external opener even without a Radix Trigger;
an explicit `onCloseAutoFocus` that prevents default retains ownership of focus.
Question controls associate their group, description and editing status with
unique labels; score buttons retain their native button/pressed semantics.

`DropdownMenu`, `Select`, and `Popover` detect when their trigger lives inside a
`Modal`, `SidePanelEditor`, `AlertModal`, or another overlay and keep their
content in that surface's dismissable layer. Call sites do not need a second
portal or a manual `modal={false}` override for nested menus; the trigger stays
operable while the child is open.

**Picking a user or an entity from a list — don't hand-roll a `<Select>`.**
`UserPicker` is a type-ahead combobox over a server-searched user endpoint
(`/api/users`, `/api/projects/member-candidates`, …) — pass it a `search`
function, it debounces and renders results in a `Command` popover.
`EntityCombobox` is the client-side-filtered counterpart for a list you've
already fetched in full (enterprises, activities): pass `options`, `getId`,
`getLabel`. Reach for a plain `Select` only for small, fixed, non-growing
option sets in forms (enums, statuses); anything backed by a table that a staff
member could plausibly type into a search box should use one of these two
instead — a flat `<Select>` over dozens/hundreds of rows is unusable.

## Selects inside overlays

Select menus in dialogs, confirmations and side panels use item alignment, as on
pages, so a long list may cover its trigger to fit the window. Those panels are
centered or docked with insets, never a resting `transform`, because item
alignment positions in window coordinates. Inside a popover or menu, whose
content is translated, a Select stays trigger-anchored (popper). Explicit
positioning choices remain supported.

Directory pickers for degrees and universities keep long selected names within the
field width; option names wrap inside a scrollable list. Confirmation dialogs,
like editors, provide a dedicated child portal layer outside their scrolling body
so nested pickers remain above actions and inside the modal focus scope. Directory
lists use the viewport as their collision boundary.

## Search

Every web text search uses `normalizeSearchText` from `src/lib/search-text.ts`
on both the query and the text being matched. Server-side substring searches use
parameterized SQL in the form `unaccent(column) ILIKE unaccent($n)` (with
`likeContains` for the bound pattern), so case and accents do not affect results.

Picker searches ignore case and diacritics (`ingenieria` matches `Ingeniería`),
without changing labels or stored selections. Shared Command filtering keeps its
fuzzy ranking and keywords after normalization; explicit custom filters still win.
Directory and account autocomplete endpoints perform the same comparison server-side.
Catalog creation suggestions do not offer accent-only variants of current results.

## Validation

Form validation runs on blur: React Hook Form uses `mode: "onBlur"` and
`reValidateMode: "onBlur"`; `FormControl` also validates custom controls when
focus leaves their boundary. Compound controls may report completion with an
eventless blur callback; the shared control handles both that callback and DOM
focus events. Dynamic application/project fields use
`validateFieldOnBlur`, including phones, required consent, choices and configured
rules. Compound pickers validate on close or departure, using the latest changed
value. Submit retains full validation and first-error focus as a safeguard.

## Focus after a save

Return focus with `useFocusWhenSettled`, never with `requestAnimationFrame`: a
frame can run while the target is still disabled or not mounted, and the focus is
lost.

## Unsaved changes

Unsaved-change guards (#1180) use the shared `UnsavedChangesProvider` and
`AlertModal` for links, router push/replace to another route and opted-in browser Back
(query-only changes on the same route, such as tab sync, pass through). Keep editing
receives initial focus. Tab close/reload retains native `beforeunload`; in-page
category switches await `confirmDiscardUnsavedChanges` before changing state.

## Markdown and side-panel editors

`MarkdownField` is the editor for authored descriptions: a minimal format bar,
a Write/Preview toggle rendering through `Markdown`, and the editing rules the
mobile app uses (`@hackos/shared/markdown-edit`). One-line summaries of such text
use `plainPreview` from the same module, never the raw Markdown.

An activity, project or help request description is Markdown wherever it is read:
`Markdown` on its own page or panel, `Markdown` behind a `DisclosureButton` in a
form whose rows ask for something else such as the RSVP list, and `plainText` for a reader that
cannot render it, such as a calendar file. Never print the field directly.

`SidePanelEditor` is the focused-record counterpart to `Modal`: it opens a
right-side editor over the current workspace, with a fixed title/actions area
and independently scrollable form body. Use it for a single record's details;
keep blocking confirmations in `Modal` and deep, bookmarkable workflows on a route.

## Question-owned catalogs

Question-owned catalog controls (`LibraryPicker` and `LibraryManager`) reuse the
shared MultiSelect and destructive AlertModal. Catalog management is embedded in
the question editor, never the general Libraries settings. See
[question-owned libraries](../form-libraries.md).
