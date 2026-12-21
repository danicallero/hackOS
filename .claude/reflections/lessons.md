# Lessons

Active reflections for hackOS. See `README.md` in this directory for the
format, classification flow, and promotion path.

Promoted entries are one-line stubs: the rule lives only in the file named by
`Promoted-To`.

## [R001] Validate tests before committing

Status: promoted
Date: 2026-09-08
Promoted-To: `AGENTS.md` § Before you finish

## [R002] Carry implementation requests through to a draft PR

Status: promoted
Date: 2026-11-02
Promoted-To: `CLAUDE.md` § Pull requests and merges

## [R003] Verify URL synchronization under rerenders

Status: active
Scope: repository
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

## [R004] Preserve context across disclosure layout changes

Status: active
Scope: repository
Source: user-correction
Date: 2026-09-10

### Trigger
When expanding or collapsing a card, accordion, inspector, or other sizeable
progressive-disclosure region in a scrollable page.

### Mistake
The disclosure changed document height without preserving a visible anchor, so
collapsing a long card left the viewport showing unrelated items farther down.

### Lesson
Disclosure must preserve spatial context. After a large region changes size,
the control or card the user acted on should remain visible at the same useful
viewport position whenever possible.

### Action
Use an explicit disclosure control, capture its viewport position before the
state update, and restore the resulting card to that anchor after the update.
For long expanded regions, keep the collapse control reachable without relying
on click-outside behavior.

### Validation
Open and close short and long items near the top, middle, and bottom of a real
scrolling viewport. Confirm the acted-on item remains visible, then repeat with
keyboard activation and at a narrow width.

### Exceptions
Navigation to a deliberately focused destination or a user-requested “jump to”
action may intentionally change scroll position.

## [R005] Use the requested Codex model for delegated work

Status: active
Scope: repository
Source: user-correction
Date: 2026-10-09

### Trigger
When the user asks for delegated subagents with a named Codex model.

### Mistake
The task was delegated through the generic orchestration wrapper, which used
the default model instead of the requested Luna CLI invocation.

### Lesson
Delegation is part of the requested workflow: use the named model and launch
mode exactly, while keeping each delegated task narrowly scoped.

### Action
Match the user’s requested model and effort and verify the effective launch
receipt before relying on the worker. Sol workers must use `low` effort: higher
effort exhausts the shared token budget. Choose a current lightweight model for
reading and inventory tasks. Do not carry an old model generation forward
when the user asks for the latest available generation. For an already running
Codex worker, interrupt and use `/model` to change model or effort in place;
do not kill and relaunch the session just to change these settings.

### Validation
Inspect the spawned session header or command output for the requested model,
and ensure the agent has a disjoint task and does not overwrite unrelated work.

### Exceptions
If the requested model is unavailable, report that blocker rather than
silently substituting the default model.

## [R006] Let layout carry hierarchy before adding containers

Status: active
Scope: repository
Source: user-correction
Date: 2026-12-05

### Trigger
Composing detail pages, lists, or participant workflows.

### Mistake
Nested cards surrounded every member and challenge, while badges decorated
static metadata. The single-project participant had to navigate a catalog.

### Lesson
Apply `docs/DESIGN.md` §3 deliberately: start with spacing, aligned headings
and columns. Containers need a bounded purpose; badges need actual state.
Optimize the primary layout for the common case without removing exceptions.

### Action
Use open sections for related page content, with quiet hairlines where spacing
alone leaves row ownership ambiguous. Removing cards does not mean removing
all boundaries. Repeated inbox/list rows still need clear ownership: use quiet
hairlines, restrained neutral washes and distinct subject/meta/body hierarchy.
When removing status capsules, preserve separation and legibility: adjacent
states need individual markers and spacing, and operational labels need normal
foreground contrast. Do not turn a row of distinct states into muted running text.
For operational screens, distinguish the main count from supporting metrics instead
of giving every number an identical card. Group scanner actions into visible,
bounded controls; replacing a camera must also reconsider how the freed space
serves the operator. Validate with several adjacent records, not just one isolated item. Keep static metadata as text and secondary multi-record
navigation available without making it the default.

### Validation
Inspect real desktop and narrow screenshots, including a single record,
multiple records, and independent simultaneous states. On narrow web lists,
use representative long record names and secondary values. Short fixture
labels can conceal clipped cells and action groups that crowd out the content.
For adjacent statuses, include positive, warning and unavailable states and
verify that each label remains distinguishable after removing its capsule.

### Exceptions
Distinct participant contexts (project details, team, judging and delivery)
justify section surfaces when open sections fail to communicate ownership.
Keep their contents as rows rather than nested cards. Dense operational tables,
overlays and truly selectable/bounded objects still justify surfaces; meaningful changing states still justify status badges.

### Native mobile addendum (2026-10-14, My Projects redesign)
On iOS, "native" means the system's own chrome, not a lookalike. Page titles
are the native header (large title, scroll edge blur) and the ScrollView stays
the screen's direct child (wrap siblings in a fragment, never a View) so the
header collapses and blurs. Forms are inset-grouped rows with a caption above a
borderless input, never boxes inside a card. Header actions are native toolbar
buttons (perfect circles) or liquid-glass buttons; an icon-only button is only
acceptable for a universal glyph (plus, filter), never for a destination such
as a gallery or inbox; those get a labeled row or glass button. No badge on
an icon that already carries a count. Pick one corner radius per role
(containers 14, buttons capsule) instead of mixing. A filter that grows with
data (challenges, projects) is a menu, not a sliding segmented control; test
with 12+ items. Do not duplicate a setting that lives in the profile (photo
visibility). Do not show a destination the screen's own rows already cover.
Validation: screenshot light and dark, a single, an empty and a 12+ item
state, and scroll the list to check the header collapse.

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

## [R008] Keep the primary operational action direct

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-10-02

### Trigger
Adding alternative input methods to a frequent operational action.

### Mistake
A method chooser made the normal action require another interaction and gave
fallback methods too much prominence.

### Lesson
Keep the preferred method directly available. Secondary methods belong in a
compact native menu; an explicit method chooser suits actions where the user
needs to decide how to proceed.

### Action
Count taps along the common path before and after adding alternatives. Preserve
required domain decisions, but avoid adding a method choice before the default.

### Validation
Verify that the primary action starts its input immediately and that alternatives
remain reachable through an accessible secondary control.

### Exceptions
Destructive actions, mandatory domain choices and explicit replacement workflows
may need a confirmation or method dialog.

## [R009] Preserve intentional product voice during copy audits

Status: promoted
Date: 2026-10-03
Promoted-To: `docs/DESIGN.md` §10 Copy and localization (rule 7)

## [R010] Align multi-column fields independently of helper text

Status: promoted
Date: 2026-10-03
Promoted-To: `docs/DESIGN.md` §4b (label/control track alignment)

## [R011] Keep event settings within their save scope

Status: active
Scope: module:event
Source: user-correction
Date: 2026-10-03

### Trigger
Adding controls to an existing event-settings category.

### Mistake
A reminder section sat outside the category form and introduced independent
scheduling buttons, then repeated the selected date in a separate status line.

### Lesson
A category's sections share its form, save footer and unsaved-change guard.
Show optional scheduling controls only when enabled; do not repeat field values
in status copy.

### Action
Use the existing category form and save transaction. Match adjacent sections'
heading hierarchy and control spacing. Keep audience copy brief. Auditing ordinary
configuration must not create a mandatory justification field: record actor,
time and changed values automatically. Reserve requested reasons for actual
exceptions or decisions whose policy requires them.

### Validation
Capture the section with the common Save changes footer and test that an
invalid schedule rolls back the accompanying event-settings changes.

### Exceptions
A separate action with a genuinely distinct lifecycle, such as destructive
maintenance, may keep its own explicit action.

## [R012] Preserve official Wallet badge artwork

Status: active
Scope: module:logistics
Source: user-correction
Date: 2026-10-03

### Trigger
Displaying Add to Apple Wallet or Add to Google Wallet actions on any surface.

### Mistake
Email rendered Wallet links as generic branded text buttons.

### Lesson
Reuse the official artwork already shipped in `apps/web/public/wallet-badges`.
Keep its aspect ratio and localized variant; email may use PNG exports of the
same SVGs for client compatibility.

### Action
Use image links with meaningful alternative text. Galician follows the existing
Spanish artwork fallback.

### Validation
Inspect the rendered surface and verify links contain the official badge images.

### Exceptions
The plain-text MIME part retains readable labeled links.

## [R013] Check reflections throughout each task

Status: promoted
Date: 2026-10-04
Promoted-To: `CLAUDE.md` § Reflections are a required check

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

## [R015] Reproduce interaction failures before changing rendering layers

Status: active
Scope: repository
Source: user-correction
Date: 2026-11-23

### Trigger
A visual element disappears, flickers or stalls during interaction, especially
after a prior attempt to fix the same interaction failed.

### Mistake
Repeatedly adjusting overlay ordering without inspecting the actual rendered
state attributed missing chart paint to the wrong cause.

### Lesson
Reproduce the interaction and inspect the element's paint, geometry, and state
before choosing a fix. Consult the library's documentation and implementation
when its automatic interaction behavior is involved.

### Action
Capture the failing state, identify which property changes, and verify the
proposed cause against runtime evidence before changing code.
Distinguish geometric clipping from a transition freezing halfway. Correlate
late feedback (such as a haptic) with its actual callback before attributing
recovery to that feedback. A reference library's different rendering hierarchy
is not evidence that hierarchy caused the reported timing failure. When the
whole window stops accepting clicks, check a persistent shell control and
inspect the hit target separately from any pending panel request.

### Validation
Repeat the same pointer interaction after the change, including related entry
points such as legend hover, and confirm the element retains valid paint and
geometry. State which browser was checked.

### Exceptions
A directly observable code error can be fixed first, but its affected
interaction still needs runtime verification.

## [R016] Verify that interaction feedback is perceptible

Status: active
Scope: repository
Source: user-correction
Date: 2026-11-19

### Trigger
Designing or changing visual intensity, including image backgrounds and action states.

### Mistake
The primary button changed color on hover and passed text-contrast checks, but
its small color difference was too subtle for the user to notice.

### Lesson
Legible labels and different CSS values do not establish a perceptible state
change. Interaction feedback must remain visible in the actual interface.

### Action
Compare the final composited result against the reference in both themes; native materials and extra veils can compound until an image becomes imperceptible. Compare default, hover and pressed states in a running browser when applicable.
Inspect computed paint values and side-by-side captures; strengthen feedback
when the difference is barely visible while preserving text contrast.

### Validation
Exercise pointer entry and press, inspect the rendered state change, and verify
that disabled and touch-only controls do not acquire hover feedback. Keep a
regression check for the corrected state distinction when appropriate.

### Exceptions
Controls deliberately lacking hover behavior, including touch-only surfaces.

## [R017] Validate page patterns with representative compositions

Status: active
Scope: module:web
Source: user-correction
Date: 2026-12-20

### Trigger
Building or applying a shared page/surface pattern across web routes.

### Mistake
A generic reading-width wrapper constrained table tabs; repeated fake fields
hid missing hierarchy in the playground. Save status was placed after Save
and duplicated its loading spinner.

### Lesson
Choose width by the content being shown, not by whether the route is called a
detail page. Shared patterns need representative content and rendered review.

### Action
Use the audited Users and application Responses layouts as the dense-list references.
Applying PageLayout and the app shell alone does not complete a design-system
migration: audit every clickable item against the shared Button/IconButton
contract, and use established Phosphor icons only where they identify a useful action,
state or content distinction. Do not decorate a form with an isolated symbol
or repeat an obvious heading with an icon; accessible hiding does not make
a visually redundant icon useful.
When revising an existing section, check the section action and empty-state
contracts before adding control rows or replacing a shared state component.
When reusing public landing content inside the app, omit sections already owned
by sibling routes and exercise their links in both session states; shared data
does not justify duplicate destinations or sending signed-in users out of the shell.
Likewise, a page must not repeat an account-level verification notice already
shown by the app shell; keep its submission guard and remove orphaned notice
copy, imports and accessibility references.
Reuse their actual ListToolbar, FilterMenu and DataTable compositions rather
than reproducing them with loosely aligned buttons and repeated detail blocks. Keep mixed record
pages wide enough for their table tabs, constrain only text/form groups, and
verify the last column. Preview meaningful groups instead of filler fields.
Put save state at the leading edge, secondary actions then Save at the trailing
edge, and show only one pending spinner per save owner. Panel widths follow
content needs; multi-domain records remain full pages. Adapt mobile records
to readable rows and group related actions rather than replacing several
different actions with indistinguishable icons. Preserve an established viewer
and its empty state when improving layout; do not remove it because its data
is empty. Drag previews retain source dimensions and adjacent panes show the
space they will occupy before the drop is committed. Docking shows a single
placeholder at the actual active destination; hit-test areas stay invisible.
Inspect intermediate pointer positions, not only the final edge/drop state. Builders must show section
ownership, question boundaries and an explicit drop destination.

### Validation
Inspect actual desktop/narrow screenshots before claiming visual quality.
Compare new screens directly with those maintained references; passing flows
and having screenshots are not evidence that hierarchy or alignment is good.
Also compare the narrow header action row with Users; preserve its inline
layout, reducing labeled edit actions to accessible icons when necessary.
For compact review dialogs, test the maximum permitted action set at the
smallest supported viewport, including long names. At narrow widths, separate
identity from the navigation/close row and use single-line ellipsis while
preserving the full accessible name. Do not combine baseline text-box trimming
with overflow-clipped labels: retain normal line metrics and inspect descenders
such as y, p and g. Moving controls into header flow is insufficient
if a secondary action wraps alone and consumes another row. Measure the
space occupied by authorized actions and keep every command that fits directly
visible; an accessible overflow menu contains only those that cannot fit. Test
smaller permission sets and resizing, and check that export remains reachable. Review metadata must use the parent surface; do not add a
contrasting sticky strip that covers the content being read.
Check table geometry, useful field hierarchy, action order, pending feedback
and panel widths. Populate table screenshots with long metadata and unbroken identifiers, then verify the final column remains inside the viewport at intermediate desktop widths; short fixtures can hide intrinsic-width overflow. Recheck each route after a shared pattern changes.

### Exceptions
Fixed operational workspaces and intentionally compact forms keep their
established geometry when it still supports their content and interaction.

## [R018] Preserve deployment fallbacks behind runtime editors

Status: active
Scope: module:wallet
Source: user-correction
Date: 2026-10-07

### Trigger
Adding database-backed runtime settings for a feature previously configured by
deployment environment.

### Mistake
Materializing default values in the settings row made deployment values stop
flowing through after the row was created.

### Lesson
Store only intentional overrides. An absent override must resolve to that
deployment's environment value, including after a manager resets it.

### Action
Keep override columns nullable, resolve defaults in the read path, and leave
fields equal to environment values unset on save. Expose a reset action.

### Validation
Save one field, confirm untouched columns remain null, reset, and confirm the
resolved values again match the deployment environment.

### Exceptions
Credentials and provider accounts remain deployment-only configuration.

## [R019] Preserve a matching session during token actions

Status: promoted
Date: 2026-10-07
Promoted-To: `docs/event-config-wallet.md` (scoped-token page and existing sessions)

## [R020] Cover fresh installs when diagnosing native storage failures

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-10-08

### Trigger
Diagnosing a mobile failure attributed to cached data, migration, or cleanup.

### Mistake
Attributed an Android environment-switch failure only to an older roster,
although it also occurred before the first sign-in. The test double treated a
native directory URI getter as an inert string, hiding its path validation.

### Lesson
Storage initialization and native property getters can fail before any stored
data exists. A migration-shaped call path does not prove a migration-only bug.

### Action
Inspect the native adapter behind the failing operation and model the relevant
getter behavior in regression tests. Cover both a fresh install without prior
sign-in and an upgrade with existing data before narrowing the diagnosis.

### Validation
Verify that both cases fail against the previous implementation and pass with
the correction. Keep physical-device confirmation separate from mocked tests.

### Exceptions
A failure explicitly requiring an existing record may use that prerequisite,
provided the fresh-install path has been checked and does not access it.

## [R021] Attach PR screenshots with the GitHub CLI

Status: promoted
Date: 2026-10-08
Promoted-To: `docs/ui-testing.md` § Screenshots on UI PRs → Posting them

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

## [R023] Act on a reported defect instead of confirming it

Status: promoted
Date: 2026-10-11
Promoted-To: `AGENTS.md` § Engineering discipline

## [R024] Keep minimal Live Activities readable at their actual size

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-10-12

### Trigger
Choosing content for the minimal Dynamic Island presentation.

### Mistake
Fit an hours-and-minutes countdown into the minimal slot by reducing it to
10 pt and allowing further scaling. It technically fit but was unreadable.

### Lesson
Fitting inside a width cap does not establish legibility. Minimal presentation
should identify the activity or phase with a recognizable symbol; detailed
timers belong on surfaces with room to read them.

### Action
Use category or phase symbols for minimal countdown activities. Preserve
meaningful operational rings and short counts. Review alongside another Live
Activity, where iOS switches to the minimal presentation.

### Validation
Inspect a native screenshot at actual device size with two activities active;
check long countdowns and urgent/completed phases. Unit tests alone cannot
establish visual readability.

### Exceptions
A short operational count can remain when readable at the actual slot size.

## [R025] Reuse a working native interaction before changing its lifecycle

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-10-13

### Trigger
Fixing native navigation controls when another screen already provides the requested interaction.

### Mistake
Combined a manual search button with native integrated search, then changed placement and mounting instead of copying the working Schedule configuration. This duplicated the button and later left a permanent field.

### Lesson
Native controls own their expansion, focus and restoration lifecycle. Match an existing working screen before introducing manual buttons or mounting state.

### Action
Read the working screen's options and toolbar together. Reuse its native configuration, remove redundant triggers and focus loops, and leave expansion and restoration to the native control.

### Validation
On a device, open and cancel search repeatedly, including edge taps. Confirm one collapsed trigger, the expected replacement of neighboring actions, keyboard focus and restoration on cancel. Component tests alone do not prove native toolbar behavior.

### Exceptions
Use a custom lifecycle only when the product requires behavior the native control cannot provide.

## [R026] Do not drive the user's simulator while they are looking at it

Status: promoted
Date: 2026-10-14
Promoted-To: `docs/ui-testing.md` § Native: build, drive, capture (gotchas)

## [R027] Keep form requirements in the dynamic form definition

Status: promoted
Date: 2026-10-17
Promoted-To: `docs/projects.md` (form definition owns questions and exports)

## [R028] Separate navigator width from reading width on tablets

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-06

### Trigger
Adapting a phone or foldable layout to a large tablet window.

### Mistake
Moved the tab bar to a rail but left the whole navigator capped inside a centered column. Large empty margins remained, while the list and detail competed for the restricted width.

### Lesson
A navigation rail alone does not establish a tablet layout. The navigator must use the available window; reading limits belong to the content panes. A full-bleed hero follows the viewport edges, including
under transparent chrome, while its readable content follows the pane cap.

### Action
Review the outer frame, navigation anchoring, pane widths and header alignment together. Match the navigation canvas to screen backgrounds, including native reserved side columns. Preserve existing smaller foldable geometry when changing the tablet policy.

### Validation
Inspect native tablet screenshots at full size and compare foldable portrait/landscape captures. Confirm selection and drafts survive rotation, not just that controls remain on screen. Check the edges of the hero at rest
and while scrolling.

### Exceptions
Sheets and focused single-column editors retain their own readable content bounds.

## [R029] Let state-specific actions replace redundant status badges

Status: promoted
Date: 2026-11-02
Promoted-To: `docs/DESIGN.md` (status badges vs state-specific actions)

## [R030] Test a tab's destination after visiting its settings

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-11-06

### Trigger
A tab owns a stack containing profile, settings or other secondary pages.

### Mistake
Checked that Account was highlighted and that the profile route worked, but
selecting the tab restored the last Live Activities settings page instead.

### Lesson
A tab's active state and its return destination are separate behavior. A direct
route check does not establish what happens when the tab is pressed again.

### Action
Exercise the complete path: open a child, leave its tab, return, then reselect
while the child is visible. Apply the intended return rule to direct taps,
vertical rails, scrubbing, shortcuts and overflow selections.

### Validation
Verify the resulting route and rendered page after the tab action, including
a previously opened notification setting. Cover grouped and ungrouped paths.
For native secondary screens, also inspect the back item in the foldable
vertical bar and execute its action. Parent-tab history does not establish
that the current stack has a screen below or that Back reaches its owner.

### Exceptions
Tabs explicitly designed to preserve their last child retain that behavior.

## [R031] Verify modal chrome against the actual safe area and system bar

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-11-06

### Trigger
A modal or secondary screen supplies its own title and floating actions.

### Mistake
Assumed an iOS sheet had no top inset, allowing a title and actions under the
status bar. Floating controls also stayed horizontal in a foldable side-bar layout.

### Lesson
A screenshot is not valid until system indicators and app controls have been
inspected at full size. A native toolbar can join the foldable system column
only when its presentation spans that window.

### Action
Prefer the established native header and symbol toolbars. Measure the modal's
own safe area for fallback controls. Choose the presentation deliberately when
its controls must share the system side column.

### Validation
Inspect iPhone, iPad and both foldable orientations, including the actual status
bar, home indicator and action positions. Verify the resulting presentation,
not just the presence of buttons in a component test. Compare the title size,
header background and scroll-edge transition with the existing native screens;
correct button placement alone does not establish a finished header. Check
content alignment and width against the modal bounds as well: a window-sized
form cap can leave the profile narrow and pinned to one side.

### Exceptions
An intentionally independent sheet retains its own horizontal toolbar.

## [R032] Give every new native screen the app's working header, then check it scrolled

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-11-08

### Trigger
Adding a new family of native pages or sheets with a shared page wrapper.

### Mistake
The help desk wrapper set `headerTransparent: false` with an opaque
`headerStyle` color (and sheets `headerBlurEffect: "none"`), so every new page
and modal painted a gray band and clipped content instead of scrolling under
the native scroll-edge blur. The first fix made sheets transparent but left
their first field under the bar, because UIKit does not inset content under a
transparent sheet header.

### Lesson
One shared wrapper multiplies a header mistake across every screen. Copy the
header options of a screen already accepted as native (People, Account) instead
of inventing them, and treat "at rest" and "scrolled" as separate checks.

### Action
Reuse `fixedScrollHeaderOptions` in `lib/screen-header-options.ts` for a fixed
section title. The accepted composition is a transparent native stack header,
`headerLargeTitle: false`, `headerBlurEffect: "none"` and
`scrollEdgeEffects: { top: "soft" }`, with no opaque `headerStyle`. Put the
visible `screenTitleElement` in a leading `Stack.Toolbar.View` with
`hidesSharedBackground`; keep the native navigation title populated but
transparent. The shared helper sizes its hidden native title to 1 pt,
so it does not compete with the visible title and the controls. Keep
that detail when reproducing this exact header; do not change the visible
`SCREEN_TITLE` typography.

Use the same options in the route layout and screen; a static opaque layout
can contradict the screen. Apply the root options via `navigation.setOptions`
in `useLayoutEffect`, as Activities does. Keep the scrolling content first in
a full-height page container, use automatic content inset adjustment for lists,
and allow the content to pass underneath the native bar. Transparent sheets
need the measured header height added to content padding explicitly.

For multiselect filters use Schedule's actual `FilterMenu` (persistent SwiftUI
toggles), including a Clear filters item when active. Keep it in its own native
toolbar view with the shared background hidden and a fixed spacer before the
other actions. Do not squeeze it beside a segmented control or replace it
with a menu that closes or resets focus after each selection.

Do not substitute a permanent or scroll-toggled system material for the soft
edge effect: it gives a frosted rectangle and changes the appearance at rest.
Do not keep guessing at shared options while the user reports regressions;
compare against the accepted screen and capture the actual result.

For a pinned supplementary date row, use UIKit's
`UIScrollEdgeElementContainerInteraction` rather than a separate frosted blur
rectangle. Keep ordinary date labels in the list without an interaction. Only
the header at its pinned boundary may extend the edge effect; registering
future section headers blurs the whole area above them. Move the pinned native
`UILabel` outside the source `UIScrollView` into a sibling overlay, otherwise
the date itself is blurred. Restore it inline when the next section pushes it
out. `modules/scroll-edge-container` implements this lifecycle, and needs a
native rebuild, not just Metro refresh. Keep event-time formatting, secondary
label color, semibold weight and the user's chosen size. The jump-to-now
position must account for the native header and the sticky date, not a fixed
old 80 pt offset. Apple's reference is
[custom edge containers](https://developer.apple.com/videos/play/wwdc2025/284/).

### Validation
On the Liquid Glass simulator, capture each new page and sheet at rest (first
row fully below the bar) and scrolled (content visibly under the blur), with no
LogBox errors on screen. Include all toolbar actions (especially the filter),
change tabs and return, open/close a sheet, and test several scroll positions;
a single successful capture does not establish that the effect is stable.

### Exceptions
A screen that intentionally has no header (full-bleed camera, Account root)
follows its own established configuration.

## [R033] Keep private content out of change logs

Status: promoted
Date: 2026-11-09
Promoted-To: `docs/audit-trail.md`

## [R034] A person shown in a new feature uses the existing profile surface

Status: active
Scope: repository
Source: user-correction
Date: 2026-11-08

### Trigger
A feature shows or edits a person (helper, mentor, sponsor, staff) who already
has a public profile elsewhere in the product.

### Mistake
The help desk built its own helper card and a separate helper editor, with a
double title, pills and chips, so the same person looked and was edited
differently depending on where they were opened.

### Lesson
Users expect one profile per person. "Similar" is not enough: the feature must
render the same profile component with the same fields, and edit it in the same
editor, adding only the feature's own sections.

### Action
Feed the existing profile screen/editor from the feature's API (same entry
shape) and append feature-specific sections below it. Keep the feature's
consent (e.g. publication) as its own explicit control in that editor. Delete
the parallel card/editor in the same change.

### Validation
Open the person from the feature and from the original entry point and compare
screenshots: same layout, fields and header behavior; editing from either
place changes both.

### Exceptions
A deliberately reduced view required by privacy (fields the viewer may not
see) hides those fields, but keeps the same component and layout.

## [R035] Derive a new branded surface from the product's own artifacts first

Status: active
Scope: repository
Source: user-correction
Date: 2026-11-19

### Trigger
Designing a new branded output (share card, poster, certificate, email block)
for which the product already ships a comparable artifact.

### Mistake
The share image was composed from designer references in a Downloads/Desktop
folder (a bold serif headline, gradient sky, decorative building art) and the
sharing step wrapped it in a form-heavy panel. The user rejected both: the
product already has a Wallet pass, its fonts, strip, organizer logo and the
Wallet/QR/Share component conventions, and they expected those to be reused.

### Lesson
Inventory what the repo already ships (`apps/web/public`, `apps/api/assets`,
`apps/mobile/assets`, existing pass/badge/email/certificate renderers and their
UI components) and render it before consulting outside references. New
surfaces take their proportions, fields, labels, palette and typefaces from the
closest existing artifact; outside art is an accent, not the base. Titles use
the edition's regular display face, values use Inter; flat
color, no decorative gradients.

### Action
Look at the real rendered artifact (e.g. screenshot of the Wallet pass), copy
its structure and proportions, and reuse the shared primitives (Button,
DropdownMenu, toast, Skeleton) instead of custom panels. Keep one preview, one
primary action and move secondary actions into a menu. Ship only assets taken
from the repo or explicitly supplied by the user and say which. For variants
of existing mascots, first compose their original pixels with crop, scale,
rotation and background; do not interpret “generate variants” as permission to
redraw established characters with image generation.

### Validation
Show before/after screenshots of the real component and an exported image
beside the existing artifact; confirm every asset has a repo path and no
outside reference art is bundled.

### Exceptions
Brand art from outside the repo is fine when the user names it for this surface.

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

## [R037] Never hold a navigation back behind its animation

Status: active
Scope: repository
Source: user-correction
Date: 2026-12-05

### Trigger
Animating a control that navigates or commits a selection (tab bars, segmented controls, menus).

### Mistake
Deferred the tab switch until the tab-bar lens had traveled and settled, to avoid a hitch while the next screen mounted. In a release build the bar visibly paused for about a second before every tab change. A later
profile-opening fix drove the row highlight from its navigation guard. The
previous screen was still highlighted during the native Back transition.

### Lesson
The action a person asked for commits immediately; the animation runs alongside and may be interrupted. A hitch is fixed at its source, never by delaying the outcome. Keep repeated activations out with a
synchronous guard and keep row highlight tied to the native touch state.

### Action
Commit navigation or selection on the input event (release, tap). Keep animations on the UI thread and let them settle after the content has changed.

### Validation
Record the interaction in a release build and confirm that the destination appears on the frame after release, with no pause while the animation settles. Tap a row repeatedly, go back
and confirm it opened once, with no row highlight on the returning screen.

### Exceptions
A deliberate confirmation step (an undo window, a destructive confirmation) the product asks for.

## [R038] Show why a request failed; offer Retry only when retrying can help

Status: active
Scope: repository
Source: user-correction
Date: 2026-11-18

### Trigger
Rendering a load or action failure (`ContextualError`, toasts, inline errors) on any surface.

### Mistake
Active devices showed a generic "Could not load your devices." with Retry for a 403 `SESSION_NOT_FRESH`, which retrying could never fix.

### Lesson
A failure states its reason. A deterministic error (4xx business, permission, validation) never offers Retry; only transient ones (network, 429, 5xx) do.

### Action
Use `apiErrorText` for the message and pass `onRetry` only when the error is transient. Call API endpoints through `api` (not ad hoc clients that drop the reason) so `ApiError` carries status and `details.code`.

### Validation
A component test renders a 4xx failure and asserts the reason is visible with no Retry, and a 5xx failure that does offer Retry.

### Exceptions
None.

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

## [R040] Preserve Liquid Glass during ancestor transitions

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-11-25

### Trigger
Animating a native surface that contains Liquid Glass controls.

### Lesson
UIKit's visual effect views rely on full ancestor opacity and an unmasked
ancestor hierarchy. A transition can remove the visible material even when
the controls still use the shared GlassView component.

### Action
Animate geometry with full ancestor opacity. Apply any fades to independent
layers outside the visual effect view's ancestry.

### Validation
Record the transition on Liquid Glass iOS and inspect the controls at rest
and in motion against a backdrop that makes refraction visible.

## [R041] Tune a liked blur, never replace it

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-07

### Trigger
Content shows badly under a floating title or controls on iOS.

### Lesson
The wanted edge is the soft fading `TopEdgeBlur`. A solid band, a native bar's
hard-edged material or a clipped fixed header were each rejected.

### Action
Follow `docs/DESIGN.md` §12 "iOS blur is one soft edge": adjust the blur's
height, keep the technique.

### Validation
Scroll content under it on iOS and check that no edge or slab is visible.

## [R042] A layout defect fixed on one surface is fixed on every sibling

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-08

### Trigger
A report about one screen's layout (a backdrop that stops short of a side
column, an off-centre button label, a hard-edged scroll header) when other
screens share the same pattern.

### Lesson
The same defect was reported screen by screen (sign-in, onboarding, update
required, Schedule detail) because each surface drew its own backdrop, button
or header. Fixing only the reported one leaves its siblings wrong and invites
the next report.

### Action
Before closing the report, grep for every surface that uses the same pattern
and either fix all of them or move the behaviour into one shared component
(`SideBleed` for full-bleed backdrops, `LiquidDockRow` for onboarding actions,
`TopEdgeBlur` for scroll edges), then use that component everywhere.

### Validation
Open each sibling surface on the iPad and the folded Duo, in both
orientations, and check the same defect is gone.

## [R043] Keep swipe rows opaque over their actions

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
A swipeable row sits inside a translucent card.

### Mistake
A transparent row exposed the action buttons through its text; fading the actions made both unreadable during the gesture.

### Lesson
The moving row must hide the actions beneath it while the uncovered actions retain their contrast.

### Action
Give the moving row an opaque, theme-appropriate surface and keep the revealed actions fully legible.

### Validation
Inspect the closed, partially swiped and fully open row in light and dark appearances, including long values.

### Exceptions
None.

## [R44] Reuse the app's component; delete the bespoke copy

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
A screen needs a filter, card, row, tile or menu that another screen already has.

### Mistake
The help desk drew its own filter menu and invented cards beside Schedule's native `FilterMenu` and the shared rows.

### Lesson
A look-alike is a defect: the user compares every screen with the best existing one. Build from the shared component unchanged.

### Action
Grep for the existing component first, use it with its own props, and delete the parallel implementation in the same change.

### Validation
No custom code remains for what a shared component does; the screen matches its sibling side by side.

### Exceptions
A genuinely new interaction no shared component covers.

## [R45] Controls and headers never change on a tab switch

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
A screen switches between tabs or views that share a toolbar, filter or header.

### Mistake
The filter was disabled while the next tab loaded (de-saturating, then re-saturating), and rows, notices and the switcher mounted or unmounted as data arrived.

### Lesson
Chrome is constant across tabs: same enabled state, size and position. Content swaps, chrome does not flicker or jump.

### Action
Keep every tab's data loaded so a switch shows rows already in memory; give each tab tab-appropriate options instead of disabling; reserve the room of anything that arrives late (skeletons in the real geometry).

### Validation
A test presses every tab, including with empty data, and asserts the toolbar and control row are identical.

### Exceptions
A control that is genuinely unavailable by permission.

## [R46] A bar title reserves room for the bar's buttons

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
A custom compact title shares the bar with native toolbar items.

### Mistake
The title ran under the pencil and cancel pill: its trailing inset was a magic number.

### Lesson
The title ends before the controls, whatever their count or language.

### Action
Compute the inset from the items shown (`toolbarInset`): native items are counted, a text label is measured with a hidden Text `onLayout`.

### Validation
Unit-test that the inset grows with each icon and label; check a long title with all actions.

### Exceptions
Titles the native bar lays out itself.

## [R47] Never clip text; give numbers a fixed column

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Showing a position, count or time in a row or beside a label.

### Mistake
Fixed heights or a lineHeight below the font size sliced digits.

### Lesson
Text needs its natural line height; numbers that vary from 1 to 1000 sit in a fixed-width column with tabular numerals.

### Action
Drop fixed heights on text, use tabular-nums and a reserved width, and test with 1, 10 and 1000.

### Validation
Render the extremes and check no glyph is cut.

### Exceptions
None.

## [R48] Do not restate information

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Adding a symbol, label or date next to something already said.

### Mistake
A symbol for the status and another for the queue position, a bare time (22:14) with no label, the title in both bar and body, the lifebuoy mark on every row.

### Lesson
Each fact appears once, labelled. A time without a label means nothing; a symbol that adds nothing is noise.

### Action
One symbol per state, position as a labelled fact, relative age as `Asked 12 min ago`, absolute dates only in History.

### Validation
Read each row aloud: every symbol and number must answer a question the text does not.

### Exceptions
None.

## [R49] Check every colour against the real gradient

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Text or a symbol sits on a wash, mesh or gradient.

### Mistake
Orange and green symbols on blue and green washes, and faint grey secondary text, were unreadable.

### Lesson
Contrast is measured against the actual stops, with any overlay, in light and dark, not assumed.

### Action
Use the label colour on washes; keep semantic hues for neutral surfaces. Extend `help-contrast` when a new colour appears.

### Validation
The contrast test covers every stop and the mesh's peak alpha at 4.5:1.

### Exceptions
None.

## [R50] Lists stay neutral; colour belongs inside an opened detail

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Styling a tab, list or settings page.

### Mistake
Coloured and page-wide gradient backgrounds were put on neutral list screens.

### Lesson
Lists are plain like Schedule; the state-driven gradient lives only in a detail, toned down.

### Action
No wash on tabs or lists; use hairlines and the shared row language.

### Validation
Compare the list with Schedule in light and dark.

### Exceptions
None.

## [R51] Tutorials and previews are built from the real components

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Making an onboarding, tutorial or mock of a screen.

### Mistake
A hand-drawn mockup drifted from the screens it taught.

### Lesson
A mock is the real component in the same state, so it cannot disagree with the app.

### Action
Render the real row, card and controls with sample data and disable only the interactions.

### Validation
Change the real component and see the tutorial change.

### Exceptions
None.

## [R52] A visual defect report covers the whole sibling set

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-10

### Trigger
The user reports a screenshot defect.

### Mistake
Only the shown instance was fixed and completion was claimed without checking each defect in code.

### Lesson
A defect is a pattern: find every sibling with it and prove each fix with a test.

### Action
List each defect, grep the siblings, fix all, add a regression test per defect.

### Validation
Each reported defect maps to a changed line and a test before saying done. For a transient layout jump, inspect consecutive frames from first appearance through the settled state; a settled screenshot cannot prove it is gone.

### Exceptions
None.

## [R53] A state tells the user what to do now, and keeps its name and colour

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
Naming a status or button.

### Mistake
States were described passively and differed between list and detail.

### Lesson
Use the imperative for actions and one name and colour per state everywhere.

### Action
Define the state once (`HELP_STATUS`) and reuse it in rows, filters and detail.

### Validation
Grep the label keys: one source per state.

### Exceptions
None.

## [R54] Do only what the user asked on a surface they scoped

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-09

### Trigger
The user limits a change to named fixes on a screen.

### Mistake
A full redesign of the networking profile was started when only a route title and a preview exit were asked.

### Lesson
Scope is part of the instruction: a narrow fix stays narrow, and nobody else's uncommitted work is reverted.

### Action
Change only the named behaviour, report anything else noticed, and never revert files you did not author.

### Validation
The diff of that surface contains only the requested changes.

### Exceptions
None.

## [R55] Never shrink text to fit inside rows; pin sizes and fix the columns

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-10

### Trigger
Putting a number, label or caption in a list row, a column or any layout that
animates, and reaching for `adjustsFontSizeToFit` / `minimumFontScale` so it
"always fits".

### Mistake
The queue position and its caption used `adjustsFontSizeToFit`. On iOS the
shrink is decided from the first measured width, which inside a row that is
still laying out (or animating) can be near zero, so identical rows rendered
the figure at about 10 pt in one row and the caption at about 10 pt in
another, while a third was fine. Unit tests passed: they cannot see rendering.
The same class had already been reported as clipped digits (R47).

### Lesson
Shrink-to-fit is a runtime measurement, so the same props give different sizes
by timing. Text size must be a pure function of data and the type scale: pick
the style by digit count in JS, give the column a fixed width wide enough for
the largest case, and keep one line with `numberOfLines`.

### Action
Never use `adjustsFontSizeToFit` or `minimumFontScale` in lists, rows,
columns next to animated layouts, or anywhere a width is measured late.
`pnpm check:font-shrink` fails on any file outside its allowlist, which holds
only single-line chrome labels. Before declaring a text or layout change done,
read every `Text` style it touches against `theme/tokens.ts` and compare the
sizes in a screenshot against the scale, light and dark, in several rows at once.

### Validation
A regression test renders the extremes (1, 2, 10, 100, 1000) and asserts the
props (no shrink props, one line) and the fixed `fontSize` per digit count. A
passing component test is not evidence of what the screen looks like: a change
to size or layout also needs an explicit check of each style value.

### Exceptions
A single-line chrome label inside a fixed-size control (listed in
`scripts/check-font-shrink.mjs`), never one that sits in a row.


## [R56] Lists that open are bounded by the window

Status: promoted
Date: 2026-12-14
Promoted-To: `docs/DESIGN.md` § Lists that open (select, menu, combobox)

## [R57] Side-by-side columns stay aligned in every state

Status: promoted
Date: 2026-12-20
Promoted-To: `docs/DESIGN.md` § Side-by-side columns share one baseline (hard rule)

## [R58] The page never resizes by itself, and a boundary is drawn once

Status: promoted
Date: 2026-12-20
Promoted-To: `docs/DESIGN.md` § Stable page height and single frames (hard rule)
