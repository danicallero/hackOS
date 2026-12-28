# hackOS design: mobile

What is specific to the interface of the iPhone, iPad and Android app: which component does each job,
tokens, page and form rules, and the surfaces only mobile has. The rules shared with the web and the
TV are in [`design/README.md`](./README.md) and in `/design-system`. How the pieces are built, and the
platform traps behind them, are in [`mobile/ui.md`](../mobile/ui.md).

| Section | Covers |
| --- | --- |
| [Component contract](#component-contract) | Which shared component does which job |
| [Tokens and layout rules](#tokens-and-layout-rules) | Tokens, widths, colour, contrast |
| [Pages](#pages) | Content pages, washes, titles, bars, tabs |
| [Forms and sheets](#forms-and-sheets) | Form card, sheet header, fields, saving |
| [Controls and rows](#controls-and-rows) | Buttons, rows, press feedback, search |
| [Empty states and Emilia](#empty-states-and-emilia) | Which empty state, and her drawings |
| [Sign-in and onboarding](#sign-in-and-onboarding) | The signed-out screens and the first visit |
| [Android](#android) | What Android draws in place of iOS's own controls |
| [Accessibility](#accessibility-mobile) | Text size, Reduce Motion, screen readers |
| [Activity editor](#activity-fields-h48-h59) | Its fields and decisions |
| [Wallet pass](#wallet-pass-h28), [Live Activities](#live-activities-on-ios-966) | Their own rules |

## Component contract

One component per job, from `apps/mobile/components`. Search before adding one, move every caller to
it and delete the parallel copy (R044).

| Job | Use |
| --- | --- |
| Text | `AppText` |
| Settings groups and rows | `Section`, `GroupTitle`, `ToggleRow`, `InfoRow`, `MenuRow`, `Separator`, `RowIcon`, `SectionFooter` (`native-ui`) |
| A choice in a list | `CheckRow` (`check-row`) |
| A text field | `FieldRow` with `FieldInput` (`native-ui`); `TitleInput` for a title being written; `InkTextInput` elsewhere |
| A name with a pill, time or button beside it | `TitleLine` (`title-line`) |
| A page and its title | `TitledPage`, `PageTitle`, `usePageTitle`, `PageBarTitle` |
| The page of a company, challenge, project or activity | `DetailPage`, `DetailHeading`, `DetailBar`, `DetailSkeleton` |
| Sections and rows of a content page | `SectionTitle`, `PageSection`, `RowList`, `PageRow`; `ProfileRows` and `ProfileRow` for people and companies; `ChallengeRow` |
| A list beside what it opens | `TwoPane`, `useTwoPane` |
| A card, a figure | `Section`; `StatTile` in `StatTiles` |
| Buttons | `ActionButton`, `AuthLink` for a quiet link under one, `ActionTile` in `ActionTiles`, `SwipeActionRow` |
| Round icon buttons | `GlassIconButton`, `FloatingGlassButton` for a corner, `LegacyBackButton` for Back, `GlassCircle` for a menu's trigger, `IconButton` inside an existing surface |
| Buttons of a header | `HeaderActions` |
| Glass, symbols, edges | `GlassView`, `SymbolView`, `TopEdgeBlur`, `ScrollEdge`, `SideBleed`, `useScrollBleed` |
| Sheets and forms | `ModalSheet`, `TitledGlassSheet`, `NativeFormSheet`, `FormCard`, `RisingFormCard`, `FormModalShell`, `WashPage`, `NfcReadCard` |
| Menus, filters, segments | `MenuView` (`app-menu`), `FilterMenu`, `SegmentedControl` |
| Pickers | `EntityPicker`, `PickerSheet`, `DateTimeField` |
| Platform controls | `AppSwitch`, `AppActivityIndicator`, `usePullRefresh`, `alert()` and `chooseAction` (`lib/alert.ts`) |
| Loading, empty, failed | `SkeletonGroup`, `RequestFeedback`, `EmptyState`, `NoResultsState`, `ScreenState`, `PanePlaceholder`, `ListFooter`, `OfflineNotice`, `ErrorNotice`, `InfoNotice` |
| A failed action | `showError`, `showFailure` |
| A status | `StatusPill`; `QueueStatus` for a queue stage; `QueueCalledBanner` for a called team |
| A person | `PersonAvatar`; several overlapping, `AvatarStack`; the role, `RolePill` |
| A company | `Logo`, never a face or initials; several, `CompanyStack`; an example company, `sampleLogo` |
| A picture with the kind of thing it announces | `KindBadged` |
| Overlapping tiles | `OverlapStack`, which cuts the gap out of each tile; never a ring in the page's colour |
| Charts | `ColumnChart`, `ShareBar` |

- A pill or badge marks an exception: something that needs attention or action. The expected state is
  plain text or nothing. The holder's role on the [Wallet pass](#wallet-pass-h28) is the one exception.
- Error text comes from `apiErrorCopy`, never from an exception's `message`. Only failures that a retry
  can fix offer Retry (R038).

## Tokens and layout rules

`apps/mobile/theme` is the only source of visual values, imported from `@/theme`. A screen never writes
a hex colour, a font size or a radius. `pnpm check:mobile-tokens` counts raw values by file against
`scripts/mobile-token-baseline.json` and fails when a count grows; font sizes, line heights and spacing
allow none. After migrating a file, record it with `node scripts/check-mobile-tokens.mjs --update`.

| Token | Values | Use |
| --- | --- | --- |
| `space` | `hair` 2, `xxs` 4, `xs` 6, `sm` 8, `row` 10, `md` 12, `lg` 16, `xl` 20, `xxl` 24, `xxxl` 32 | Spacing |
| `radius.control` | 12 | Fields and glass controls |
| `radius.container` | 24 | Cards, grouped sections, banners, floating menus |
| `radius.sheet` | 22 | Modals |
| `radius.screen` | 48 | Top corners of a card that covers the screen |
| `radius.pass` | 40 | The card that holds a code |
| `radius.chip` | 10 | A segment inside a padded track |
| `radius.full` | capsule | Buttons and badges |
| `type` | `largeTitle` 34, `title` 28, `title2` 22, `title3` 20, `headline` 17, `body` 17, `callout` 16, `subhead` 15, `compact` 14, `footnote` 13, `caption` 12 | Apple's text styles. Weight is part of the style and stops at 700 |
| `motion` | 150, 250, 400 ms; `spring`, `springSoft` | `spring` for press and toggle, `springSoft` for sheets, banners and sections |
| `pressed`, `pointer` | Opacity, scale, focus ring | Pressed, disabled, hover, keyboard focus |
| `zIndex` | `raised` to `viewerControl` | Named roles, compared only inside one stacking context |
| `MIN_TARGET`, `ROW_MIN_HEIGHT`, `CONTROL_INSET` | 44, 52, 20 | Touch target, settings row, round control in a sheet's corner |
| `SCREEN_GUTTER` | 16, 24, 32 | Side margin on compact, medium and expanded windows |

Radii always go with `borderCurve: "continuous"`. A circle keeps half its own side. A line is
`StyleSheet.hairlineWidth`, never `0.5`, which is not a whole pixel on a 3x screen.

### Width

Layouts depend on the window the app has now, never on a model or a fold: compact below 600 dp, medium
below 840 dp, expanded from there. Reading content is at most 720 dp wide, or 960 on expanded windows;
the navigator and the backdrops use the full window. A page of one column is centred, and a page with
panes keeps its list at the leading edge. A foldable resizes in the middle of a task, so nothing may
remount or reset on a resize. Details: [adaptive.md](../mobile/adaptive.md).

### Colour

- `theme/colors.ts` holds the palette: UIKit semantic colours on iOS, the same palette as fixed light and
  dark pairs on Android. No Material You and no ripple.
- `secondaryLabel` is for supporting text, `placeholder` for the text of an empty field, `tertiaryLabel`
  only for disabled content and the chevron of a row. A symbol that says something takes `secondaryLabel`.
- State text on the plain page is `successText`, `warningText`, `destructiveText` or `interactiveText`,
  and its symbol shares the colour. On a tinted `…Surface` it is the matching `on…Surface`. The base tones
  (`success`, `accent`) are for marks and fills: as text they stop at 2 to 4:1.
- A white symbol on a colour takes a `…Fill` token (`RowIcon`, `KindBadged`).
- What stands in for a logo takes `onLogoPlate`, because the plate stays white in dark mode.
- A `colors.*` value is never read while a file loads (a constant, a module-level `StyleSheet.create`):
  Android resolves it when it is read. A `useMemo` that reads one depends on the scheme, and a `memo`
  component calls `useColorScheme`.

### On a wash (#2005)

A wash is the page's colour behind its content: the category, the photo or the logo.

- Text, icons, actions and notices take their colour from `useInk()`. `DetailPage`, `WashInk` and
  `HelpInk` provide it. The page's own blue, red and greys sink into the colour.
- A card is `colors.washCard`, with the `wash*` greys for its text.
- Under white text, every hue is darkened to one luminance (`WHITE_TEXT_LUMINANCE` in
  `components/activity-hero.tsx`), so a new category needs no tuning.
- The system appearance is never overridden. Native controls that take a scheme read `ink.scheme`, and a
  neutral sheet opened from a wash goes back to `PAGE_INK`.

### Contrast

Text needs 4.5:1 with what is behind it; symbols, and text from 24 pt (19 pt bold), need 3:1
([WCAG 2.2](https://www.w3.org/TR/WCAG22/#contrast-minimum)). Disabled controls, logos and the chevron
are exempt, and iOS keeps Apple's own greys (#1948).

`test/ui/component-contrast.test.ts` pairs every text and symbol with its fill and measures both platforms
in light and dark. It cannot follow a colour that arrives from a prop or a function, so it counts those by
file and a new one fails until someone looks at it. A new `…Surface` or `…Fill` goes in the list of
`fixed-colors-contrast.test.ts`. In a component, the names `ink` and `page` mean the app's ink only.

## Pages

- **One line.** A title and the rows under it start on the same line at every window size, and a screen
  reader finds one heading. A page with no Back has its title in the row of the buttons; a pushed page has
  it large under the bar. A title that does not fit beside its buttons goes under them, never cut or
  shrunk ([page titles](../mobile/ui.md#page-titles)).
- **Content pages are flat (H55).** An activity, a person or a company has no cards, coloured tiles,
  placeholder icons, date blocks or timelines: a faint wash, one heading (`SectionTitle`), one list
  (`PageSection`) and one row (`PageRow`). What belongs to a row is a compact row under it, never a pill.
  The timeline is only for the agenda. The web mirrors it with `components/common/page-section.tsx`.
- **A person's page** titles its sections in `title2` over a hairline and uses a stronger wash
  (`ProminentSectionsProvider`, `ImageBackdrop strong`), because a long profile reads as chapters (#935).
- **A long list inside a page** shows three entries and opens the rest in a glass sheet. A list that is a
  page loads the next rows when its end is reached (`useInfiniteList`, `ListFooter`), with no "Load more".
- **iOS blur is one soft edge (H55).** Where content scrolls under controls or a title the app draws, use
  `TopEdgeBlur`: a light blur that fades downwards, with the controls drawn above it. No slab, hairline,
  solid fill or hard cut, and no native bar added to get a background. If its reach is wrong, change its
  height. Under a title the edge is `painted` with the page's own wash, so nothing shows through the
  words ([detail bar titles](../mobile/ui.md#detail-bar-titles)).
- **A pinned action floats.** Actions at the bottom of a wash page go in `FloatingDock`, with no panel: the
  content scrolls behind and pads its end by `dockClearance(height)`. Never put them after the scroll view,
  which cuts the content in a straight line. `WashPage` takes it as `dock` and lifts it over the keyboard.
- **Every screen paints `colors.background`.** The navigator behind it is black.
- **Tabs.** Five destinations fit on a phone and six on a tablet; the rest go behind `Others`, a button
  that opens a native menu. Scanning is never behind it. Selecting the open section does nothing, and
  selecting another replaces it without adding to Back. Who sees which tab: [navigation](./navigation.md).
- **Charts are ink, not a palette (H27).** `ColumnChart` draws one column per bucket with the busiest in
  full ink, names the first and last bucket and has no axis. Headline numbers come before any chart. A
  chart is one image to a screen reader, with its exact values in the label; `ShareBar` is hidden from it
  because its row says the numbers.

## Forms and sheets

- **A form that fills the screen is `FormCard` (H55, #935):** a card that rises over the page that opened
  it, with X, a centred title and a checkmark. A form that saves itself has no checkmark. Its own route
  wraps it in `RisingFormCard`; one opened from a screen goes through `/form-screen`. Never a
  `fullScreenModal` or a header drawn by hand. The pickers it opens are glass sheets.
- **A sheet has one header:** close on the left, the title in the middle, one action on the right, fixed
  while the content scrolls. Open it with `ModalSheet`, or `TitledGlassSheet` when it rests at half height.
  `closes="cancel"` when closing drops what was typed; `done` when each choice applies as it is made.
- **A searchable list is a `PickerSheet`**, never a `ModalSheet` with a search field. On iOS it is a route
  and cannot be drawn over a `ModalSheet`, so what opens it is a page, `TitledGlassSheet` or
  `FormModalShell`.
- **Unsaved changes.** Leaving asks before discarding. A page's Save floats in the dock while there is
  something to save.
- **A field keeps its name.** `FieldRow` puts it above the value. A placeholder only says what to type. A
  profile edited in place (`ProfileFieldRow`) has no label: empty, it asks for the value beside a plus,
  never with an example, which reads as an answer. Screen readers still get the name.
- **Choosing several** is `CheckRow` with `role="checkbox"`, never a switch each. Views that grow with the
  data, such as a team's queues, are picked from a menu, never from tabs.

### Editors that rise over a screen (H48, H59)

- **Group.** The form shows what every entry needs, and one row per concern for the rest. A row opens its
  own sheet or screen and says what is chosen.
- What a toggle reveals stays in the same card, directly under it.
- Long lists and writing get a whole screen, with a down chevron.
- Chosen entities (`entity-picker.tsx`): add and reorder sit beside the heading, and a swipe removes a row.
- Delete is quiet red text at the end, with a confirmation. The screen of what was deleted closes too.
- **A rejected save** shows the toast and nothing else: the form keeps what was typed and Save is still
  there. This is the one exception to "a toast is never the only channel".
- An activity's description is Markdown everywhere: `MarkdownText` on its page, `compact` in a card,
  `plainText` in the system calendar.

### Texts in several languages (H50)

A field stored per language shows `LanguageMenu`: the code of the language being written and, while one is
missing, a dot. The menu names the missing languages, translates everything and moves a text written in
the wrong one. Every field shows the same menu, because the language belongs to the whole form. After an
edit, a sparkle button translates that field. After saving, `useSavedTranslationReview` offers what is
missing ([Translations](../features/translations.md#where-it-appears)).

## Controls and rows

- **Text buttons** are `ActionButton`, a capsule 50 pt high, or 44 with `size="compact"`.

  | Variant | Use |
  | --- | --- |
  | `filled` | The main action, once per page. In a list where every item asks for an answer, once per item |
  | `quiet` | What sits beside it |
  | `plain` | Inside a card, or under the main one |
  | `glass` | Only over content |

  `destructive` turns the label red. While `busy` it keeps its colour and spins; only a disabled button
  fades.
- **Round icon buttons** are `GlassIconButton`: 44 pt, with a 19 pt semibold symbol. On iOS 26 the system
  moves and lights the glass, and nothing of ours fades or scales it (R040). `prominent` is glass tinted
  with the accent, never a solid disc. `flat` is for a button inside the page's content.
- **Settings rows** share one shape: `space.lg` margins, 52 pt, the label in `body` and at most one line
  under it. `InfoRow` shows a value and, with `onPress`, is itself the control; `ToggleRow` is a switch;
  `MenuRow` picks one value from a menu. Do not put an icon tile on one row of a group whose other rows
  have none. A value that cannot change is plain text, never a disabled control.
- **Press feedback** is `PressableFeedback`: `row` for list cells, `opacity` for text and icons, `scale`
  for filled buttons and cards, `circle` for round buttons without real glass. Hover and keyboard focus
  come with it; a custom control uses `usePointerState()` and `focusRingStyle()`. A tap on something that
  is not a control, like a sheet's scrim, is `TapSurface`.
- **A pressed row's highlight keeps clear of its content.** The row has a side padding of its own or is
  `flush`: the highlight then reaches 12 pt into the margin. Never move the content in to make room.
- **A swipe is never the only way.** `SwipeActionRow` and `ScheduleSwipeRow` offer each action to screen
  readers too. An action gets a `caption` when its symbol does not say what it does.
- **Search.** On a page it is the header's round button (`headerSearchOptions`, or `search` in `TitledPage`
  and `WashPage`); in a sheet, a field always in view (`sheetSearchOptions`); otherwise `SearchField`.
  Never two on one screen.
- **A group of equal actions** under a title is `ActionTiles`, with at most one `primary`. They stack at
  accessibility text sizes so no word is cut.
- **A heading over a card** is the `title` of `Section`, or `GroupTitle` when a control sits beside it.
- **Long text** is `ExpandableText`, which clamps it and shows More.
- **Native where the platform asks for it.** Apple Wallet uses the system `PKAddPassButton` and Google
  Wallet its official artwork (#2003). Destructive actions ask with a native alert.

## Empty states and Emilia

| State | When |
| --- | --- |
| `EmptyState` | There was never anything. The title names what is missing. A description only when it says how it gets filled, and `action` when the person can fill it |
| `NoResultsState` | A search or a filter hides everything. `onClear` when a filter is on; `inline` in a card, sheet or picker |
| `ScreenState` | The page is missing or closed to this person. It always has a way out |
| `PanePlaceholder` | The second pane before anything is chosen |

- Emilia, the mascot, draws the empty state when a whole screen or list is empty (`art`). A card, a sheet
  or a picker keeps the system symbol. An `EmptyState` with `art` centres itself, so its parent adds no
  padding.
- App and web share one set (`packages/shared/src/mascot-art.ts`). `/design-system` (Illustrations) says
  which situation takes which drawing. A new one goes there and reuses her body, wing and eyes: only what
  she holds or wears changes.
- At most one per page outside empty screens: over My queue, on an own project once it is submitted or
  wins, over each tutorial example, on "check your email", in an empty second pane, and on the screens that
  hold the whole app (checking the session, an error, maintenance, removal, update). The onboarding goes
  without her.
- The crab, the scallop and the shrimp (`SAMPLE_LOGOS`) are the logos of example companies. A real company
  without a logo keeps the building.
- Drawings move when they appear and then rest, except her blinking eyes and the key while the session is
  checked (`mascot-motion.ts`). With Reduce Motion nothing moves. The web plays the same motions as
  keyframes, and a test fails when the two differ. A drawing stays inside `EMILIA_BOX` also while it moves.
- With `BRAND_ARTWORK` set to `null` every screen falls back to its symbol.

## Sign-in and onboarding

**Signed-out screens (H4)** are a dark wash with white content in both appearances and the app's mark large
and faint in a corner. The wash stays still between them and only the content slides. The forms hang from
the bottom, so the button and the link under it keep their place.

- One translucent card whose rows are the fields. A whole row focuses its field.
- Submit is always enabled. A missing value is reported in its row and the first one is focused.
- A refusal shows the toast, which says whether the credentials, the verification or the connection failed.
  Wrong credentials also turn the field symbols red until something is typed. The card shakes, with an
  error haptic and no motion under Reduce Motion.
- The fields are uncontrolled, because AutoFill and suggested passwords own the text. Sign-in pairs
  `username` and `current-password`.
- An account without event access is signed out with one native alert, never only an inline text.

**Signing in opens the app.** The screen fades to the bare wash, the mark is drawn while it comes closer and
its hexagon opens as a window onto the first screen. That screen loads behind the cover, which waits for it
at most 6 seconds. The cover is above modals, so a pending onboarding is what it opens onto. The launch
screen is the same cover at rest. Restoring a session shows a neutral surface for 500 ms and announces
progress only after that.

**Onboarding** takes the full screen and only its own actions leave it: no swipe, no close button, no
Android Back. Each step has its own wash and a large faint symbol. Docked at the bottom are the quiet ways
out, "Remind me later" always last, then Back and Continue. A step that explains itself has at most three
points of one short sentence each; the full notice belongs where the person confirms. An Account page that
edits an onboarding answer wears its step's wash (`WashPage`).

## Android

The app draws Apple's look on Android with one shared implementation of each control.

| Instead of | Use |
| --- | --- |
| `Modal` | `WindowModal`, `SheetModal` |
| `@expo/ui/community/menu` | `MenuView` from `app-menu` |
| `Alert`, `ActionSheetIOS`, `ToastAndroid` | `alert()`, `chooseAction`, `showError` |
| `Switch`, a spinner, `RefreshControl`, a date picker | `AppSwitch`, `AppActivityIndicator`, `usePullRefresh`, `DateTimeField` |
| `elevation`, `android_ripple`, `@expo/ui/jetpack-compose` | Nothing: they are Material |

- **One header look:** the 44 pt glass Back circle, a bold 22 pt title on the page's colour, no Material
  arrow, no elevation. Icon actions sit in the same glass circle.
- **Dark surfaces ask for light system bars** (#1948, #1997): a black or washed page, or a modal, renders
  `<DarkPageBars />`.
- A page under the opaque bar takes the bar's colour. A wash that starts below it reads as a band.
- A person's and a company's page run to the top edge, under the status bar, as on iOS. Other tab screens
  without a header need `AndroidStatusBarScrim`, so rows do not slide behind the clock.

Why each is needed, and the traps: [Android in ui.md](../mobile/ui.md#android).

## Accessibility (mobile)

Shared rules: [`design/README.md`](./README.md#accessibility).

- **Text follows Dynamic Type at every size, AX1 to AX5.** Text wraps and its container grows. Only fixed
  chrome (the tab bar, titles in a native bar, overlays on the live camera) uses the cap in
  `theme/dynamic-type.ts`, and shrinks to fit. Set the cap on the outer `Text`, never on a nested one
  (#1929).
- **Titles** from `type.title3` up set `dynamicTypeRamp`, so they grow as Apple's do. Without it a large
  title grows 3.6 times and one word no longer fits a phone.
- **A name shares its line with nothing of fixed width** at those sizes: `TitleLine` puts the pill, time or
  button under it (#1914). `InfoRow` stacks its value under the label. Two short texts use `flexWrap`.
- **A screen without a scroll view** uses `FixedLayout`, which scrolls at accessibility sizes (#1906). In a
  dialog only the text scrolls and the buttons stay in view.
- **Reduce Motion:** a movement becomes a short fade. That fade sets `ReduceMotion.Never`, because
  Reanimated skips every animation while the setting is on. Never set it on a movement.
- **Touch targets** are at least 44 pt. A smaller shape reaches it with `hitSlop`, never over a neighbour.

`pnpm check:text-rows` fails on a row that squeezes its text and on a title without its ramp.

## Activity fields (H48, H59)

The mobile editor, top to bottom. Each row shows its current value, with "and N more" for lists.

| Field | Decision |
| --- | --- |
| Title | Large, multiline, first |
| Starts, ends | One timeline card and one picker open at a time. Moving the start carries the end. An end on the same day shows only its time |
| Location, description | One card. The description opens a full-screen Markdown editor |
| Type | A native menu. It colours the editor. Meals always need scanning, so their switch is on and disabled |
| Audience | Publicly visible roles, several allowed. None chosen reads "Everyone". It does not restrict scanning |
| Publishing | Draft, Scheduled or Shown, with "Publish at" under Scheduled. The Live Activity switch is here |
| Attendance | Scanning and RSVP. RSVP needs at least one role, chosen under its switch |
| Speakers and companies | One screen. Their order is the display order |
| Staff information | Coordinators, contact note and internal notes. Internal notes are for staff only; coordinators and the contact note also reach sponsors on activities for their role. A coordinator without an account is added by name |
| Delete | Only on an existing activity |

A list that fails to load says so in its sheet, with Retry.

## Wallet pass (H28)

- **It comes out of its button** and folds back into it. Closing is timed, not sprung. Pulling down closes
  it, except on a surface that scrolls or refreshes.
- **A code gets a stage:** dark in both appearances (`colors.stage*`), a white card, a large code with the
  app's mark in the middle and the holder's name, which wraps and never shrinks. The holder's role and the
  close button are at the top; the platform's Wallet button is below. Add nothing the screen is not for.
- **Nothing moves between passes.** A line one pass lacks keeps its height.
- The code uses error correction H, so the mark cannot make it unreadable.
- `RevealOverlay` with `dark` gives its content `BACKDROP_INK`, so a notice is readable on it.
- A place that waits for an answer does not take the pass away (H15).
- Reduce Motion fades the screen and shows the code whole.

## Live Activities on iOS (#966)

They follow [Apple's guidelines](https://developer.apple.com/design/human-interface-guidelines/live-activities).
What each kind says is in [features/live-activities.md](../features/live-activities.md); how it is drawn, in
[mobile/live-activities.md](../mobile/live-activities.md#ios-surfaces).

- **One thing in large:** a small line, a big one, a line of detail and at most one bar. Nothing restates
  the big line.
- **A count is a ring** with the figure inside, what it counts beside it and Scan on the right. Only whoever
  can scan sees it, and only from the start.
- **The compact island** says what it is on the left and the figure on the right, for every kind.
- **Times** read "2 h 40 min", in blue. In the compact island minutes alone go over their unit. The last
  five minutes use `4:05` and then `48 s`; Always-On shows minutes only.
- **Colour is for state** and never its only sign: blue for time, green for called and submitted, amber for a
  draft, red for the closing window. A called team's whole card is green. Always-On drops every accent.
- **Never an instruction that may be false when it is read.** What to do at the door goes away once the team
  is told to enter, or when the state is stale.
- **A room's name is never cut** (#1885). It takes the full width of the bottom region, on two lines if
  needed, never beside the camera. On the watch its size and the location give way first.
- **Sizes:** 26 pt bold for the big line, 15 pt for the detail, 13 pt medium for the small one, 14 pt margins
  on the Lock Screen. Symbols have no tile behind them.
- **Scan is the only button:** a 52 pt circle in `#0066CC`, or `#3A3A3C` in Always-On, with a label for
  screen readers.
- **The watch** has its own cards, without a button: three lines and a 52 pt ring, or the teams ahead beside
  the wait. The name is cut before the time is.
- Height follows the content. Do not reserve room for a bar or an action that is not there.
