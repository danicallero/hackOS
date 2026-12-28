# Feedback: toasts, errors, loading

How a screen says what happened. Which one to use: `pnpm design-system messages toast` and [empty, error and
status](../design/web.md#empty-error-and-status).

## Toasts

Use `@/lib/toast`, never Sileo directly.

- **Never render `ApiError.message`**, which is English text from the server. Use
  `apiErrorText(err, t, t("couldNotX"))` (`lib/api-error-text.ts`), which finds the translated cause.
  `pnpm check:api-error-messages` enforces it ([errors](../api/errors.md)).
- Give every toast a short heading of two or three words that names the action:
  `toast.error(message, t("addChallengeLabel"))`, or `compactTitle` in the others. A message that does not fit
  becomes the description under it. Never "Action failed".
- An error stays until it is closed, so it takes no `duration`. Success and info leave soon; warnings and
  actions wait longer. At most three temporary toasts show in each position, and an identical one does not
  repeat.
- `undo` is the way back of a reversible action. The adapter owns its label, time (`UNDO_MS`) and shortcut;
  never build it as an `action`.
- `showErrorToast(error, title, { retry: { run, loading, success } })` is for a failure worth repeating. `run`
  returns a promise that rejects when it fails.
- A toast closes when its action runs. `onClose` runs once however it leaves, so state that waits for a toast
  resets there, never only in `action`.
- `toast.promise` covers loading, success and error; `toast.loading` stays until it is replaced.
- An action needs a real consequence, and a critical failure is also shown in its place with a retry.

## Retry

- `StaleDataNotice`, `LoadFailure` and `ContextualError` share `RetryButton`, which shows the attempt until it
  ends. `onRetry` returns the promise of the reload; a caller without one passes `retrying`.
- A retry sends what the form holds when it is pressed, never the value that failed: pass the current handler
  (`onRetry={save}`), not one kept with the error.

## Dialogs that save

`Modal` and `SidePanelEditor` take two props (`components/ui/overlay-guard.tsx`):

- `pending` while saving: nothing closes the dialog. Never write that lock by hand.
- `dirty` with unsaved changes: a click outside leaves it open; Escape, × and Cancel close it. Typed text
  counts without the prop, so pass it for the other controls, or `false` when there is nothing to lose.

## Loading placeholders

Use the `Skeleton*` pieces of `components/common/skeletons.tsx` inside one `SkeletonRegion`, with sizes from
the constants the real component exports ([stable page
height](../design/web.md#stable-page-height-and-single-frames-hard-rule)). `check:patterns` rejects a raw
`Skeleton` with a height elsewhere.
