# hackOS design: mobile

Expo Router with a custom platform-adaptive tab bar, the system Wallet button,
native confirmations and offline-first scanners. Cross-surface rules:
[`DESIGN.md`](./DESIGN.md); architecture and screens: [`mobile.md`](./mobile.md).

| Section | Answers |
| --- | --- |
| [Component contract](#component-contract) | Which shared component does which job |
| [Tokens and layout rules](#tokens-and-layout-rules) | Tokens, pages, forms, rows, tabs, Android, auth, onboarding, charts |
| [Accessibility (mobile)](#accessibility-mobile) | Dynamic Type |
| [Editors that rise over a screen](#editors-that-rise-over-a-screen-h48-h59) | Creators, failed saves |
| [Activity fields](#activity-fields-h48-h59) | The activity editor, mobile and web |
| [Wallet pass](#wallet-pass-h28) | Pass transition, code stage, account beside a rail |
| [Live Activities](#live-activities-on-ios-966) | Lock Screen, island, Watch |

## Component contract

One component per job, from `apps/mobile/components`, unchanged; no local
look-alikes (R44). Grep before adding one, and delete the parallel copy.

| Job | Use |
| --- | --- |
| Text | `AppText` (`app-text`) |
| Settings groups and rows | `Section`, `GroupTitle` (the same title for a block with no card), `ToggleRow`, `InfoRow`, `MenuRow`, `Separator`, `RowIcon`, `SectionFooter` for the note under a list without a card (`native-ui`) |
| A text field | `FieldRow` with `FieldInput` (`native-ui`): the name stays above the value. Only a title being written (`TitleInput`), a search (`SearchField`), a dialog or editor its heading names, and a value on its profile row go without |
| A name with a pill, time, value or text button beside it | `TitleLine` (`title-line`) |
| The title of a page | `PageTitle`, `usePageTitle`, `PageBarTitle` (`page-title`); `TitledPage` (`titled-page`) for its frame, `useReadingColumn` for a tab's column |
| The page of a company, challenge, project or activity | `DetailPage`, `DetailHeading`, `DetailBar`, `DetailSkeleton` (`detail-page`) |
| Content page sections and rows | `SectionTitle`, `PageSection` (`flush` when its rows have their own margin), `RowList`, `PageRow` (`page-section`); `ProfileRows`, `ChallengeRow` |
| A list beside what it opens | `TwoPane`, `useTwoPane` (`two-pane`) |
| A card | `Section` (`native-ui`), `highlighted` when it can ask for attention |
| A figure with its name | `StatTile` in `StatTiles` (`stat-tile`) |
| Actions | `ActionButton` (`native-ui`) for every text button, `AuthLink` for a quiet link under it, `PressableFeedback`, `SwipeActionRow` |
| Round icon buttons | `GlassIconButton` (`glass-icon-button`), `FloatingGlassButton` for a corner, `LegacyBackButton` for Back, `GlassCircle` for a menu's trigger, `IconButton` inside a surface that is already there |
| Glass, symbols, edges | `GlassView`, `SymbolView`, `TopEdgeBlur`, `ScrollEdge`, `SideBleed`, `useScrollBleed` |
| Sheets and forms | `ModalSheet` (`sheet-scaffold`), `TitledGlassSheet`, `NativeFormSheet`, `FormCard` / `RisingFormCard`, `FormModalShell`, `WashPage`, `NfcReadCard` (Android's stand-in for the system NFC sheet) |
| Menus, filters, segments | `MenuView` (`app-menu`), `FilterMenu` (one press when it has a single option, nothing when it has none), `SegmentedControl` (a button beside it is `SEGMENTED_HEIGHT` tall, so both stand level) |
| Pickers | `EntityPicker`, `PickerSheet` (a searchable `SearchablePickerSheet` opened from a page or form), `DateTimeField` |
| Platform controls | `AppSwitch` (`native-ui`), `AppActivityIndicator`, `usePullRefresh` (`app-refresh-control`), `alert()` (`lib/alert.ts`) |
| Loading, empty, failed | `SkeletonGroup` / `SkeletonSection` / `RevealView` (`skeleton`), `RequestFeedback`, `EmptyState` (`native-ui`), `EmptyArt`, `NoResultsState`, `ScreenState`, `PanePlaceholder`, `ListFooter`, `OfflineNotice` / `ErrorNotice` / `InfoNotice` (`status-notice`) |
| Failed action | `showError` / `showFailure` (`ErrorToast`) |
| A status, a queue stage | `StatusPill` (`native-ui`); `QueueStatus` (`queue-status`) for a queue stage, with its name and colour from `queueStatusName` and `queueStatusTone` (`lib/projects.ts`); `QueueCalledBanner` (`queue-called-banner`) for a called team (`test/queue-status-one-version.test.ts`) |
| A person's face | `PersonAvatar` (`person-avatar`); overlapping, `AvatarStack` (`avatar-stack`) |
| A company | `Logo` (`company-logo`), never a face or initials; several in one line, `CompanyStack` (`company-stack`); one that is only an example, `sampleLogo` (`sample-logo`) |
| A picture with the kind of thing it announces | `KindBadged` (`kind-badged`): a small filled circle over its lower corner, parted by a cut |
| Overlapping tiles | `OverlapStack` (`overlap-stack`), which cuts the gap out of each tile so whatever is behind shows through; never a ring in the page's colour. A logo stays clear of the part the next tile covers (`coveredBy`, `Logo`'s `clear`) |
| People and companies in a list | `ProfileRows`, or `ProfileRow` for one (`profile-rows`); a row with controls of its own builds on `PageRowText` and `PERSON_PHOTO` |
| Roles | `RolePill` |
| Charts | `ColumnChart`, `ShareBar` (`stat-charts`) |

A pill or badge marks an exception: something that needs attention or action. The expected state is
plain text or nothing (`QueueStatus` in `components/queue-status.tsx` is the queue's case). The one
exception is the holder's role on the [wallet stage](#wallet-pass-h28), a glass capsule beside the X.

Error text comes from `apiErrorCopy` (`lib/api-error-reason.ts`), never from
`ApiError.message`; only transient failures offer Retry (R038).

## Tokens and layout rules

- **One token set, Apple look everywhere.** `apps/mobile/theme` is the only
  source of visual values; import from `@/theme`. Text is `AppText` (or `type.*`
  spread into a style); screens do not write font sizes, hex colors or radii.

| Token | Values | Use |
| --- | --- | --- |
| `space` | `hair` 2, `xxs` 4, `xs` 6, `sm` 8, `row` 10, `md` 12, `lg` 16, `xl` 20, `xxl` 24, `xxxl` 32 | 4-pt grid plus the 6/10 UIKit half-steps |
| `radius.control` | 12 | Fields and glass controls |
| `radius.container` | 24 | Cards, grouped sections, banners, floating menus |
| `radius.sheet` | 22 | Modals |
| `radius.screen` | 48 | Top corners of a card that covers the whole screen |
| `radius.pass` | 40 | The card a code is held up on |
| `radius.full` | capsule | Buttons and badges |
| `radius.chip` | 10 | A segment nested in a padded track: the track radius minus the padding |
| `type` | `largeTitle` 34, `title` 28, `title2` 22, `title3` 20, `headline` 17, `body` 17, `callout` 16, `subhead` 15, `compact` 14, `footnote` 13, `caption` 12 | Apple text styles; weight is part of the style and stops at 700 |
| `motion` | 150 / 250 / 400 ms; `spring`, `springSoft` | `spring` for press and toggle, `springSoft` for sheets, banners and sections |
| `pressed`, `pointer` | opacity, scale, focus ring | Pressed, disabled, hover and keyboard focus |
| `zIndex` | `raised` to `viewerControl` | Named roles; compare only within one stacking context |
| `MIN_TARGET`, `ROW_MIN_HEIGHT`, `CONTROL_INSET` | 44, 52, 20 | Touch target, settings row, round header control concentric with a sheet corner |
| `SCREEN_GUTTER` | 16 / 24 / 32 (compact, medium, expanded) | Horizontal screen gutter inside the safe area |

  Radii always come with `borderCurve: "continuous"`. Circles derived from their
  own size (44 pt icon buttons, 50 pt glass buttons) keep half their side.
- **Color.** `theme/colors.ts` is the only place that knows the palette: UIKit
  semantic colors on iOS and the same palette as fixed light/dark pairs on
  Android (never Material You, never a Material ripple). Use `secondaryLabel` for
  readable supporting text, `placeholder` for the text of an empty field or answer, and
  `tertiaryLabel` only for the disclosure chevron and disabled content: a symbol that says something,
  such as a reminder that is off, takes `secondaryLabel`. Semantic labels adapt to Increase Contrast.
  iOS keeps Apple's own greys (#1948); on Android, where they are ours, `secondaryLabel` and
  `placeholder` hold 4.5:1 and `tertiaryLabel` 3:1.
- **Greys on a wash (#2005).** A page with a wash takes `washSecondaryLabel`, `washTertiaryLabel`
  and `washPlaceholder`, or the same from `useInk()`: `DetailPage`, `WashInk` and `HelpInk` set
  them (`washInk()`). On Android they are see-through, so they darken with the colour under them.
  `test/ui/page-wash-contrast.test.ts` paints every category wash, light and dark, and holds them
  at 4.5:1 (marks 3:1); `test/grey-text.test.ts` fails on a page grey over a wash and on text in
  the lightest grey.
- **Contrast.** Text needs 4.5:1 with what is behind it; symbols and text from 24 pt (19 pt bold)
  need 3:1. They are the minimums of [WCAG 2.2](https://www.w3.org/TR/WCAG22/#contrast-minimum)
  (1.4.3 and [1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast)), and
  [Apple](https://developer.apple.com/design/human-interface-guidelines/accessibility) and
  [Android](https://developer.android.com/guide/topics/ui/accessibility/apps) ask for the same.
  Disabled controls, logos and the disclosure chevron are exempt, and iPhone's grey text is Apple's.
  `test/ui/component-contrast.test.ts` reads every component, pairs each text and symbol with the
  fill it is painted on, and measures it on both platforms in light and dark. It cannot follow a colour that
  arrives from a prop or a function: those are counted by file, so a new one fails until it is
  looked at. Take a token of `fixed-colors-contrast.test.ts` there, which holds the tokens themselves.
  `ink` and `page` name the app's ink (`useInk()`) and nothing else: another set of colours under those names counts
  as one it cannot follow.
- **A white symbol on a colour.** `RowIcon` and `KindBadged` take a `FillToken` (`accentFill`,
  `successFill`, `warningFill`, `destructiveFill`, `purpleFill`, `neutralFill`), the same in light
  and dark. The base tones do not compile there: white on the system green or orange stops at 2.2:1.
- **State and tint.**
  Text or icons on a tinted `…Surface` use the matching `on…Surface` token. State text on the
  plain page is `successText`, `warningText`, `destructiveText` or `interactiveText`, and a symbol
  that belongs to that text shares its color. The base tone (`success`, `accent`) is only for marks
  and fills: as text it stops at 2 to 4:1 (`test/state-colour-text.test.ts`). On a wash, state
  text takes the label color beside a colored mark, or `useInk().action` and `.destructive`, and so
  do the marks and controls of a component that reads `useInk()`: the blue and the red sink there.
  A logo's plate stays white in dark: what stands in for the logo takes `onLogoPlate`, never a label
  color (`test/ui/logo-stand-in.test.tsx`).
  `test/ui/fixed-colors-contrast.test.ts` holds each pair at 4.5:1 by scheme and platform: a new
  `…Surface` or `…Fill` goes in its list, and the base tones hold 3:1 on the page. Android tokens
  resolve when read, so a `colors.*` value is never read as a file loads: not in a constant, not in
  a module-scope `StyleSheet.create`, not by spreading an ink there. `useInk()` renders again when
  the scheme changes. A `useMemo` that reads one has the scheme among its dependencies, and a
  `memo` component calls `useColorScheme` itself (`test/system-changes.test.ts`). The tint of a sheet comes from `sheetTint` or `activityTint`, which are
  see-through only over Liquid Glass; ask `isRealLiquidGlassAvailable()`, never the iOS version
  (`test/system-changes.test.ts`).
- **Content pages (activity, person, company) are flat (H55).** No cards,
  colored tiles, placeholder icons, date blocks or timelines on them:
  - A faint wash of the page's color (category, photo or logo) behind the content.
  - One heading (`SectionTitle`), one list (`PageSection` / `RowList`) and one
    row (`PageRow`, `components/page-section.tsx`): picture or logo when there is
    one, title, one line under it, chevron. `ProfileRows` (people, companies) and
    `ChallengeRow` are that row with its picture; never draw another. What belongs to a row
    is a compact row under it, never a pill.
  - Activities on a person or company are such rows (title, date and place).
    The timeline and its cards belong to the agenda only.
  - Long lists show three entries and open the rest in a glass sheet; the web's
    `LimitedSection` unfolds the rest in place instead.
  - Controls float on glass; the title joins them once it scrolls away.
  - Web mirrors them with `components/common/page-section.tsx` (`PageSection`,
    `RowList`, `PageRow`, `LimitedSection`), `ChallengeRow` and
    `ActivitySection`. Below `sm` the
    timetable is the same clock, category timeline and card
    (`schedule-agenda-row.tsx`); wider screens keep the hour grid.
  A person's page (`ProminentSectionsProvider`) titles its sections in `title2` over a
  hairline instead of the secondary headline, and takes `ImageBackdrop strong`: a long, varied
  profile reads as chapters on a wash that is clearly theirs (#935).
- **A whole mobile form is the form card (H55, #935).** Creators and editors that fill the screen
  (activity create, help request, public profile, mentor profile) are `FormCard`
  (`components/form-card.tsx`): a card that rises over the page that opened it, its wash running
  under the foldable side column, grabber and centered title on the soft edge, X and checkmark as
  glass buttons at `useCardChromeTop` (no checkmark on a form that saves itself, like the public
  profile: the X only closes), rows padded clear of the column. Its own route wraps it in
  `RisingFormCard` (`transparentModal`, `formCardOptions` in `app/_layout.tsx`); a form opened from
  a screen pushes it through `/form-screen` (`FormModalShell immersive`). Never a `fullScreenModal`
  or a hand-drawn header for a form. Pickers it opens stay glass sheets.
  Once `RisingCard` (`components/rising-card.tsx`) starts to leave, no touch brings it back: a second
  drag used to cancel the close and leave a card whose X did nothing (#1948).
- **A sheet has one header (H55).** `SheetBar` (`components/sheet-scaffold.tsx`) draws it with the buttons of every header (`DrawnHeaderActions`): close on
  the left, the title in `headline` in the middle, one action on the right, all fixed over the soft
  edge while the content scrolls. Open a sheet with `ModalSheet`, or `TitledGlassSheet` when it
  rests at half height (`tint` for the colour of its form); `SheetModal` is only for the shells (`test/sheet-header.test.ts`).
  `closes="cancel"` when closing drops what was typed. `done` when each choice applies as it is
  made: a check on the right is then the only way out. A sheet is neutral over a colour page unless
  that page sets `sheetTint`. A list with a search is `PickerSheet` (`components/picker-sheet.tsx`),
  never a `ModalSheet` with a `SearchField`. On iOS it is a route, which cannot be drawn over a
  `ModalSheet`: what opens a picker is a page, `TitledGlassSheet` or `FormModalShell`
  (`test/shared-states.test.ts`).
- **A long list loads by itself (H55).** The next page is read when the end is reached
  (`useInfiniteList`, `useEndReached`) and the list ends in `ListFooter`. No "Load more" button and
  no gesture of its own.
- **The highlight of a pressed row keeps clear of its content (H55).** `PressableFeedback` with
  `feedback="row"` either has a side padding of its own or is `flush`: its content starts at the page's
  line, and the highlight reaches 12 pt past it into the margin. Never move the content in to make
  room. `test/row-highlight.test.ts` fails on a row with neither, and on a row with a face or a logo that only
  fades, which barely shows on glass or over a wash.
- **A row in a sheet opens its page with `useOpenFromSheet` (H55).** The sheet is a route on iOS and a window on
  Android, so each closes in its own way; `router.back()` on Android would close the page under it.
- **What a swipe does, a screen reader can do (H55).** A row that swipes is `SwipeActionRow`
  (`components/swipe-action-row.tsx`), or `ScheduleSwipeRow` on the timetable and announcements
  (`test/swipe-rows.test.ts`). Both offer each action as an accessibility action of the row. When
  the row holds its own button, pass `interactive` and spread `useSwipeRowActions()` on it. Give an
  action a `caption` when its symbol alone does not say what it does.
- **iOS blur is one soft edge (H55).** Wherever content scrolls under floating
  controls or a title the app draws itself (detail screens, part-height sheets),
  use `TopEdgeBlur` (`components/top-edge-blur.tsx`): a light blur that fades out
  downwards. Draw the controls and title above it. No material slab, hairline,
  solid fill or hard clip, and no native bar added just to get a background. If
  the strength or reach is off, tune its height; do not swap the technique.
  Android paints the page color instead. A screen with a native transparent header uses iOS 26's
  soft scroll edge (`ScrollEdge` in `components/scroll-edge.tsx`, `fixedScrollHeaderOptions`).
  **Under a title the edge is `painted`**: the page's own wash, solid behind the words and soft below, so
  nothing shows through them (`docs/mobile/ui.md` § Detail bar titles). `ScrollBarTitle` does it by itself.
  Android blurs there inside a `GlassBackdrop` (12+). Still pass the page's wash as
  `backdrop`: older versions paint it so the band matches the page. Never give a content page an opaque header bar.
  Actions fixed at the bottom of a wash page go in `FloatingDock` (`components/floating-dock.tsx`): the content
  scrolls behind them under the same soft edge and pads its end by `dockClearance(height)`. The band lays the
  page's own wash over a light blur, so a bare label such as Skip stays readable and nothing shows at rest;
  a stronger blur turns into a dark slab. Never put the actions after the scroll view, which cuts the content
  in a straight line above them. The onboarding, `PagedTutorial` and Delete account use it.
  `WashPage` takes it as `dock` and lifts both above the keyboard. **A page's Save floats there while there are unsaved changes, never loose at the
  end of the scroll**: pass `null` when there is nothing to save, which keeps its room so the page never moves
  when it comes or goes.
- **Mobile typography.** Auth headings and page titles
  use the platform typeface and the mobile `type.*` tokens, like body text,
  controls and tab labels.
- **Settings rows are three primitives (Apple HIG lists).** `ToggleRow` (a switch),
  `InfoRow` (a value or a disclosure) and `MenuRow` (a value picked from a menu, shown as a
  pull-down: the value in body-size `secondaryLabel` and `chevron.up.chevron.down`) in
  `components/native-ui.tsx`. They share one shape: `space.lg` leading and trailing insets,
  `ROW_MIN_HEIGHT` (52), the label in `type.body`, an optional one-line subtitle in
  `type.footnote` `secondaryLabel`, and hairlines from `Separator` at the label's inset. Any other line is
  `StyleSheet.hairlineWidth`, never `0.5`, which is not a whole pixel on a 3x screen. A row
  whose label also opens a page shows a chevron after the label and a hairline divider before
  its control. Don't hand-build a settings row, and don't put an icon tile on one row of a
  group whose other rows have none. A row in a form or a list of facts takes a bare `symbol`
  (separators at `ROW_SYMBOL_INSET`), a logo or brand mark goes in `leading`, `destructive`
  drops the chevron, and `flush` sets an `InfoRow` on a content page's margins.
- **One text button (H55).** `ActionButton` is a capsule 50 pt high, or 44 with `size="compact"` in a
  row or a bar. The variant says how much it matters: one `filled` per page for the main action,
  `quiet` (a translucent fill) for what sits beside it, `plain` (text only) inside a card or under
  the main one. In a list where every item asks for an answer, each item has its own `filled`.
  `glass` is only for a button that floats over content. `destructive` turns the label red. While
  `busy` it keeps its full color and spins; only a disabled button fades. `pnpm check:mobile-buttons`
  fails on a filled button drawn by hand; its exceptions are swipe actions. `test/one-of-each.test.ts`
  lists the pressables that may hold only words and symbols (rows, tiles, links, bars); any other is
  `ActionButton` or `IconButton`.
- **Glass on Android blurs only inside a `GlassBackdrop` (H55).** `glass-backdrop.tsx` joins the page
  (`GlassBackdropContent`) and the `GlassView`s over it: on Android 12+ an untinted one blurs that page
  under a veil, a top sheen and a fine rim, and everywhere else it stays opaque. The glass goes beside the
  content, never inside it. The shared frames already bring one (`TitledPage`, `DetailPage`, `FormCard`,
  `SheetScaffold`, `HelpRequestPage`, Account, a person, the tab bar); a route that draws its own Back or
  floating button wraps both in an outer `GlassBackdrop`, which wins over the frame's. Menus and sheets open in
  a window of their own, so they blur the one below through `WindowBackdrop`. A sheet's veil is `SHEET_VEIL`;
  lower it only if `wash-contrast.test.ts` still passes. With nothing to blur, a round button on a wash is a
  translucent disc, never an opaque one.
- **Every `Modal` is `WindowModal` (H55).** React's context reaches into a modal's window, so with a bare one a
  sheet became what the page below blurs while blurring that page: a loop that crashed Android's renderer.
  Biome rejects `Modal` from `react-native`. A translucent sheet (`glass` on `SheetModal`) draws `SheetGround`
  inside what its bar blurs, because expo-blur fills a see-through view with the launch scheme's colour.
- **Cards on a wash use `colors.washCard`**, translucent on both platforms, with the `wash*` greys for their
  text. `page-wash-contrast.test.ts` holds them on every category.
- **One round icon button (H55).** `GlassIconButton` is a 44 pt glass circle with a 19 pt semibold
  symbol, on every screen and on Android; only the controls over the camera are larger. On iOS 26
  it is Liquid Glass at rest and pressed: the system moves and lights it, and nothing of ours fades,
  scales or covers it (R040). In a native bar prefer `Stack.Toolbar.Button`. The confirm of a sheet
  is `prominent`: glass tinted with the accent, and clear with a white check on a wash, never a solid
  disc. `flat` replaces the glass inside a page's content, where there is nothing for it to float
  over. Without real glass (Android, older iOS) the `circle` feedback shrinks and lights the whole
  circle, and 4 pt around its edge count too. Biome rejects a `GlassView` import outside
  the short list in `biome.json`.
- **One set of rows (H55).** `InfoRow` shows a label and its value; with `onPress` it is the control
  itself, named by both, with a chevron, or with `external` a link that leaves the app, or with
  `expanded` a row that opens what is under it. With `onPress` its value is a one-line preview
  beside the label; without it the value wraps. `MenuRow` picks one value from a menu. `CheckRow`
  (`check-row`) marks a choice with a trailing check: `role="radio"` or `"checkbox"` for a form's
  question, a plain button in a list. `test/one-of-each.test.ts` fails when an `InfoRow` is wrapped in
  a control by hand, or when two components share a name without being one component's platforms.
  It also lists where a switch, a menu row's chevrons and a bare `InkTextInput` may be drawn.
- **One card, one figure, one way to choose several (H55).** A card is `Section`; a figure with its
  name is `StatTile`, a number larger than a word or a date. Several answers out of a list are
  `CheckRow` with `role="checkbox"`, never a switch each. Views that grow with data (a team's queues)
  are picked from a menu (`PickRow`), never tabs. `test/one-of-each.test.ts` holds all of it.
- **A field keeps its name (H55).** `FieldRow` puts it above the value, so it is still there once
  the field is filled; `FieldInput` is its text input, with no box of its own. A placeholder only
  says what to type.
- **One search (H55, R025).** On a page the search is the native header's, from
  `headerSearchOptions`: a round button that opens the field, as in Schedule. A screen passes `search`
  to `TitledPage` or `WashPage`, which on Android draw the circle and the field themselves: Material's
  search has no circle and no margin, and its name is not in the app's language (#1997).
  A sheet uses `sheetSearchOptions`: a field always in view that keeps the title, Close and confirm.
  Where there is no native one, `SearchField`: a 44 pt capsule with a magnifier and a clear button,
  `onCard` inside a card, `onSubmit` for a search that runs only when asked. Never both on a screen.
  `test/one-of-each.test.ts` fails on either one written by hand.
- **One tile and one heading (H55).** `ActionTile` is one of a few equal actions under a page's
  title, inside `ActionTiles`: 68 pt, its icon over its label on one line. Four that no longer fit side by side go two and two. At accessibility
  sizes the tiles go one under another, icon beside a label that wraps, so no word is cut. Only one of a row is `primary`; `dimmed` fades a tile that still opens. The heading over a
  card is the `title` of `Section`, or `GroupTitle` when a control sits beside it or no card
  follows; on a content page it is `SectionTitle` or `PageSection`, days included. Neither is a
  text of its own. A page that scrolls keeps the window's gutter, never a fixed side padding. `ExpandableText` clamps a long text
  and shows More, with `markdown` for what a person wrote. `test/one-of-each.test.ts` fails when
  two components share a name.
- **A wash under white text has a limit of brightness.** `ActivityBackdrop` with `rich` or `vivid`,
  and any dark `ActivityHero`, darken each hue only until white, the secondary text
  and the pale red of a destructive action have 4.5:1 on the page and on a card, also with the large
  faint symbol (`colors.onBackdropSymbol`) behind that card. The limit is one
  luminance for all of them (`WHITE_TEXT_LUMINANCE` in `components/activity-hero.tsx`), so a new
  category needs no tuning; `test/ui/wash-contrast.test.ts` covers every category and the sign-in wash.
- **What stands in for content follows the page.** Notices, `RequestFeedback`, skeletons and
  `AppActivityIndicator` take their colors from `useInk()`: on a wash a loading card is a faint
  card, never a white block. Their ground is `ink.fill` (`test/ui/feedback-ink.test.tsx`; a new
  shared one goes in its list).
- **Actions on a wash use the backdrop's tones.** Under `BACKDROP_INK`, `ActionButton` draws a
  plain or quiet action in `onBackdrop` (`onBackdropDestructive` when destructive) and a filled one
  as a light pill with `onBackdropInverse` text, or `destructiveFill` when destructive: the page's
  blue and red sink into the wash.
- **A pinned action floats.** An action held at the bottom of a wash page has no backing panel:
  a soft bottom `TopEdgeBlur` and bottom padding its height let the page scroll clear beneath it,
  and over a field it rides just above the keyboard.
- **One pressed vocabulary.** `PressableFeedback` (`feedback`: `row` highlight for
  list cells, in the ink of the wash under it, `opacity` for text/icon buttons, `scale` for filled buttons and
  cards, `circle` for round icon buttons without real glass, `none` when the control draws its own) replaces ad-hoc
  `({ pressed }) => opacity` styles. Same springs on both platforms, Reduce Motion
  swaps the spring for a short fade and nothing shrinks, disabled is `pressed.disabledOpacity`.
  Pointer and keyboard (iPad trackpad, Mac, Android mouse): hover washes `row`
  with `colors.hover` and dims `opacity`/`scale` (`pointer.*` tokens); keyboard
  focus draws a 2 pt `colors.accent` ring (`focusRadius` matches the control and
  rounds the `row` highlight too; the ring is cleared on press). Touch and disabled never get either; custom controls use
  `usePointerState()` and `focusRingStyle()`. Biome rejects `Pressable` and the `Touchable*`
  components (H55); a tap on something that is not a control, like a sheet's scrim, is
  `TapSurface`. A value that cannot be changed is plain text, not a disabled control.
  Navigation stays the custom `RouterTabs` shell with the overflow menu; this
  system does not change it.
- **Drift ratchet.** `pnpm check:mobile-tokens` fails when a file gains raw hex
  or `rgba(` colors, `fontSize`, `lineHeight` or `borderRadius` literals, padding, margin or gap off the
  `space` scale, an `elevation`, or a `zIndex`
  that is not a step of the ladder, beyond
  `scripts/mobile-token-baseline.json`. Migrating a file lowers its count; run
  `node scripts/check-mobile-tokens.mjs --update` to record it. Migrate a screen
  when you touch it. The font-size (#1165), line-height and spacing budgets are zero; the guard checks
  numeric values in conditional branches too and rejects weights 800/900.
  Avatar initials sized proportionally to their artwork remain geometry-derived.
- **Design for width, not for a device.** Layouts answer to the window the app has
  now (compact < 600 dp, medium < 840 dp, expanded from 840 dp), never to a
  manufacturer, model or fold posture. Bound reading content (720 dp on smaller
  windows, 960 dp on expanded ones), never the navigator: `AdaptiveFrame` gives it
  the full window, panes apply their own reading limits and backdrops reach the
  display's edges ([how](./mobile/adaptive.md#full-bleed-backdrops-and-sheets)).
  Sheets keep their content cap. Every screen paints `colors.background` (stacks get it from
  `useTabStackScreenOptions` and the root navigator), never the fixed-black
  navigation canvas. A page with one column stands in the middle of the window; a page
  with panes keeps its list at the leading edge.
  Nothing may remount or reset on a resize, because foldables resize mid-task. Details in
  [`mobile.md`](./mobile/adaptive.md).
  iPad keeps bottom tabs in both orientations, never a sidebar. A foldable iPhone's
  side column is the system's own tab bar. Content reflows without remounting.
- **Tab budget is hard.** Every platform uses the custom shell
  (`components/router-tabs.tsx`, contract in [`router-tabs.md`](./router-tabs.md);
  hackOS adapter `components/opaque-router-tabs.tsx`): Liquid Glass on iOS 26+,
  a live blur on Android 12+ (`GlassBackdrop`), the same geometry with solid surfaces elsewhere. Five destinations are direct
  on compact screens, tablet widths fit up to six, and the rest go behind a
  separate `Others` circle. The whole route registry stays mounted so hidden
  screens stay routable. The direct group is one finger-scrub surface: the lens
  moves under the finger on touch-down and release selects the cell under the
  final coordinate. Which destinations each capability set gets:
  [`navigation.md`](./navigation.md) (`lib/tabs.ts`). Scanning never sits behind
  `Others`.
- **`Others` is a button that opens a native menu, not a screen** and not a
  fake `role="search"` tab. It lists the overflow pseudo-tabs with icon and
  localized label.
- **Pseudo-tabs simulate tab navigation, with a dedicated contract**
  (`lib/operations-navigation.ts` `resolveOperationsNavigationAction`):
  selecting the section you're already in is a **no-op**; selecting another
  always uses `router.replace()`, never `push()` — a tab switch, not a
  stack push, so overflow screens never stack duplicates and back behavior
  stays sane. Direct tabs use the headless Expo Router tab state (`JUMP_TO`)
  and emit `tabPress`, preserving each tab's stack and its scroll-to-top/live-
  activity handlers. Within a section, deeper screens push normally on top of it.
  Normalize Expo Router route groups before matching paths (`/others/...`
  vs `/(tabs)/others/...`). Do not re-implement overflow entries as plain
  stack links — earlier versions regressed exactly this way.
- **Offline scanner UX is the flagship constraint**: scans persist to SQLite
  before any network call, replay in order with the persisted scan id as
  `Idempotency-Key`, and render the scanner states of [`DESIGN.md`](./DESIGN.md#8-domain-state-models-that-must-stay-visually-distinct). Business rejections
  (4xx) surface to the operator; network failures stay "Saved on this
  device" and never look done.
- **Native controls where the platform mandates them**: Apple Wallet uses the
  system `PKAddPassButton` (never custom artwork, per Apple's guidelines);
  Google Wallet uses Google's official artwork in hackOS's language (#2003);
  destructive actions (delete message, sign out) use native confirmation
  alerts; lists use native section/grouped styling.
- **Navigation actions follow native chrome.** On iOS with native glass, route
  close/back actions use toolbar symbols, including title-less screens. A
  transparent header can own the controls without adding a visible top bar.
  Let the native scroll inset clear that toolbar once; do not add a second
  floating-button row. Floating controls remain for camera/modal surfaces and
  the platform fallback, aligned within their own safe-area coordinate space.
- A title and the rows under it start on one line at every window size, and the
  screen reader finds one heading for the page. A page with no Back has its title in
  the row of the buttons, where it stays; a pushed page has it large under the bar.
  A title that does not fit beside its buttons goes under them, never cut or shrunk.
  It is `PageTitle`, never a text of a screen's own
  ([`ui.md`](./mobile/ui.md#page-titles)).
- Touch and layout: primary targets ≥ 44 pt; safe-area insets respected for
  fixed actions and scanner feedback; critical scan actions never depend on
  small overflow menus.
- **Android chrome is not iOS chrome, and the code has to say so.**
  `headerTransparent` and `contentInsetAdjustmentBehavior`
  are iOS-only: on Android they leave a floating header over unshifted content.
  Gate those options on `process.env.EXPO_OS === "ios"` and let Android keep its
  opaque compact app bar, or pad the scroll content by the full header height
  yourself. `glassSheetOptions` already does it for every sheet. Header-less Android tab screens draw edge-to-edge under a
  transparent status bar, so they need `AndroidStatusBarScrim` (`native-ui`) to
  keep scrolled rows from sliding behind the clock. Person and company profiles
  are the exception: their tinted hero runs to the top edge and content scrolls
  under the status bar with no band, as on iOS. A page under the opaque bar takes
  the bar's color: a wash that starts below it reads as a band.
- **A text cut with `numberOfLines` is selectable only on iOS** (H28, #1997).
  Android draws a selectable text no ellipsis: it shows the top half of the line
  it should cut. Such a text takes `selectable={SELECTABLE_WHEN_CUT}`
  (`lib/selectable-text.ts`), or `expanded || SELECTABLE_WHEN_CUT` when it can
  also be whole.
- **A dark full-screen surface asks for light bars** (H55, #1948, #1997). An
  Android `Modal` copies the page's, so in light mode the clock was black on the
  activity creator, and Android's three buttons were dark grey on every wash.
  `ImmersiveHeader` asks for every form card; a new black or washed page or
  `Modal` renders `<DarkPageBars />` inside, never a `StatusBar` alone. A mounted
  `StatusBar` reaches Android only after the page's first renders settle, so a
  page that opens over a surface of the other tone also calls
  `StatusBar.setStyle` in a layout effect (`ProfilePage`, #2067). `SystemBars`
  in the root layout keeps both bars on the appearance for every other route.
- **A creator is a route on iOS and a `Modal` on Android** (H19, #1948). Opening
  what it created replaces the route on iOS and pushes on Android, where
  `router.replace` would take the tabs away and Back would leave the app.
- **One Android header look.** Every Android bar leads with the 44pt glass
  back circle and a bold 22pt title on the page color, with no Material arrow
  or elevation: `nativeStackScreenOptions` gives native bars this through
  `AndroidStackBack` (so a screen that needs the default back passes
  `nativeStackScreenOptions.headerLeft`, never `headerLeft: undefined`, and
  keeps `headerBackVisible` iOS-only), and the drawn headers use
  `LegacyBackButton` / `AndroidDetailHeader`. Bar icon actions sit in the same
  glass circle (`GlassIconButton`), never bare.
  A page that draws its own title takes `transparentDetailHeaderOptions`, whose
  bar shows none.
- **Sheets, menus, alerts, switches, spinners and pickers are drawn Apple-style
  on Android, one shared implementation each** (H55, H59). Use `SheetModal`
  (`app-sheet.tsx`: scrim, 22 pt top corners, grabber, top edge below the status
  bar; `pageSheet` on iOS) instead of `Modal presentationStyle="pageSheet"`, so
  sheet content never adds the status-bar inset. Use `MenuView` from
  `app-menu.tsx` (UIKit menu on iOS, `MenuPopover` on Android) instead of
  `@expo/ui/community/menu`: its `accessibilityLabel` is the button's name on iOS,
  where the trigger's own label is never read. Use `alert()` from `lib/alert.ts` for every dialog
  (with as many buttons as it needs) and `chooseAction` for a list of actions, never the system's
  `Alert` or `ActionSheetIOS` (`test/system-alerts.test.ts`), `AppSwitch`, `AppActivityIndicator`,
  `usePullRefresh`, `DateTimeField` (wheel sheet on Android) and never
  `ToastAndroid`, `elevation`, `android_ripple` or `@expo/ui/jetpack-compose`.
  Text-cursor and selection colors come from the Android theme
  (`plugins/withAndroidAppleTheme.js`, needs a native rebuild).
- **Android draws a text at the width it was measured** (H55, #1948). From
  Android 15 the system breaks lines by the ink of the letters and React Native
  measures by their advance, so a short text could lose its last word.
  `plugins/withAndroidTextWidth.js` makes both use the advance. Never give a
  text extra room to work around a missing word. What stands beside a text on its
  line takes whole pixels (`PixelRatio.roundToNearestPixel`, as `StatusNotice` does):
  beside half a pixel, a text that just fits was measured on two lines and drawn on
  one, above the middle of its box (#2004).
- Mobile authentication (H4) shares the activity editor's language: the dark
  wash (white content in both appearances: a few shades lighter and bluer in
  light mode, the deep category wash in dark mode, as do the entry cover and the launch screen) with the app mark large
  and faint in a top corner. The wash stays still between the flow's screens:
  only the content slides, and the mark travels from the right corner (sign-in)
  to the left one (recovery). Recovery screens are also left
  by dragging their content to the right. The mark drifts very slowly while a
  screen is open (still under Reduce Motion). The event name is a leading title, one translucent
  card whose rows are the fields (leading symbol, placeholder as the name), a
  white capsule button, "Forgot password?" under it, and the account note at the
  bottom. A whole row focuses its field and nothing shifts with focus or typing.
  Fields are uncontrolled (AutoFill and suggested passwords own the text).
  Sign-in pairs `username`/`current-password` for the keychain; the form scrolls
  so the keyboard never covers the button. Submit stays enabled. Missing values
  are reported in their row and the first one is focused. A refusal shows the
  editor's `ErrorToast`, saying whether credentials, verification or the
  connection failed; wrong credentials also turn both field symbols red until
  typing. Each rejection shakes the card with an error haptic (no motion under
  Reduce Motion). Password reveal keeps a localized name and a 44-point target.
- The signed-out forms hang from the bottom over a footer of one height, so the
  button and the link under it ("Forgot password?", "Back to sign in") stay in
  place between screens.
- **Signing in opens the app (H4).** The button spins while the request runs.
  Once accepted the screen crossfades to the bare wash (the button never moves),
  where the app mark is drawn like a circuit while coming closer: the rim and tower as one line, then the inner
  tracks from the outside in, both sides at once, each ending in its node
  (`assets/images/iso-strokes.ts`). It flies past the edges while its hexagon
  opens as a window onto the first screen. The
  screen loads behind the cover, which waits for its data (6 s at most), so there
  is no loading state after the transition. The cover sits above modals, so a
  pending onboarding is what the window opens onto. Reduce Motion crossfades.
- **The launch screen is that cover at rest**: the white mark, 190 pt wide, on the
  wash's middle colour (`expo-splash-screen` in `app.json`).
- **Empty screens are drawn by Emilia.** `EmptyState` takes `art` when a whole screen or a whole list has
  nothing in it, and `ScreenState` draws her lost by default (`art="locked"` for no access). Never inside a
  card, a sheet or a picker: those keep the system symbol. The drawings are one ink on the page colour
  (`theme/art-fill.ts`, with a set of its own for pages with a wash), in `packages/shared/src/mascot-art.ts`:
  one set (`EMILIA_ART`) for the app and the web, so a situation is drawn the same in both; `/design-system`
  (Illustrations) says which kind each one takes. A new one goes there and reuses her body, wing and eyes: only
  what she holds or wears changes. Screens reach them through `lib/brand-artwork.ts`; with `BRAND_ARTWORK` set to `null`
  every screen falls back to its symbol.
- **Which empty state.** Never by hand (`test/empty-states.test.ts`):
  - `EmptyState`: there was never anything. The title names what is missing, without a full stop. A
    description only when it says how it gets filled, and `action` when the person can fill it:
    a label and what it does, always drawn as the same filled capsule.
  - `NoResultsState`: a search or a filter hides everything. Pass `onClear` when a filter is on; `inline`
    in a card, a sheet or a picker.
  - `ScreenState`: the page itself is missing or closed to this person. It always has a way out.
  - `PanePlaceholder`: the second pane before anything is chosen.
- **Her friends are the example companies.** The crab, the scallop and the shrimp dressed for business
  (`SAMPLE_LOGOS`, in the same file and on the same page of `/design-system`) are the logos of made-up companies, as in
  the last step of the Contacts tutorial. A real company without a logo keeps the building.
- **She also stands outside empty screens**, always one per page: over My queue, for the most urgent turn; on an own
  project once it is submitted or wins, never on a draft; over the example of each tutorial step; on
  "check your email" and every screen that holds the whole app: `key` while the session is checked, `unplugged`
  when it cannot be recovered or the app breaks (`components/app-error-screen.tsx`), `build` during
  maintenance, `goodbye` while an account is being deleted; and in the second pane of a tablet before anything is chosen. The onboarding
  goes without her.
- **Her drawings move** (`components/mascot-part.tsx`). A part marked with a class in `mascot-art.ts` plays its
  motion from `packages/shared/src/mascot-motion.ts` when the drawing appears and then rests as drawn; the key
  keeps turning while the session is checked, and her open eyes blink every few seconds. With Reduce Motion nothing
  moves. The web plays the same motions as keyframes in `styles/drawings.css`, and `mascot-motion.test.ts` there fails when
  the two differ. `EMILIA_BOX` is what the app cuts a drawing to: `e2e/browser/empty-art-bounds.spec.ts` checks that
  every drawing stays inside it, also while it moves. A nested `<svg>` crops part of a drawing; `EmptyArt` turns it
  into a clip path, because the native renderers ignore its place and shift whatever is drawn after it.
- **An empty state with `art` centres itself** in the space left under what comes before it, so its parent
  never centres it or adds padding to move it.
- **Update required** uses the sign-in backdrop, drifting mark included: Emilia
  with an inked thought cloud full of question marks (still under Reduce Motion),
  and one button.
- **Onboarding is not a card to dismiss.** It takes the full screen, with no
  swipe, close button or Android back; only its own actions ("Later" included)
  leave it.
  It wears the activity editor's surfaces:
  a vivid category wash in both appearances (changing with the step) with its
  symbol large and faint, translucent cards and white text. Docked at the bottom:
  the ways out as quiet links, "Remind me later" always the last of them, then a
  round back button where there is somewhere to go back to and "Continue", which
  fills the row. The symbol drifts like the signed-out mark.
  Rejected answers use `ErrorToast`. Answering "No restrictions"
  removes the food options. It only scrolls when the step does not fit. A step that explains itself has
  at most three points of one short sentence each and no paragraph under them: the full notice
  belongs where the person confirms.
- **An Account page that edits an onboarding answer wears its step** (`WashPage`): the same
  category wash, faint drifting symbol and white large title on the page, with Back alone in a
  clear bar. RSVPs and Notifications (with its subpages) do; a choice among a type's channels is
  a native multi-select menu at the row's end, labelled with what is on.
- **Mobile charts are ink, not a palette** (`components/stat-charts.tsx`, H27). `ColumnChart`
  draws one column per time bucket in the tertiary ink, the busiest in the full label ink, over
  a separator baseline, with the first and last bucket named under it and no axis. `ShareBar`
  draws parts of a whole as nested capsules on a separator track, the last part solid. Both read
  `useInk()`, so they work on a wash and on the plain page alike. A chart is one image to
  VoiceOver/TalkBack whose label states its exact values; a share bar is hidden because its row
  already says the numbers. Headline numbers come before any chart.
- **The web onboarding takes that composition and keeps the web's look**
  (`components/journey/`, `styles/journey.css`): one question per
  screen, the large drifting symbol, progress segments and the docked actions come
  from mobile; canvas, cards, fields and buttons are the web's own in both themes.
  It speaks for the event, so its header carries the edition lockup
  (`EventLockup`, `BRAND_EVENT_LOCKUP`) instead of the hackOS wordmark, alone:
  no control sits beside it. A step's dock is its quiet ways out (Skip, Remind me
  later, by step policy) at the leading edge, then Back and one primary at the
  trailing edge, disabled until the step can be finished; declines are
  single-choice cards answered with Continue, never extra footer links. The
  overview has a quiet "Finish later" beside Start.
  Each step tints the canvas flat with its `--schedule-*` category, which also
  colours the symbol, the progress and the icons that explain a step; no gradient,
  white-on-colour text or control variants. From 64rem the lockup, title,
  progress and lead take a left column and the step the right one; below that it is
  one column. The stage owns Back and the ways out, so they sit in the same place
  even while a step loads or fails; a step supplies only its primary. In a window under 30rem high the dock scrolls with the content.
- **The networking profile is a full screen like the activity editor**, on the
  same wash: sharing is a glass panel docked at the bottom as wide as the cards ("More info" opens the notice on
  a glass card and turning it on confirms it); "Preview", at the header's trailing end (`FormCard`'s `action`), opens the pending card in the same screen a scan opens,
  translucent cards, white
  text and actions (the accent blue does not read on it) and the drifting
  symbol. The system appearance is never overridden: a washed screen paints
  itself through `InkContext` (`BACKDROP_INK`), and native controls that take
  a scheme (keyboard, date picker, switch track) read `ink.scheme`, as do the
  date chips and the switch that Android draws. A neutral sheet opened from a
  wash goes back to `PAGE_INK`. Every text
  field is `InkTextInput` (`components/ink-text-input.tsx`), which takes the
  keyboard, placeholder and cursor from the ink; a plain `TextInput` fails
  `test/keyboard-fields.test.ts`. On a wash its multiline cursor is one step off
  white, because iOS drops the color of a reused field when both are equal. On iOS it always states
  a line height, or a reused field keeps the last one's and its text sits low (#1977). With `autoFocus`
  it also asks Android for the keyboard until it is up: a `Modal` gives the
  cursor to its field before its window can take input, and that first request
  is lost.
- **Fields without a label (H55).** A profile edited in place draws no label over a value
  (`ProfileFieldRow` in `profile-parts`). Empty, the field asks for the value beside a plus,
  never with an example, which reads as an answer. Written, it is the value with a small dim pencil after it, and in a row its icon.
  The name stays for screen readers. Ordinary forms keep their labels.
- **A form scrolls in `KeyboardScrollView`** (`components/keyboard-scroll-view.tsx`).
  iOS insets the content by itself; on Android the scroll view shrinks by what the
  keyboard covers, so the focused field stays in sight. A page that also
  lifts a docked button or a toolbar (`WashPage`, the onboarding, the activity's
  description) uses `KeyboardRoomView` (`components/keyboard-room-view.tsx`),
  which moves in step with the keyboard. On iOS never use
  `KeyboardAvoidingView`: it relies on `LayoutAnimation`, which does not run in
  this app, so the page jumps before the keyboard arrives. A surface that makes room
  by itself provides `KeyboardRoomContext`, so the form inside it does not make
  room a second time and jump. `fadingEdgeLength` keeps the focused field off
  the keyboard's edge.
- Password recovery follows the same composition and error handling. Session restoration uses a neutral surface for the first 500 ms and
  only presents a progress announcement when the operation is genuinely slow,
  preventing transient content and VoiceOver noise during normal launches.
- A successfully authenticated account without role-derived mobile/event
  access is signed out and receives one native modal alert with a clear
  dismissal action. This access boundary must not be represented only as
  transient inline copy.
- Notifications render in the foreground too (Expo's default suppresses
  them); a tapped queue notification navigates to the queue tab.
- Copy comes from `lib/i18n.tsx` (react-i18next), reading
  `packages/shared/locales/{en,es,gl}/mobile.json` plus the shared
  `common.json` subset — intentionally smaller than web's resource file,
  same `check-copy` enforcement.
- Capability changes apply without reinstall: tabs recompute from a shared
  `/api/me` fetch that refetches on app foreground (H55).

## Accessibility (mobile)

Cross-surface rules: [`DESIGN.md` §9](./DESIGN.md#9-accessibility). Text follows
Dynamic Type at every size, including AX1-AX5: content text wraps and its
container grows (no fixed heights or truncation around it). Primary row labels
and choices release single-line limits when `isAccessibilityTextSize(fontScale)`;
secondary metadata may remain one line. Only fixed chrome (the tab bar, React
Native titles inside native navigation-bar items, overlays on the live camera)
uses the shared cap in `theme/dynamic-type.ts`, and capped single-line labels
shrink to fit rather than truncate. React Native measures a capped and an
uncapped text with the same words and style only once, so our patch of its `Text`
tells them apart (#1929); set the cap on the outer `Text`, never on a nested one.
A label drawn by one of our Swift modules wraps and follows the text size by
itself (`test/native-labels.test.ts`). Side-by-side label/value rows (`InfoRow`)
stack the value under its label at accessibility sizes, and at any size when the
value does not fit beside it.

A name never shares its line with something that keeps its own width at those
sizes: `TitleLine` puts the pill, time, value or button under the name, which
otherwise broke inside its words (#1914). A Schedule card also moves its icon,
bell and times above the name and takes the place of its time column. Two short
texts side by side use `flexWrap`.

Every title (`type.title3` and larger) sets `dynamicTypeRamp`, so iOS grows it
as its own titles: 1.8 times for a large title at AX5. Without it React Native
applies the body's 3.6 times, and one word no longer fits a phone. A title that is
written is a `TitleInput` (`title-input`), which holds the ramp.

**A fade written for Reduce Motion sets `ReduceMotion.Never`.** Reanimated skips
every animation while the setting is on, so without it the fade that replaces a
movement is a hard cut and a flash never shows. `test/reduced-motion-fades.test.ts`
fails on a `reduceMotion ? … : …` that forgets it. Never set it on a movement.

`pnpm check:text-rows` fails on a hand-written row that squeezes its text and on
a title without its ramp.

A screen without a scroll view of its own lays out its content in `FixedLayout`
(`components/fixed-layout.tsx`), which scrolls at accessibility sizes: that text
fits no window, and an action below the edge could not be reached (#1906). In a
dialog only the text scrolls and the buttons stay in view.

## Editors that rise over a screen (H48, H59)

- **Group, don't list.** A form shows what every entry needs (title, time, place,
  description) and one row per concern for the rest (type, audience, publishing,
  attendance, people, staff information). A row opens its own sheet or screen and
  says what is chosen.
- **What a toggle reveals stays with it**, in the same card, directly under the
  control that caused it.
- **Long lists and writing get a whole screen**, with the grabber and a down
  chevron (the back control turned), never a back arrow.
- **Chosen entities** (`entity-picker.tsx`): add, and reorder where order means
  something, sit beside the heading; reorder mode shows trailing drag handles and
  a check. Swipe a row to remove it. Rows animate in, out and into place.
- **Delete** is quiet red text at the end of the form, with a native
  confirmation. After deleting, the screen of what was deleted closes too.
- **Failed actions** (save, send, delete, join) use `showError` /
  `showFailure` (`lib/error-toast.ts`), drawn by `ErrorToastHost`. The pill is
  Liquid Glass tinted `destructiveGlassTint` (opaque red where glass is
  unavailable), drops in from above the screen to under the header buttons and never over them, always at full opacity
  (a fade around Liquid Glass erases the pill and leaves loose text), is
  announced, and can be tapped or swiped up away (a native pan, so a scroll view
  under it never takes the gesture). It leaves after 5 s, or 8 s when it offers
  Retry, which only transient failures do. Load failures stay inline.
- **A rejected save** leaves nothing behind but the toast. This is the one
  exception to "a toast is never the only channel": the form keeps what was
  typed and Save is still there. Reduce Motion skips the entrance.
- **Markdown** keeps space above a heading that follows text, in the editor too,
  and links over a dark backdrop are underlined in the label color. An activity's
  description is always Markdown: `MarkdownText` on its detail, its `compact` form
  inside a card, `plainText` for the system calendar.

## Texts in several languages (H50)

A field stored per language shows `LanguageMenu`: the code of the language being
written and, while one is missing, a dot. The menu names the missing languages,
translates everything and moves a misfiled text. Every field of the form shows
the same menu, because the language belongs to the whole form, and its label for
VoiceOver starts with the field. After an edit, a sparkle button appears beside
the menu of that field. After saving, `useSavedTranslationReview` offers what is
missing ([Translations](./translations.md#where-it-appears)).

## Activity fields (H48, H59)

In the mobile editor, top to bottom:

| Field | Decision |
| --- | --- |
| Title | Large, multiline, first. Its language menu works as described below. |
| Starts, ends | One timeline card, one picker open at a time. Moving the start carries the end, keeping the duration. An end on the same day shows only its time. |
| Location, description | One card. The location has its language menu at the end of the row; the description row previews plain text and opens a full-screen Markdown editor, with the menu in its bar. |
| Type | Native menu. It colors the editor's backdrop. Meals always require scanning, so their switch is on and disabled. |
| Audience | Publicly visible roles, several allowed. None chosen reads "Everyone"; there is no separate everyone option. A list that fails to load says so in the sheet, with Retry. It does not restrict scanning. |
| Publishing | Draft, Scheduled or Shown. The "Publish at" date sits under Scheduled. The Live Activity switch lives here. |
| Attendance | QR scan and RSVP. The roles asked to RSVP appear in the same card under its switch, and RSVP cannot be saved without one. |
| Speakers and companies | One screen. Their order is the display order, so both can be reordered. Without companies the row is just "Speakers"; a list that fails to load says so, with Retry. |
| Staff information | Coordinators, contact note and internal notes, grouped away from the public fields. Internal notes are staff only; coordinators and the contact note also reach sponsors on activities for their role. A coordinator without an account is added by name. |
| Delete | Only on an existing activity. |

Every option row shows its current value, with "and N more" for lists, so the
form can be reviewed without opening anything.

## Wallet pass (H28)

- **It comes out of its button.** A card grows from the control that was pressed
  to the whole display and folds back into it. Closing is timed, not sprung, so
  nothing lingers on the button, and the card is clear by the time it arrives.
- **Pull down to close**, as in any iOS zoom: the screen follows the finger and
  shrinks; a long pull or a flick closes it, anything less returns. Surfaces that
  scroll or pull to refresh keep their own gesture instead.
- **A code to be scanned gets a stage**: dark in both appearances (`colors.stage*`)
  with a white card (`radius.pass`), a large code with rounded modules around the
  app mark, and the holder's name, which wraps and never shrinks. The holder's role
  (a dark glass `RolePill` with its symbol) and the close control are top-right (top-left beside a left side column), the
  Ticket/Badge segmented control above the card and the
  platform's wallet button below. Add no action that the screen is not for.
- **Nothing moves between passes.** Lines and areas one pass lacks keep their
  height. The card does not scroll or bounce unless large text needs it, and the
  slide between passes never plays on opening.
- **The code draws itself** from the center outwards, about 0.6 s, with error
  correction H so the mark cannot make it unreadable.
- **Liquid glass never sits under a parent whose opacity animates** (it stops
  rendering). Keep glass controls outside the fading layer and bring them in by
  scale.
- Reduce Motion fades the screen in and out and shows the code whole.
- **The stage carries its ink.** `RevealOverlay` with `dark` gives its content
  `BACKDROP_INK`, so an offline or failure notice reads on it in both appearances.
- An accepted spot that waits for an answer by email or web does not take the pass
  off the stage (H15).
- Account beside a navigation rail follows Contacts: trailing Ticket action, matching canvas and no root back button (H55). Profile avatars collapse within the page when the camera island is lateral rather than in the top band (#935).

## Live Activities on iOS (#966)

All five kinds share one visual grammar, following [Apple's Live Activities
HIG](https://developer.apple.com/design/human-interface-guidelines/live-activities):

- Lock Screen: 14 pt system margins, 10 pt between rows; icon + title and
  optional state on the first row, secondary context leading and the primary
  metric trailing on the second, then full-width progress. Scan sits beside
  secondary context in the second row.
- Expanded island: leading identity (or queue position, matching compact),
  trailing primary metric; the bottom region contains title, context and
  finally progress. Staff/desk put the circular Scan action in the leading
  top slot to stay inside the expanded height budget (4 pt row gaps and bottom
  inset); other
  kinds use 8 pt row gaps and bottom inset. Keep controls clear of the curved
  corners. Leading and trailing sit beside the TrueDepth camera: their
  content must shrink to the region the system gives it (never `fixedSize`),
  or it grows into the sensor housing; a ratio too wide for it shows only the
  count. A room or a name never goes there, because shrinking still cuts it: it
  takes the full width of the bottom region, on a second line if needed (#1885),
  with the 4 pt bottom inset. Preserve the relative placement of changing values
  across compact, expanded and Lock Screen presentations.
- System typography: 17 pt semibold Lock Screen titles, 15 pt semibold
  expanded titles, 28 pt primary metrics, 17 pt secondary values, 12 pt medium
  captions and 13 pt medium context. Timer width fitting may reduce the hero
  size; names truncate before primary values. Submitted deadlines demote the
  remaining timer and promote the completed state.
- Minimal island: a recognizable 20 pt category or phase symbol; live activity
  adds a dot, and operational progress keeps its ring. Multi-unit countdowns
  belong in compact trailing, expanded and Lock Screen presentations.
- Icons are bare SF Symbols: 17 pt in Lock Screen headers, 24 pt in expanded
  identity slots, 15 pt compact. No nested icon containers or decorative badges.
- Scan is the only explicit action on staff/desk surfaces: a 44 pt circle
  with a 20 pt NFC symbol and a localized accessibility label. Place it leading
  beside secondary context on the Lock Screen and in the expanded leading slot;
  progress always occupies its own full-width row. The opaque blue fill is
  `#0066CC`, reduced to neutral `#3A3A3C` in Always-On.
- Countdowns use `2h 34m` / `34m` normally; only the last five minutes show
  seconds (`4m 59s`, then `48s` below a minute) on every countdown surface, including small.
  Always-On removes the seconds field and its spacing, leaving `4m` or `<1m` below a minute;
  waking restores seconds. Never render a seconds placeholder.
- The submission window's elapsed bar remains visible after submission.
- Keep semantic color, dynamic light/dark Lock Screen accents and reduced
  luminance handling. Color never replaces a state label or symbol. Continuous
  progress bars share a treatment; the queue retains its meaningful stage track.
- Watch (`.small` family, `bannerSmall`): glyph + title in secondary, one 26 pt
  hero, at most one 13 pt status line; the accent tints the glyph only and
  disappears in Always-On. Red is for urgency, once per surface and never on a
  countdown or progress bar (closing deadline: the "Not submitted" status).
- Height follows content: upcoming sessions do not reserve space for absent
  progress or actions. Do not make every kind equally tall or add filler copy.

The small scale here is specific to system Live Activity surfaces; do not apply
web heading fonts or page/container tokens to the Dynamic Island. Runtime layouts
must remain self-contained inside each serialized `'widget'` function; see
[`mobile.md`](./mobile/live-activities.md) for rendering
constraints and [`live-activities.md`](./live-activities.md#design-rationale-apple-hig)
for per-kind content.
