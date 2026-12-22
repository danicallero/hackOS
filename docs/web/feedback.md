# Feedback: toasts, errors, loading

Part of the [web conventions](../../apps/web/README.md).

## Toasts

Use `@/lib/toast` rather than importing Sileo directly. Toasts live in the
top-right and are compact by default; nonessential supplementary `description`
content expands on hover/focus. Action toasts open expanded, with enough time to
discover and use the action on touch and keyboard too. Any title that exceeds
the available header width (measured with the
app font and current viewport) becomes a description beneath a short localized
action/event title defined at the call site. It expands on arrival and stays open
while temporary feedback is visible, with eight seconds to read it. Existing descriptions and actions
are preserved, and explicit duration/autopilot options take precedence. This also
applies to loading, custom-icon, and promise feedback. Descriptions wrap long
words and links so the full explanation stays inside the surface. Their surface
is intentionally inverted (light toast on dark UI, dark toast on light UI), with
state colors tuned for that surface.

Never render `ApiError.message` (English server copy): use
`apiErrorText(err, t, t("couldNotX"))` from `@/lib/api-error-text`, which
resolves the error reason to localized copy first (`pnpm check:api-error-messages`
enforces it). See `docs/api/errors.md`.

Define a concise localized heading for every toast (usually two or three words).
Errors use `toast.error(message, t("addChallengeLabel"))`, or `{ title: … }`
alongside extra options only for an explanation that needs a separate heading.
The string shorthand defines the compact heading used if the error is long;
brief errors remain a single line. Success/info/warning feedback likewise
uses `{ compactTitle: … }`: short confirmations remain compact, while long text
expands under that contextual heading. `toast.promise` accepts `compactTitle` at
the operation level; failed promises retain the actual server error, expanding
under that heading only when the message is long.
`showErrorToast` accepts the same heading in its options. Avoid generic titles
such as “Action failed” and long titles that combine the action with its reason.

The adapter also exposes Sileo's richer flows:

- `toast.promise(...)` for operations with loading, success and error states.
- `toast.loading(...)` for a long-running operation that must remain visible.
- `toast.action(...)` for an intentional action-state toast.
- `toast.icon(...)` when a contextual custom icon communicates better than a
  status icon.
- `action`, `description`, `icon`, `position`, `duration: null`, and `styles`
  for context-specific feedback.

Routine success/info messages use short defaults (2.4s/2s) so live queue
updates do not pile up; errors, warnings and actions stay visible longer. The
adapter keeps at most three temporary toasts per position, protects persistent
loading work, and coalesces identical plain feedback without restarting its
timeline. A blocking queue-call error opens with its explanation already
visible, while each notification keeps its own Sileo timeline when another
toast arrives.

A toast closes when its action runs. `onClose` runs once however it leaves (×, swipe,
timeout, action), so state that waits for a toast resets there, never only in `action`.

Use an action only when it has a real consequence (for example, Undo). Keep
critical failures inline with a retry path; a toast should confirm or guide,
not be the only error surface.

## Capability-denied pages

A capability-denied page is `<AccessDenied ask={t("…")} />` and nothing else —
one heading for every page, one per-page ask naming the access to request. It
renders; it does not gate. The page keeps its own capability check.

## Loading placeholders

Loading placeholders are the `Skeleton*` primitives in `components/common/skeletons.tsx`
(`docs/design-web.md` § Page layout): wrap them in one `SkeletonRegion`, take geometry from the real
component's exported constants, and never put a bare `Spinner` where a page, tab or list
will appear. `check:patterns` rejects raw `<Skeleton className="h-<n>">` elsewhere; the
design-system Skeleton page renders every primitive.
