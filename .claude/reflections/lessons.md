# Lessons

Repository-wide and API reflections. Read before every change; web and mobile
work also reads `lessons-web.md` or `lessons-mobile.md`. IDs are unique across `lessons*.md`. Format and promotion: `README.md` in this directory.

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
Apply `docs/design/ui-standard.md` §3 (containers) deliberately: start with spacing, aligned headings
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

## [R009] Preserve intentional product voice during copy audits

Status: promoted
Date: 2026-10-03
Promoted-To: `docs/design/README.md` §10 Copy and localization (cookie notice)

## [R010] Align multi-column fields independently of helper text

Status: promoted
Date: 2026-10-03
Promoted-To: `docs/design/web.md` § Page layout (label/control track alignment)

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
Promoted-To: `docs/features/event-config-wallet.md` (scoped-token page and existing sessions)

## [R021] Attach PR screenshots with the GitHub CLI

Status: promoted
Date: 2026-10-08
Promoted-To: `docs/testing/ui-testing.md` § Screenshots on UI PRs → Posting them

## [R023] Act on a reported defect instead of confirming it

Status: promoted
Date: 2026-10-11
Promoted-To: `AGENTS.md` § Engineering discipline

## [R026] Do not drive the user's simulator while they are looking at it

Status: promoted
Date: 2026-10-14
Promoted-To: `docs/testing/ui-testing.md` § Native: build, drive, capture (gotchas)

## [R027] Keep form requirements in the dynamic form definition

Status: promoted
Date: 2026-10-17
Promoted-To: `docs/features/projects.md` (form definition owns questions and exports)

## [R029] Let state-specific actions replace redundant status badges

Status: promoted
Date: 2026-11-02
Promoted-To: `docs/design/web.md` § Status and toasts

## [R033] Keep private content out of change logs

Status: promoted
Date: 2026-11-09
Promoted-To: `docs/api/audit-trail.md`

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
Use `apiErrorText` for the message and pass the caught error, never its text or a new `Error`, beside `onRetry`: the shared components hide Retry unless it is transient. Call API endpoints through `api` (not ad hoc clients that drop the reason) so `ApiError` carries status and `details.code`.

### Validation
A component test renders a 4xx failure and asserts the reason is visible with no Retry, and a 5xx failure that does offer Retry.

### Exceptions
None.

## [R52] A visual defect report covers the whole sibling set

Status: promoted
Date: 2026-12-21
Promoted-To: `.claude/reflections/lessons-mobile.md` R042

## [R56] Lists that open are bounded by the window

Status: promoted
Date: 2026-12-14
Promoted-To: `docs/design/web.md` § Lists that open (select, menu, combobox)

## [R57] Side-by-side columns stay aligned in every state

Status: promoted
Date: 2026-12-20
Promoted-To: `docs/design/web.md` § Side-by-side columns share one baseline (hard rule)

## [R58] The page never resizes by itself, and a boundary is drawn once

Status: promoted
Date: 2026-12-20
Promoted-To: `docs/design/web.md` § Stable page height and single frames (hard rule)

## [R062] An item being read or acted on never leaves a filtered list

Status: active
Scope: repository
Source: user-correction
Date: 2026-12-21

### Trigger
A list or split view filtered or searched on something that viewing or acting on
a row can change (read, status, star, assignment), in web or mobile.

### Mistake
Opening an unread notification marked it read and it vanished while being read;
an earlier fix covered one screen and only until the next refetch.

### Lesson
The person decides when the list changes. Rows stay until the view, search,
filter or page changes; only explicit delete or archive removes them.

### Action
Use `useHeldList` over the filtered rows, `hold` the new version before the
request that changes it, `release` on delete.

### Validation
Act on a row under the filter that excludes the result, then refetch.

### Exceptions
Queues and waves where moving the item out is the confirmed action itself.

## [R064] A screen with nothing to show always has a way out

Status: promoted
Date: 2026-12-21
Promoted-To: `docs/design/ui-standard.md` §3 States
