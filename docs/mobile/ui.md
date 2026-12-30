# Mobile UI building blocks

How the shared pieces of the app's interface work, and the platform traps behind them. Which component
to use and the design rules are in [`design/mobile.md`](../design/mobile.md).

- [Failures](#failures)
- [Loading and long lists](#loading-and-long-lists)
- [Page titles](#page-titles)
- [Detail bar titles](#detail-bar-titles)
- [Header buttons](#header-buttons)
- [Filters](#filters)
- [Sheets and forms](#sheets-and-forms)
- [First-visit tutorials](#first-visit-tutorials-h38-934-935)
- [Measured positions](#measured-positions)
- [Glass and blur](#glass-and-blur)
- [Android](#android)
- [Symbols](#symbols)
- [Text size and touch targets](#text-size-and-touch-targets-1168)
- [Haptics](#haptics)

## Failures

| What failed | Shown with |
| --- | --- |
| An action (save, send, cancel, delete, join) | `showError`, or `showFailure(cause, message, retry)`, which adds Retry only when a retry can help: network, timeout, 429, 5xx (R038) |
| A read | `RequestFeedback` with Retry, in the page. It takes the caught error, never a new `Error` |
| No connection | `OfflineNotice`, once per visible screen however many requests failed |

- **A failed read never looks like an empty list.** Data already on screen stays, marked as stale, with the
  way to read it again beside it. A search or filter that hides everything is `NoResultsState`, a different
  state from an empty list.
- Only a confirmed answer removes data from the screen: the record no longer exists, or the person lost
  access.
- The toast is drawn by the `ErrorToastHost` mounted last, because a native modal covers the root one.
  `SheetModal`, `SheetScaffold` and `FormModalShell` mount their own. It leaves after 5 s, or 8 s with an
  action, and keeps full opacity, because a fade around Liquid Glass erases the pill and leaves loose text.
- What is drawn over a page is its own `NoticeSurface`, so it shows its notice whatever the page under it
  shows.
- The text is written copy, or `apiErrorText(cause, t, fallback)` when the server's reason helps. An
  exception's `message` is in English and can come from the network library: `pnpm lint` rejects it.

## Loading and long lists

- A first read shows section skeletons. An inline action keeps its small spinner.
- A page that reads from the server passes `refreshControl={usePullRefresh(read)}`, also when it is empty.
  Only the person's pull spins it. `pnpm lint` rejects a refresh control drawn anywhere else.
- `useInfiniteList` reads 50 rows at a time as the end of the list comes near. Refreshing reads again every
  loaded row. An answer without `total` is taken as the whole list.
- Announcement management, the helper directory and the helper inbox (H50, H63, H65, H66) load every page
  before applying a filter the API has no parameter for: role, several categories, status, challenge or
  order. The filter options are those of the rows seen so far.
- A person's page opened from a list first renders `PersonProfileShell` with what the list knows, and the
  full screen on the next frame, so the push starts with the tap. A list accepts one tap per visit.

## Page titles

`PageTitle` and `PageBarTitle` (`components/page-title.tsx`, H55) are the title of every page. No screen
chooses where the title goes: it says whether it has `back` and which buttons it has.

| Page | Title |
| --- | --- |
| No Back: the root of a tab or list pane | In the row of the buttons, in `type.title`. It stays there while the page scrolls |
| Pushed | Under the bar, as the first line of the content. A small one takes over once it is under the bar |
| A root title that does not fit beside its buttons | As a pushed one. Never cut, shrunk or kept from growing with the text size |

- `TitledPage` is the whole page: scroll view, column, title, bar, Back, search and pull to refresh. Its
  loading, failed and empty states are rows too, so the title never moves. The route takes
  `titledPageOptions(title)`.
- `back` names the owner of a pushed page. A page whose title arrives late or is a person's name passes
  `backTitle`.
- Under the bar, `kind="page"` is 34 pt, for a place of the app; `kind="name"` is 28 pt, for what someone
  called a company, a project or an activity.
- A screen adds no space over its first row: `usePageTop()` is where the content starts.
- A virtualized list passes `children` as a function and spreads what it receives. It gets `title` as
  `null` while the title is in the bar, because an empty header would still count for the list's gap. A list
  with pinned headers, such as Schedule, also passes `pinned`.
- A layout that does not scroll, such as the scanners, uses `PageTitle` and `PageBarTitle` itself.
- `useReadingColumn()` is the column of every page. A list pane passes `pane`.

Why it is built this way:

- The title is measured before the first paint and needs 6 pt more to return to the bar than to stay, so it
  does not flip while a window is resized.
- UIKit gives the frames of its bar items only after drawing them. `barItemsRoom` counts them instead.
- On a tablet the buttons end with the rows. `modules/bar-column` sets the trailing safe area of the
  navigation controller, the only thing iOS 27 places them by. A page in the reading column without
  `TitledPage` uses `usePageBarInset()`.
- The native item keeps the `title`, which names Back and its menu. `hiddenBarTitle`, an empty view, stops
  UIKit from drawing it as a second heading for screen readers.
- UIKit's integrated search crashes in the iPad app on a Mac (H47), so there the page opens a field under
  the bar.
- An iPad window smaller than the display has the system's window controls at the start of the bar
  (`useWindowControlsRoom`).

Three titles are not a `PageTitle`: a person's name under their photo (`PersonHeroPage`, `ProfilePage`), and
the title of a page that opens out of a button (`RevealOverlay`).

## Detail bar titles

A company, a challenge, a project and an activity are one page, `DetailPage` (`components/detail-page.tsx`,
H16, H44, H45, H48). `DetailHeading` draws the large name and `DetailBar` the bar, which is mounted also while the
page loads or fails. A page beside a list passes `pane` and leaves the buttons to its host. A page with
fields passes `form`.

- **When the small title appears.** `useNameReveal` measures the large name on screen: the small one starts
  when the name's centre reaches the bar's, and is whole one name-height later. Never time it from the scroll
  offset.
- **What is behind it.** A blur leaves shapes behind the words, so on iOS `ScrollBarTitle` paints a band with
  the page's own wash, solid to the bottom of the title's row and soft for 24 pt more. It comes in between 8
  and 16 pt of scroll. Schedule paints none
  (`systemEdge`): its pinned date carries the system's edge.
- A page over a wash turns the system's scroll edge off: it has one colour and draws a stripe under the band.
- There are 12 pt between Back and a title (`BACK_TITLE_GAP`). What we draw beside a native bar takes its
  height from `nativeBarHeight()`: 44 pt on iOS and 56 on Android. A page with its own round Back passes
  `floatingBack` and keeps 44 (#1977).

Beside a side column iOS draws no scroll edge, so the band is all there is under the title (#1915). There a
screen that uses `ScrollBarTitle` passes:

| Prop | When |
| --- | --- |
| `backdrop`, and `hero` with `scrollY` | Always: the wash that stays still and the one that scrolls. With only one the band has another colour |
| `padded` | The route keeps its content clear of the column and the wash runs under it |
| `besideBarItems` | The screen keeps buttons in the bar that iOS does not move to the column. Pass the same to `useBarCentreY` |

Never change `ScrollEdge`'s `enabled` with the column: it mounts the scroll view again and a fold loses the
scroll position.

## Header buttons

`HeaderActions` (`components/header-actions.tsx`) takes the buttons of a header as data. With Liquid Glass
they are native toolbar items; elsewhere, glass circles in the bar. A side left out keeps the navigator's own
Back. `pnpm lint` rejects `<Stack.Toolbar` anywhere else, except in the scanners.

They follow Apple's [toolbar guidance](https://developer.apple.com/design/human-interface-guidelines/toolbars):

- At most three groups. `separate` takes a button out of its neighbours' capsule.
- At most one `prominent` button, for what the page is for. A + is always prominent.
- Help is a visible question mark, not a row of a menu. What people rarely need goes in one More menu.
- A button stands over what it acts on: beside a detail, the list's filter and search are in the list's own
  bar (`PaneNativeStack` with `pane` and `paneItems`).
- A symbol has no outline of its own (`questionmark`, not `questionmark.circle`).
- Every item of a native bar needs a `Stack.Toolbar.Label`. iOS 27 folds what does not fit into its own
  "More" menu, which shows that name and cannot hold a view of ours (#1989, #1997).

## Filters

A header filter is `{ filter }` in `HeaderActions`, or `...filterBarItems(filter)` in the bar of another
navigator. Outside a header it is `FilterMenu`. Never put a `FilterMenu` in a native bar: iOS would drop it
when it folds.

- The menu stays open between choices. Values of one group match by OR, and groups by AND.
- `filterShape` decides from the options there are at that moment. With one option the button turns it on and
  off; with none there is no button, unless a choice is still on. The row that clears the filter has the id
  `FILTER_ALL` and is not an option.
- How the list is drawn, grouped or not, is a section of `choice` rows at the top. Their names must make
  sense alone: "By role".
- The + and the filter depend on our patches of `react-native-screens` and `expo-router`: they pass
  `elementSize` to UIKit, keep an open menu when only its rows or tint change (UIKit closes it when its item
  leaves the bar), and build the search button again after a change of text size, which otherwise keeps the
  largest width used.

## Sheets and forms

- A sheet that can be pulled down shows the drag handle. Router sheets use `sheetPresentation`: an iOS
  `formSheet` whose header stays transparent, because an opaque one paints over the handle.
- **Lines.** iOS 26 draws a floating sheet about 4% smaller, so a line of one pixel can vanish (#1977).
  `Separator` makes up for it; a line drawn apart takes its style from `hairline()`.
- **Discarding.** A form passes `dirty` to `FormModalShell` or `ModalSheet`. Cancel, the swipe and Android's
  Back then ask first (`lib/discard-guard.ts`).
- **iPad popovers.** `chooseAction` and `confirmDestructive` take the control that opened them, and files
  are shared through `shareFile`, so the popover has something to point at (`lib/popover-anchor.ts`).
- **Opening a page from a sheet** uses `useOpenFromSheet`. The sheet is a route on iOS and a window on
  Android, where `router.back()` would close the page under it.
- **A creator** is a route on iOS and a `Modal` on Android (H19, #1948). Opening what it created replaces the
  route on iOS and pushes on Android, where `router.replace` takes the tabs away.
- **A closing `RisingCard`** cannot be dragged back: a second drag used to cancel the close and leave a card
  whose X did nothing (#1948).

### Keyboard

- A form scrolls in `KeyboardScrollView`. A page that also lifts a docked button uses `KeyboardRoomView`. A
  surface that makes room by itself provides `KeyboardRoomContext`, so the form inside does not do it twice.
- Never use `KeyboardAvoidingView` on iOS: it depends on `LayoutAnimation`, which does not run in this app.
- Every text field is `InkTextInput` or builds on it; a plain `TextInput` fails a test. It works around three
  things: iOS drops the cursor colour of a reused field when it equals the text's; a reused field keeps the
  last line height (#1977); and an Android `Modal` gives focus before its window can take input, so the first
  request for the keyboard is lost.

## First-visit tutorials (H38, #934, #935)

`PagedTutorial` is the shell of every tutorial, and `queue-tutorial.tsx`, `profile-visibility-tutorial.tsx` and
`contacts-tutorial.tsx` supply the steps.

- The last two open by themselves (`useFirstVisitTutorial`): once per install, on the focused screen, after
  the onboarding has been read and the notification question is settled. Only Skip or Done counts as seen. If
  another overlay closes it, it returns on a later visit. Signing out clears the flag.
- A step whose example has Liquid Glass sets `glass`, so it slides in without fading.
- Slides use `slideIn` and `slideOut` (`lib/slide-transition.ts`). Reanimated's `Slide*` presets keep the
  position measured at mount, and an unfolded iPhone first lays a `Modal` out at the outer display's width
  (#1897). Biome rejects them.

## Measured positions

A target's place on screen is only true when it is read: a late neighbour, a rotation or a fold moves it, and
UIKit reports nothing when a toolbar item moves. Read it with `measureTarget` (`lib/target-frame.ts`) and never
keep the first answer.

- A native toolbar item has no view. `barItemFrame` (`modules/fold-region`) finds it by the label React gave
  it, never through UIKit's own views, which only carry a label while an accessibility service is on.
- A hint (`useCoachMark`) reads it again while it shows. A card that opens from a button (`useReveal`) reads it
  on opening and on closing. A menu (`useMenuPopover`) closes when the window changes size.

## Glass and blur

- **Liquid Glass stops rendering under a parent whose opacity animates.** Keep glass out of the fading layer
  and bring it in by scale or position.
- Ask `isRealLiquidGlassAvailable()`, never the iOS version.
- On Android 12 and later, glass blurs only inside a `GlassBackdrop`, which joins the page
  (`GlassBackdropContent`) and the `GlassView`s over it. The glass goes beside the content, never inside. The
  shared frames bring one; a route that draws its own floating button wraps both in an outer one. Everywhere
  else the glass is opaque.
- Menus and sheets are windows of their own, so they blur the one below through `WindowBackdrop`. A sheet's
  veil is `SHEET_VEIL`.
- **Every `Modal` is `WindowModal`.** React's context reaches into a modal's window, so with a bare one a sheet
  became what the page below blurs while blurring that page, and Android's renderer crashed. Biome rejects
  `Modal`.
- A translucent sheet draws `SheetGround` inside what its bar blurs, because `expo-blur` fills a see-through
  view with the colour of the launch scheme.

## Android

- `headerTransparent` and `contentInsetAdjustmentBehavior` only work on iOS. On Android they leave a floating
  header over content that did not move. Set them behind `process.env.EXPO_OS === "ios"`; `glassSheetOptions`
  already does.
- `nativeStackScreenOptions` gives native bars the glass Back (`AndroidStackBack`). A screen that needs the
  default passes `nativeStackScreenOptions.headerLeft`, never `headerLeft: undefined`. A page that draws its
  own title takes `transparentDetailHeaderOptions`.
- `ScrollEdge` renders no scroll marker on Android, where it threw "Failed to insert view". On iOS a marker
  owns exactly one scroll view, so the bar title stays outside it.
- `SheetModal` covers the screen with `fullScreen`; with `resizable` it opens at about half height and its
  handle moves it to the top. A list inside a resizable one spreads the scroll props that `app-sheet.tsx`
  exports, so it can open the sheet when it scrolls.
- `AndroidHeaderButton` is the in-page equivalent of an iOS toolbar action with text.
- **System bars.** A mounted `StatusBar` reaches Android only after the first renders settle. A page that opens
  over a surface of the other tone also calls `StatusBar.setStyle` in a layout effect (#2067). `SystemBars` in
  the root layout keeps both bars on the appearance everywhere else.
- **Selectable text that is cut** (`numberOfLines`) shows half a line and no ellipsis (H28, #1997). Pass
  `selectable={SELECTABLE_WHEN_CUT}`.
- **Text width (#1948).** From Android 15 the system breaks lines by the ink of the letters while React Native
  measures their advance, so a short text could lose its last word. `plugins/withAndroidTextWidth.js` makes
  both use the advance; never give a text extra room for a missing word. What stands beside a text takes whole
  pixels (`PixelRatio.roundToNearestPixel`), or a text that just fits is measured on two lines (#2004).
- The colours of the text cursor and the selection come from `plugins/withAndroidAppleTheme.js` and need a
  native build.

## Symbols

`SymbolView` (`components/symbol.tsx`) takes an SF Symbol name and draws the Material Symbol of
`lib/symbol-names.ts` on Android. A name without an Android drawing does not compile.

- The fonts of `expo-symbols` are outline only. A `.fill` name is drawn from
  `assets/fonts/MaterialSymbolsFilled.ttf`: after adding one, run `scripts/build-filled-symbols.py`.
- `bell.badge` has no Material equivalent, so it is a bell with our own dot.
- Android draws symbols as text; our patch of `expo-symbols` stops them from growing with the text size.
- A symbol hides itself from screen readers unless it has an `accessibilityLabel`. Give it one only when it
  says something the text beside it does not.

## Text size and touch targets (#1168)

- Our patch of `react-native` mounts every root `Text` again when the system text size changes. Without it
  labels keep their old frames and are cut. To check a screen, change the size while the app runs
  (`xcrun simctl ui booted content_size accessibility-extra-extra-extra-large`) and switch tabs; a cold start
  does not exercise that path.
- A row that stacks at accessibility sizes gives its items their width with `rowShare(inRow, weight)`, never
  with a `flex` that comes and goes: Yoga keeps the stacked size and the row runs off the screen (#1997).
- A shape under 44 pt reaches 44 with `hitSlop`, away from its neighbours, or `minHeight`.

## Haptics

`haptic()` (`lib/haptics.ts`) gives light feedback for custom toggles and choices, and success, warning or error
only for a confirmed outcome (H22-H26, H51). One press gives one haptic: `PressableFeedback` plays its own only
when the action played none. System switches, menus and Wallet buttons keep theirs. Navigation and camera frames
are silent. The system decides whether it plays (#1170).

Scanner outcomes (`lib/scan-haptics.ts`):

| Outcome | Haptic |
| --- | --- |
| Accepted | Success |
| Saved on the device, not confirmed yet | Medium |
| Already registered | Warning |
| Rejected, unknown or revoked | Error |
| A sync confirms or rejects queued scans | Success or error, once per refresh; error wins |
| Retry a queued scan, discard it | Light, warning |
