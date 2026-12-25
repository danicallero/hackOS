# Mobile lessons

Read before changing `apps/mobile`. IDs are unique across `lessons*.md`. Format and promotion: `README.md` in this directory.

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

For multiselect filters use Schedule's filter: `{ filter }` in `HeaderActions`,
including a Clear filters item when active. In a native bar it is a native menu,
never `FilterMenu` in a toolbar view, which iOS 27 drops when the bar runs out of
room (#1989). Do not squeeze it beside a segmented control or replace it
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
the controls still use the shared GlassView component. Unifying a control can
remove it too: a solid tint or a press effect of ours hides the material and
replaces the system's own reaction.

### Action
Animate geometry with full ancestor opacity. Apply any fades to independent
layers outside the visual effect view's ancestry. When joining copies of a
control, never swap Liquid Glass for a fill or for a press effect of ours: the
system moves and lights it.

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
Follow `docs/design-mobile.md` "iOS blur is one soft edge": adjust the blur's
height, keep the technique.

### Validation
Scroll content under it on iOS and check that no edge or slab is visible.

## [R042] A layout defect fixed on one surface is fixed on every sibling

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-08

### Trigger
The user reports a defect on one screen (a backdrop that stops short of a side
column, an off-centre button label, a hard-edged scroll header) when other
screens share the same pattern.

### Lesson
The same defect was reported screen by screen (sign-in, onboarding, update
required, Schedule detail) because each surface drew its own backdrop, button
or header. Fixing only the reported one leaves its siblings wrong and invites
the next report.

### Action
List each reported defect. Before closing the report, grep for every surface that uses the same pattern
and either fix all of them or move the behaviour into one shared component
(`SideBleed` for full-bleed backdrops, `LiquidDockRow` for onboarding actions,
`TopEdgeBlur` for scroll edges), then use that component everywhere.

### Validation
Each defect maps to a changed line and a regression test. For a transient layout
jump, inspect consecutive frames from first appearance to the settled state.
Open each sibling surface on the iPad and the folded Duo, in both
orientations, and check the same defect is gone.

### Exceptions
When the user limits the change to named fixes (R54), report the siblings instead
of changing them.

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

## [R59] A redesign deletes the screen it replaces, and captures follow a person's path

Status: active
Scope: module:mobile
Source: user-correction
Date: 2026-12-24

### Trigger
Redesigning a screen, or taking screenshots of one for a PR.

### Mistake
The wallet moved to a dark overlay opened from Account, but the old page stayed
as a route "for deep links" that nothing linked to, and as a second layout inside
the new one. Weeks later its screenshots went into a PR, because the capture
opened the route by URL instead of pressing the Ticket button.

### Lesson
A route kept "just in case" is an old design still in the app. A URL opens
screens no person can reach, so a capture taken that way proves nothing about
what people see.

### Action
Remove the old route, layout, copy, tests and docs in the same change as the
redesign. For screenshots, sign in and press what a person presses.

### Validation
`apps/mobile/test/routes-have-an-entry.test.ts` fails when no code opens a
route. Its exception list only shrinks.

### Exceptions
Routes the system opens from outside (`+native-intent`, `+not-found`).
