# Web lessons

Read before changing `apps/web`. IDs are unique across `lessons*.md`. Format and promotion: `README.md` in this directory.

## [R003] Verify URL synchronization under rerenders

Status: active
Scope: module:web
Source: user-correction
Date: 2026-09-09

### Trigger
When a client component synchronizes tabs, filters, dialogs, or other local
state with the browser URL.

### Mistake
A URL setter changed identity across renders and wrote the already-canonical
value repeatedly from an effect, eventually exceeding the browser's
`history.replaceState` rate limit. Static checks did not expose the loop, and
runtime verification happened only after committing.

### Lesson
URL synchronization must be idempotent and stable under unrelated rerenders.
Never call `pushState`, `replaceState`, `router.push`, or `router.replace` when
the canonical target already matches the current URL.

### Action
Keep URL mutation callbacks referentially stable, read changing navigation
inputs through a current ref when needed, and guard same-value writes before
calling the router. Perform runtime interaction verification before committing
URL-synchronized UI changes.

### Validation
Add tests proving that the setter remains stable across rerenders and that
selecting the current canonical value performs no history mutation. Exercise
the affected interaction in a running browser and confirm no repeated requests,
navigation, or runtime security error occurs.

### Exceptions
An intentionally repeated navigation is allowed only when the product behavior
explicitly requires a refresh and uses a dedicated refresh action rather than
implicit state synchronization.

## [R007] Review feedback copy at its call sites

Status: active
Scope: module:web
Source: user-correction
Date: 2026-10-01

### Trigger
When changing shared feedback to separate a compact heading from expanded detail.

### Mistake
The shared toast handled overflow, but its generic headings did not identify
the action that produced the message.

### Lesson
A layout fix does not complete a semantic copy change. Each caller must name
its own action or event, with room for all supported translations.

### Action
Inventory callers, reuse concise localized action labels, and retain the full
explanation in the body. Check dynamic messages and helpers with several actions.

### Validation
Audit caller coverage and render representative feedback at narrow widths in
every supported language, confirming that headings fit and reasons remain visible.

### Exceptions
A generic fallback may protect unknown callers, but does not replace reviewing
the callers within the requested scope.

## [R014] Keep nested menus flowing in one direction

Status: active
Scope: module:web
Source: user-correction
Date: 2026-10-04

### Trigger
Building multi-level dropdowns or filter menus with nested detail panels.

### Mistake
A child menu opened back toward its parent despite enough room in the
direction used by the parent submenu, making the menu flow alternate sides.

### Lesson
Nested menu levels should keep the same opening direction while space allows.
Let collision handling reverse a submenu only when the preferred side does not
fit in the viewport.

### Action
Set direction at the menu root so nested submenus inherit it, and keep text
direction separate where needed. Check the default side at a wide viewport and
the collision fallback near the viewport edge. Match directional indicators to
the preferred opening direction.

### Validation
Open every level in a real browser with ample space and confirm that each uses
the same side. Repeat near the viewport edge and confirm only the submenu that
cannot fit flips, without creating a navigation loop or trapping focus.

### Exceptions
Menus that intentionally represent independent navigation layers may use
different directions when their hierarchy and visual design make that choice
clear.

## [R017] Choose page width by content and review it with representative data

Status: active
Scope: module:web
Source: user-correction
Date: 2026-12-20

### Trigger
Building or applying a shared page or surface pattern across web routes.

### Lesson
Choose width by the content shown, not by whether the route is called a detail
page. Shared patterns need representative content and rendered review.

### Action
Use the audited Users and application Responses layouts as the dense-list
references. Keep mixed record pages wide enough for their table tabs, constrain
only text and form groups, and preview meaningful groups instead of filler
fields. Panel widths follow content needs; multi-domain records stay full pages.

### Validation
Compare desktop and narrow screenshots with those references. Populate tables
with long metadata and unbroken identifiers and check the last column stays
inside the viewport at intermediate widths. Recheck each route after a shared
pattern changes.

### Exceptions
Fixed operational workspaces and intentionally compact forms keep their geometry.

## [R022] Let a section's layout explain its primary path and alternatives

Status: active
Scope: module:web
Source: user-correction
Date: 2026-10-15

### Trigger
Designing a card that offers a main workflow plus an optional alternative
(for example submitting a form now versus deferring or opting out).

### Mistake
A secondary-styled alternative sat in the card header, away from the main path,
so the relationship between the two was not visible and prose had to cover it.

### Lesson
Order and grouping should show which path is primary and which is the optional
side route. Explain consequences only where they apply, with no restating text.

### Action
When choices are submission outcomes for a form, show the form immediately and
place those choices in its footer. Do not insert a preliminary chooser that
makes the primary action open the form instead of submitting it. Keep deferral
and opt-out available alongside the actual editor.

Lead with the primary path's content, then a quiet "or" divider, then the
alternative's action beside its consequence. Keep the header for post-state
actions (such as Request edits). After any reorder, update specs that index
sections by position.

### Validation
Check desktop and mobile screenshots of every state (draft, linked, submitted)
and confirm a reader can tell the primary path without reading helper copy.

### Exceptions
Two equal-weight choices may share a chooser instead.

## [R036] Verify back navigation through cross-linked records

Status: active
Scope: module:web
Source: user-correction
Date: 2026-11-15

### Trigger
Changing a record's return navigation when records link to other record types.

### Mistake
Fixed company → profile while profile → company still returned to a fixed catalog.

### Lesson
A single entry-point fix does not establish correct navigation through a stack of cross-linked records.

### Action
Use the shared back-navigation contract and trace both directions, including repeated record visits. Keep the visible return label aligned with the actual destination.

### Validation
Exercise list → profile → company → profile, then unwind each step. Check filters, scroll, modified clicks and the canonical fallback for direct visits.

### Exceptions
An explicit parent-navigation action can deliberately leave the history stack.

## [R039] Check static image imports without generated Next declarations

Status: active
Scope: module:web
Source: user-correction
Date: 2026-11-19

### Trigger
Adding static image imports to the web client.

### Mistake
Local typechecking passed because next dev had created the ignored next-env.d.ts;
CI ran tsc before Next and could not resolve the PNG modules.

### Lesson
A local development server can supply untracked declarations that a clean CI
checkout does not have.

### Action
Keep the official Next static-image type reference in tracked source. Validate
source typechecking without next-env.d.ts or generated .next types.

### Validation
Run the source typecheck without generated declarations, then the normal CI
workspace typecheck; confirm the remote check passes on the pushed commit.

### Exceptions
None.

## [R059] Adopting a shared pattern means auditing what is on the page

Status: active
Scope: module:web
Source: user-correction
Date: 2026-12-20

### Trigger
Moving a route or section onto the shared design system, or reusing public
content inside the app.

### Lesson
Applying PageLayout and the app shell alone does not complete the migration.

### Action
Check every clickable item against the shared Button/IconButton contract. Use
Phosphor icons only where they identify an action, state or content distinction.
Check section-action and empty-state contracts before adding control rows. Reuse
the real ListToolbar, FilterMenu and DataTable compositions. Omit sections owned
by sibling routes and notices the app shell already shows, keeping submission
guards and removing orphaned copy. Put save state at the leading edge, secondary
actions then Save at the trailing edge, with one pending spinner per save owner.
Keep an existing viewer and its empty state.

### Validation
Exercise reused links signed in and signed out, and compare action order and
pending feedback in screenshots.

## [R060] Drag, drop and docking previews show the real result

Status: active
Scope: module:web
Source: user-correction
Date: 2026-12-20

### Trigger
Building drag-and-drop, docking or builder interactions.

### Action
Previews keep the source dimensions and adjacent panes show the space they will
take before the drop commits. Docking shows one placeholder at the active
destination; hit areas stay invisible. Builders show section ownership, question
boundaries and an explicit drop destination.

### Validation
Inspect intermediate pointer positions, not only the final drop state.

## [R061] Keep narrow header and dialog actions on their row

Status: active
Scope: module:web
Source: user-correction
Date: 2026-12-20

### Trigger
Header action rows or compact review dialogs on narrow viewports.

### Action
Keep every command that fits visible; an overflow menu holds only those that do
not. Reduce labelled edit actions to accessible icons before wrapping. In
dialogs, separate identity from the navigation row and truncate with one-line
ellipsis while keeping the full accessible name; keep normal line metrics so
descenders are not clipped. Review metadata uses the parent surface, never a
contrasting sticky strip over the content.

### Validation
Test the largest permitted action set at the smallest supported viewport with
long names, then smaller permission sets and resizing. Export stays reachable.

## [R063] One view row per screen, and lists use the whole width

Status: promoted
Date: 2026-12-21
Promoted-To: `docs/design/ui-standard.md` §1 and §3

## [R065] The design system is the documentation

Status: promoted
Date: 2026-12-23
Promoted-To: `CLAUDE.md` convention 13

## [R066] A screen is judged composed, and a rule without a check is not kept

Status: promoted
Date: 2026-12-29
Promoted-To: `CLAUDE.md` convention 14, `docs/design/ui-standard.md` § Coherence
