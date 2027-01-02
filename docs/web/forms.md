# Forms, pickers and search

How form controls are wired on the web. How a form looks and saves: [forms and
saving](../design/web.md#forms-and-saving).

## Date and time

`DateTimeInput` and `lib/datetime.ts` work in the event's time zone ([event
time](../design/README.md#event-time)). Convert with `toDatetimeLocal` and `fromDatetimeLocal`; never
`new Date(localString)` or `getHours()` on a typed value.

- The browser's own date and time fields follow the computer's format instead of the app's, so they are never
  used (`pnpm check:patterns`). `lib/typed-date.ts` reads what is typed and `common/calendar.tsx` is the
  calendar.
- `onChange` fires for a complete date or time while typing, and for a short one (`23/12`, `9`) on leaving or
  Enter. Text it cannot read blocks the form's submit. A screen that saves without a `<form>` receives the
  last valid value.
- In tests, find the two inputs by `data-part="date"` and `data-part="time"`.

## Pickers

| Options | Control |
| --- | --- |
| Few and fixed: a state, a kind | `Select` |
| People, searched on the server | `UserPicker` with a `search` function |
| Anything else backed by a table and already loaded | `EntityCombobox` |
| Several values | `MultiSelect` |

- A flat `Select` over tens of rows is unusable: use a searchable one for whatever staff could type.
- Lists inside a dialog, side panel or confirmation find it by themselves (`useDialogPortal`). Never pass a
  second portal or `modal={false}`. Their placing rules are in [lists that
  open](../design/web.md#lists-that-open-select-menu-combobox).
- Dialogs return the focus to what opened them, also without a Radix trigger. An `onCloseAutoFocus` that
  prevents the default takes over that job.
- `Command` has a translated search name; pass `label` for a more exact one.

## Search

- In the browser, pass both the query and the text through `normalizeSearchText` (`lib/search-text.ts`).
- On the server, use `unaccent(column) ILIKE unaccent($n)` with `likeContains` for the pattern.

Both ignore case and accents (`ingenieria` finds `Ingeniería`) and never change labels or stored values.

## Validation

- Create every React Hook Form form with `useAppForm`, never `useForm`. Leaving a field checks only the format
  of what was typed; a blank field stays quiet until submit (`lib/form-blur.ts`). `FormControl` does the same
  for custom controls.
- Application and project fields call `validateFieldOnBlur` on submit, and on blur only when `isLeftBlank` is
  false.
- Submit checks everything and focuses the first error.

## Focus after a save

Return the focus with `useFocusWhenSettled`, never with `requestAnimationFrame`: a frame can run while the
target is still disabled or not mounted, and the focus is lost.

## Unsaved changes

`UnsavedChangesProvider` asks before links, router changes to another route and, where opted in, the browser's
Back (#1180). Changes of only the query pass. Closing the tab uses the browser's own `beforeunload`. Switching
category inside a page awaits `confirmDiscardUnsavedChanges` before changing state. A page
that has just deleted its own record leaves with `useLeaveDeleted`, never `router.push`: it would ask to keep
changes of something that is gone.

## Markdown and side-panel editors

- `MarkdownField` is the editor of long descriptions, with the same editing rules as the app
  (`@hackos/shared/markdown-edit`).
- The description of an activity, project or help request is Markdown wherever it is read. Render it with
  `Markdown`, summarize it in one line with `plainPreview`, and use `plainText` for a reader that cannot
  render it, such as a calendar file. Never print the field directly.
- `SidePanelEditor` edits one record over the current page. Blocking confirmations go in an `AlertModal`, and
  long work that needs its own address goes on a route.
