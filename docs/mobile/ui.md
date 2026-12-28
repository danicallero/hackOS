# Mobile UI building blocks

Shared primitives and behaviors. Design rules: [`design-mobile.md`](../design-mobile.md).

## Design system and errors

Tokens (`theme/`: `colors`, `space`, `radius`, `type`, `motion`, `pressed`) and
the primitives `AppText` and `PressableFeedback` are specified in
[`design-mobile.md`](../design-mobile.md). Remaining screens move over to them as they are touched, guarded by `pnpm check:mobile-tokens` (H55, H59).
All screen text sizes use `type.*` tokens, including conditional sizes;
bold text stops at 700 (#1165). The token guard has a zero font-size budget
and rejects 800/900 weights. Proportional avatar initials remain geometry-derived.
Auth headings and the shared `SCREEN_TITLE` style use the platform typeface.
Primary row labels, names, and choices release their single-line limit at
accessibility text sizes (#1166); secondary metadata may stay truncated.
Readable supporting text uses `colors.secondaryLabel`; `colors.placeholder`
is for empty fields, and `colors.tertiaryLabel` for marks and disabled content. On a colour wash
they are `useInk()`'s, or the `wash…` tokens (#2005). Text
on tinted surfaces uses the corresponding `on…Surface` foreground token.
Fixed navigation titles and live-camera overlays retain the shared chrome cap
and navigation labels shrink to fit.

### Action and load failures

Failed actions (save, send, cancel, delete, join) report through
`showError(message | { message, onRetry? })` from `lib/error-toast.ts`; the
`ErrorToastHost` mounted in `app/_layout.tsx`, in `SheetModal`, `SheetScaffold` and
`FormModalShell` draws it (the most recently mounted host wins, since a native
modal covers the root one). The pill is Liquid Glass tinted `colors.destructiveGlassTint` (opaque red without glass), leaves after 5 s, or 8 s with an action,
pauses while touched, and a tap or a swipe up (a gesture-handler pan) dismisses it. `showFailure(cause,
message, retry)` adds Retry only for transient failures (network, timeout, 429,
5xx; R038). A screen that fails to load keeps its inline `RequestFeedback` with
retry; a toast is never the only record of a load failure.

The text is written copy, or `apiErrorText(cause, t, fallback)` when the server's reason helps. An
exception's own `message` is never shown: it is English, and for a lost connection it is a line from
the network library. `pnpm lint` rejects `message={error.message}`.

### Pull to refresh

A page that reads from the server passes `refreshControl={usePullRefresh(read)}`
(`components/app-refresh-control.tsx`, H55), also when it is empty, so an empty list can be read
again. Only the person's pull spins it. `read` reports its own failure. `pnpm lint` rejects a
refresh control drawn anywhere else.

### Layout modules

Responsive layout: `theme/layout.ts` (size-class gutters, readable widths),
`theme/layout-screens.ts` (scanner/operator column, stat block and action
layouts), `theme/layout-participant.ts` (`useParticipantLayout`: centered
form/list/grid columns) and `theme/pane-width.ts` (list pane share, column
counts, badge-beside-title rule). Pure functions, so every layout decision is
unit-tested; screens never branch on a device model.
Single-column lists and details stay in the readable column (960 dp expanded) and only
a grid spans an expanded window. A form starts at the leading edge; pages with a
centered title or none (sheets, onboarding) pass `centered` so the column centers.

## Load failures, empty and filtered states

Load failures render through one component (`components/status-notice.tsx`): a full-width
capsule with a short message and a trailing action. No connection is `OfflineNotice` (gray,
"Offline mode", Reconnect), shown once per visible screen however many requests failed and
also used by the scanners. What is drawn over a page (`SheetModal`, `TitledGlassSheet`, `EditorScreen`, `RevealOverlay`) is its own
`NoticeSurface` and shows its notice whatever the page under it shows; a real server error is `ErrorNotice` (same gray surface and text
colour, only the icon red, Retry). The action
swaps in place between its label, a spinner (at least 500 ms) and a red cross, and survives
the notice remounting on a repeated failure. `RequestFeedback` takes the caught error and
drops `onRetry` when a retry cannot help (R038), so never pass it a new `Error` with the
text of another. `RequestFeedback` and `StaleDataBanner` are
thin wrappers over it.
Failure states follow one rule across Help desk and Schedule: a failed
fetch never reads as an empty list (`useCachedApi` marks rendered data stale even
without a persisted copy; `useHelpResource` keeps the last response and shows the
error with Retry), and search/filter results that hide every record use `NoResultsState`
(`components/no-results-state.tsx`, with Clear filters) instead of the empty-dataset state.

## Loading

Uncached reads use section skeletons, with profile-shaped
placeholders for people. Inline operations keep their compact progress cues.
The scanner and diary people lists accept one tap per visit and play selection
feedback. Activity details draw their large title in the content (a native large title moved the header and back circle while the card was dragged back), with a compact title in the bar once it scrolls under. A scanner person route renders only `PersonProfileShell` (hero, avatar, name and email from the list, skeleton sections) on its first frame, so the push starts on the tap; the full screen mounts on the next frame. The scanner directory uses an iOS native underlay while a row is held. The highlight clears on release or cancellation. Profile fields
appear as soon as the profile read resolves. Diary actions populate separately.

## Long lists (H50, H63, H65, H66)

Announcement management, the helpers directory and the helper inbox load 50 rows at a time as the list nears its end (`lib/use-infinite-list.ts`); refreshing re-reads every loaded row, and an API that sends no `total` is taken as the whole list. Directory search is answered by the server. The API has no role, multi-category, status, challenge or order parameters, so choosing one of those (or grouping by challenge) loads every page before filtering. Directory filter options are the roles and categories of the rows seen so far.

## Filters

In a header a filter is `{ filter }` in `HeaderActions` (or `...filterBarItems(filter)` where a screen sets the bar items of another navigator, as Queue Operations). On glass that is a native menu that stays open between choices, elsewhere `FilterMenu`, which owns its circular glass surface. Never put a `FilterMenu` in a native bar: iOS 27 folds what does not fit into its own "More" menu, and a view of ours is not listed there, so on a narrow iPhone the filter was gone (#1989). Every item of a native bar also needs its `Stack.Toolbar.Label`, the name that menu shows. `test/bar-items-fold.test.ts` checks both for every screen (#1997).

How the list is drawn (grouped or not) is a section of `choice` rows. It opens the menu, as in Apple's Photos: wide buttons side by side, the symbol over the name, the chosen one filled and round, no title, a line under them. So each name must make sense alone ("By role", not "Role"). `patches/react-native-screens@4.31.0.patch` and `patches/expo-router@57.0.21.patch` pass `elementSize` to UIKit for it (a native change: it needs a new build). At accessibility text sizes iOS lists them as rows with a check.

A menu is for choosing between things, so it needs at least two. `filterShape` (`lib/filter-shape.ts`) decides it for every bar and every `FilterMenu`, from the options that are there at that moment: with one option the button turns it on and off by itself, named "Filter, Staff" and with its selected state; with none there is no button, unless a choice is still on. The row that clears the filter has the id `"all"` (`FILTER_ALL`) and is not an option. Screens never draw the menu by themselves (`test/filter-menu.test.tsx`).

`react-native-screens` builds new bar items on every change, and UIKit closes an open menu when its item leaves the bar. `patches/react-native-screens@4.31.0.patch` keeps the item when only its menu or tint changed, and refreshes the open menu (also the open submenu, also inside "More") with `updateVisibleMenu`. This only applies to a menu with rows that keep it presented.

That iOS also keeps the search button as wide as at the largest text size used while the app is open, which left the + in "More" back at the default size. `patches/expo-router@57.0.21.patch` rebuilds the header's search when the text size changes and nobody is searching.

Mobile list filters share `components/filter-menu` across Schedule,
People Finder, Queue operations, scanner roles and the offline sync queue. The
44-point circular trigger (`MIN_TARGET`, as every round header button) keeps the same horizontal-lines symbol, tinted blue
when active. Outside a glass bar iOS uses SwiftUI Menu/Toggle with action dismissal disabled; Android
uses an anchored scrollable panel that stays open between choices. Schedule kind
and audience groups retain their AND semantics and permission gates. Within each
role, kind or status group, selected values match by OR; All clears the group.

## Switches

Every on/off control uses `AppSwitch` (`components/native-ui.tsx`, also behind
`ToggleRow`) rather than react-native's `Switch`. iOS keeps the native control;
Android draws UIKit's switch (`components/ios-switch.tsx`): 51 x 31 capsule, white
thumb, `success` (green) on track, `separator` off track, in both themes. It centers itself in its
row, so a row never passes it an alignment.

## Sheets

Every sheet that can be pulled down shows the iOS drag handle. Router sheets use `sheetPresentation` (`components/navigation.ts`): a one-detent iOS `formSheet` with `sheetGrabberVisible`, kept as tall as the former page sheet; an opaque `headerStyle` would paint over the grabber, so sheet headers stay transparent. `SheetModal` (`components/app-sheet.tsx`) draws the same `SheetGrabber` (36 x 5 pt, tertiary label) on iOS and Android. Full-screen and zoom-presented pages have none.

iOS 26 draws a sheet that floats (any detent below 1) about 4 % smaller than its content, so a line of one pixel can land between two and vanish (#1977). `Separator` makes up for it; a line that is drawn or animated apart takes the same style from `hairline()` (`components/native-ui.tsx`). Never draw one with a border or a `hairlineWidth` of its own: `test/ui/separator.test.tsx` fails.

On Android 12+ a `SheetModal` is glass over the page below (`SheetSurface`), tinted by its `tint`; full-screen ones and earlier versions stay opaque. A route sheet's bar is opaque there: `glassSheetOptions` paints it in the color of the `contentStyle` it is given, so pass the color the content really has.

A form passes `dirty` to `FormModalShell` (required) or `ModalSheet`; Cancel, the swipe and
Android's Back then ask before discarding (`lib/discard-guard.ts`).

An action or share sheet names the control that opened it, which iPad points the popover at:
`chooseAction`/`confirmDestructive` take it, and files are shared through `shareFile`
(`lib/popover-anchor.ts`).

## Page titles

`PageTitle` and `PageBarTitle` (`components/page-title.tsx`, H55) are the title of every page. The app draws it on the line where the page's rows start, at every window size. Whether the page has Back decides where it stands:

- **A page with no Back** (the root of a tab or of a list pane) has its title in the row of the buttons, centered with them, in `type.title` (28 pt). It stays there while the page scrolls away under it, and the content starts right under the bar: the name of a place someone returns to all day should not cost the first rows of the screen.
- **A pushed page** has its title under the bar, as the first line of what scrolls, because Back stands where the title would start. When it has gone under the bar, a small one takes over there.
- **A root title that does not fit** beside its buttons behaves as a pushed one. It is never cut, shrunk or kept from growing with the text size: a shorter word would say something else. `titleFitsBar` compares the natural width of the title with the room from the line of the rows to the first button. It also goes under when the text is taller than the row, or when the window controls of a windowed iPad stand on that line. The title is measured before the first paint, and needs 6 pt more to return than to stay, so a window being resized does not make it flip.

No screen chooses. It gives `back`, or not, and its buttons.

- Where the system draws no bar, `BarRow` is the row of the buttons, and their width is measured. UIKit answers for its items only after it has drawn them, too late to place the title without a jump, so `barItemsRoom` counts them. Beside a side column (iPhone Duo) iOS stands its items in the column and the title has the whole row.
- On a tablet the buttons end with the rows, not at the window's edge. They stay UIKit's own items: `BarColumn` (`components/bar-column.tsx`, `modules/bar-column`) sets the trailing safe area of the navigation controller, the only thing iOS 27 places them by. Space among the items leaves the search button at the edge, and the bar's margins and the screen's own safe area move nothing. `TitledPage` does it for every page, and `usePageBarInset()` gives it to one that stands in the reading column without it (`DetailPage`, `HelpRequestPage`, Account's Ticket), which also adds it to the room its small title leaves. A phone, a list pane and a side column keep the system's place, and so does a client built before the module.
- `usePageTitle()` holds the scroll of the page and the place of the title: pass each scroll offset to `onOffset`. A screen reader finds one title, never two.
- `usePageTop()` is where the content starts: 56 pt under the safe area, the same on every page, and lower beside a side column where the native bar needs it. A screen adds no space of its own over its first row. A list gets `title` as `null` while the title is in the bar: it leaves out a header that would then be empty, because the gap of the list would still count.
- Under the bar, `kind="page"` (the default) is `type.largeTitle`, 34 pt, for a place in the app named with a word of ours. `kind="name"` is `type.title`, 28 pt, for what someone called a company, a project or an activity: it is longer and stands under a logo or a kicker. There is no third size and none for the Mac.
- `TitledPage` (`components/titled-page.tsx`) is the whole of such a page: it owns the scroll view, the column, the title, the bar and its buttons, Back, the search and pull to refresh. A screen hands over its rows, and its `loading`, failed and empty states are rows too, so the title never moves between them. `back` names the owner of a pushed page: iOS 26 keeps its own back item and gets ours only for a page opened on its own, and Android and iOS 18 get the drawn circle (`LegacyBackButton`). A page whose title is a person's name or arrives late passes `backTitle`, the name Back gives it. Its route takes `titledPageOptions(title)` (`components/navigation.ts`).
- A virtualized list passes `children` as a function and spreads what it receives (`title`, `contentStyle`, `scroll`). A list that pins headers of its own, as Schedule, also passes `pinned`: the content inset it takes, or `"band"` where the platform has none and the list starts under a solid bar.
- On the iPad app on a Mac UIKit's integrated search crashes (H47), so `TitledPage` and `WashPage` open a field under the bar there.
- A screen whose layout does not scroll, as the scanners, uses `PageTitle` and `PageBarTitle` themselves.
- `useReadingColumn()` (`theme/layout-participant.ts`) is the column of every page, centered in the window and at most the reading width. A list pane passes `pane` and stands at the pane's leading edge. What every page shares is that its title and its rows start on one line, not the same line on every tab.
- The native navigation item keeps the `title`, which names Back and its menu, but UIKit would draw it as a second heading for a screen reader. `fixedScrollHeaderOptions` puts `hiddenBarTitle`, an empty view, in its place.
- An iPad window smaller than its display has the system's window controls at the bar's leading edge, so the small title starts after them (`useWindowControlsRoom`).

Three titles are not a `PageTitle`: a person's name, centered with their photo (`PersonHeroPage`, `ProfilePage`), and the one on the close button's row of a page that opens out of a button (`RevealOverlay`), whose title and buttons stand on the lines of the column all the same.

`test/ui/page-title.test.tsx` fails when a title and its rows start on different lines, when a title stands in the wrong place or is cut, or when a page has two headings for a screen reader. `test/one-of-each.test.ts` fails when a screen writes a title of its own, and `scripts/check-patterns.mjs` when it asks for a native large title.

## Detail bar titles

A company, a challenge, a project and an activity are one page: `DetailPage` (`components/detail-page.tsx`, H16, H44, H45, H48, H55). It owns the wash, the scroll view, the 56 pt between the safe area and the first line, the 24 pt between blocks, pull to refresh, and the title that hands over to the bar. Inside it `DetailHeading` draws the large name (`PageTitle` with `kind="name"`) with an optional logo and round actions over it, a kicker, an editable `field` in the name's place, and a line under it. `DetailBar` is the route's bar: transparent, with Back, mounted while the page loads and fails. `DetailSkeleton` is its loading shape. A page shown beside a list passes `pane` and leaves the buttons of the bar to its host. A new detail page uses them and never `floating-title` directly: `scripts/check-patterns.mjs` rejects that import anywhere but in `PageTitle` and `TitledPage`. A page with fields (the project editor) passes `form`, so it scrolls with `KeyboardScrollView`.

Those screens share one scroll-revealed bar title: `useNameReveal`/`nameReveal` (`components/floating-title.tsx`) time it by the large NAME alone (progress 0 until the name's centre reaches the bar title's centre, 1 one name-height later; it measures the name on screen, so never time it from the scroll offset and a tuned lead), `useLargeTitleFade` fades the name out as it takes over, and `ScrollBarTitle` draws the bar title. On iOS 26 `ScrollEdge` (`components/scroll-edge.tsx`) enables the system's soft top edge only once scrolled (`active`), so nothing is blurred at rest.

That edge is a blur, and a blur leaves shapes behind the words: the segmented control of Help stayed readable under its title. So on iOS `ScrollBarTitle` always paints a band over it, from the page's wash, solid down to the bottom of the title's row and soft for 24 pt more. `ProfilePage`, `WashPage`, the header of `FormCard` and My queue paint the same one. It comes in between 8 and 16 pt of scroll, before the title does, so nothing shows at rest. On Schedule, whose dates are pinned under the bar, it is solid and stops where they start (`pinnedAt`), and the dates have a ground of their own. A page over a wash turns the system's edge off: it has one colour and draws a stripe under the band. A page whose wash is drawn elsewhere, as the activity beside Schedule, hands it over as `barBackdrop`. `test/ui/bar-title-band.test.tsx` fails when a title is left with a blur alone. On Android the band still blurs inside a `GlassBackdrop`, and a glass sheet keeps the blur, since a translucent ground has no colour to paint.

The small title starts on the line of the rows, past the back circle where that comes first (`column`). `ProfilePage` takes the same line from `bandLead()`.

Between Back and a title there are 12 pt (`BACK_TITLE_GAP` in `native-ui.tsx`), in Android's own bar (`AndroidStackBack`).

The native bar is 44 pt tall on iOS and 56 on Android. Anything we draw beside its Back (a bar title, the role pill of a person, the top of a wash page) takes its height from `nativeBarHeight()` (`lib/native-bar-height.ts`), never from a number: at 44 it sits 6 pt above Back on Android (#1977). A page that draws its own round Back passes `floatingBack` and keeps 44 on both.

Beside a side column (iPhone Duo, H55) iOS stands the bar's buttons in the column and draws no scroll edge at the top of the page, so the band is all there is under the title (#1915). A screen that uses `ScrollBarTitle` passes:

- `backdrop`, the wash that stays still, and `hero` with `scrollY` (from `useNameReveal`), the wash that scrolls. With only one of the two the band is another color than the page around it.
- `padded` when the route pads the page clear of the column and its wash runs under it, so the band reaches the display's edge as the wash does.
- `besideBarItems` when the screen keeps buttons in the bar that iOS does not move into the column (a text button, a search field, a custom view). The title then shares their line; pass the same value to `useBarCentreY`.

Never switch `ScrollEdge`'s `enabled` with the column: it remounts the scroll view and a fold would lose the scroll position. `test/ui/bar-title-band.test.tsx` covers the band.

The help of Contacts and My queue is a question mark at the system bar's size; the capsule is its outline.

## First-visit tutorials (H38, #934, #935)

`PagedTutorial` (`components/paged-tutorial.tsx`) is the one shell: paged steps in the onboarding's format, each with the real component as its example, `StepNavigationRow`, Skip until the last step and opacity-only motion with Reduce Motion. A step whose example has Liquid Glass sets `glass`: it slides in without fading (and does not animate with Reduce Motion), because glass never renders under a parent that fades in. Every slide uses `slideIn`/`slideOut` (`lib/slide-transition.ts`), which move a transform: Reanimated's `Slide*` presets animate the x measured at mount, and on an unfolded iPhone Duo a `Modal` is first laid out at the outer display's width, so the step stayed off center (#1897). Biome rejects those presets in `apps/mobile`. My queues (`queue-tutorial.tsx`, from its help circle), the profile's eyes (`profile-visibility-tutorial.tsx`) and Contacts (`contacts-tutorial.tsx`) only supply steps. The last two open by themselves through `useFirstVisitTutorial`: once per install with the coach marks' SecureStore flags (sign-out clears them), only on the focused screen, after the onboarding journey is read and the notification question is settled. Another overlay closes the tutorial without marking it seen, so it returns on a later visit; only Skip or Done counts.

## Measured positions

A target's place on screen is only true when it is read: a neighbour that arrives late, a rotation or a fold moves it, and UIKit reports nothing when a toolbar item moves. Anything drawn over a target reads it through `measureTarget` (`lib/target-frame.ts`) and never keeps the first answer:

- A native toolbar item has no view to measure. `barItemFrame` (`modules/fold-region`) finds the item by the label React gave it, in the navigation items on screen, and asks UIKit for its frame. It never looks through the views UIKit draws: those only carry a label while an accessibility service is on, so nobody else would get the hint.
- A hint that points at a control (`useCoachMark`) reads it again while it shows, and the spotlight, arrow and callout go with it.
- A card that opens from a button (`useReveal`) reads it on opening and again on closing, and forgets it when the window changes size.
- A menu that hangs from a trigger (`useMenuPopover`) closes when the window changes size.

## Header buttons

`HeaderActions` (`components/header-actions.tsx`) writes the buttons of a native header once, as data: `left` and `right` lists of buttons, menus, a screen's own `control` and `"gap"`. Where the system draws Liquid Glass they are native toolbar items; elsewhere each is a glass circle in the bar. A button may be `prominent`, `selected`, `disabled`, carry a `badge`, stand in its own circle (`separate`) and give its `anchor` to a hint or a card that opens from it. A side left out keeps the navigator's own back button. The X that closes a sheet is always on the left.

Which buttons a bar holds follows Apple's [toolbar guidance](https://developer.apple.com/design/human-interface-guidelines/toolbars) (`test/bar-guidance.test.ts`):

- At most three groups. Buttons that do related things share a capsule; `separate` is for one that does not belong with its neighbours.
- One `prominent` button at most, for what the page is for: adding, asking, saving. A + is always prominent.
- What narrows a list is a choice of the one filter button (`filter`), which takes the accent while it is on. A filter with one choice is that choice: one press, never a menu (see Filters above).
- How a page works is a visible question mark (`questionmark`), not a row of a menu. What people rarely need goes in a More menu (`ellipsis`), and a screen has only one: if the page already draws it, the bar adds none.
- A button stands over what it acts on. Beside a detail, the list's filter and search are in the list's own bar (`PaneNativeStack` with `pane` and `paneItems`), never over the detail.
- A symbol has no outline of its own (`questionmark`, not `questionmark.circle`): the capsule is its outline. Inside a menu either works.
- A button with a text stands apart from the ones with a symbol.

`pnpm lint` rejects `<Stack.Toolbar` anywhere else, except in the scanners, whose bar carries the state of the sync queue.

## Android parity with iOS chrome

Android has no `Stack.Toolbar` or glass sheets, so each iOS toolbar action has an in-page equivalent: `AndroidHeaderButton` (a labelled action that opens its choices or its confirmation in a `MenuPopover`), `HeaderActions` and the `HelpPage` `trailing` slot. `MenuPopover` draws the filter menu with section headings, side-by-side `choice` rows and drill-in `submenu` rows that show the current choice beneath their label. `SheetModal` on Android rises as a whole-screen card (`fullScreen`, status bar included) or, with `resizable`, opens at about half height and snaps between that and full height from its handle strip (`SheetScrollView` expands it when its list scrolls); a card dragged down closes without springing back first. A full-screen card hands its wash to the title band through `HeaderBackdropContext`. `ActivityHero`'s mark sways like the signed-out mark.

Android draws its own bars (H8, H18, H22-H26). The company, challenge, project and activity pages draw the same floating back button, title and top band (`DetailBar`, `DetailPage`). Every other page draws its bar in `TitledPage`: the circular `LegacyBackButton`, the filter and the magnifier. A `WashPage` with `search` (activity reminders) draws the same row, and its route hides the native bar. The People finder never opens its search on arrival, from the scanner, an activity or the tab: the magnifier opens it. `ScrollEdge` keeps the bar title outside the iOS `ScrollViewMarker`, so the marker owns exactly one scroll view, and Android renders no marker: there it threw "[RNScreens] Failed to insert view".

`SheetModal` (`components/app-sheet.tsx`) draws the card below the
status bar even when opened from another sheet, moves above the keyboard and closes when its
header is pulled down.

## Symbols

`components/symbol.tsx` — drop-in `SymbolView` mapping SF Symbols to Material
Symbols on Android. The names live in `lib/symbol-names.ts`: one without an Android
drawing does not compile, and `test/android-symbol-coverage.test.tsx` checks that each
drawing exists. Android draws a symbol as text, so `patches/expo-symbols` stops it from
growing out of its box with the system text size.

The Material Symbols fonts `expo-symbols` ships are outline only, and several outlined names are one
glyph (`notifications` and `notifications_none`, `star` and `star_border`). A `.fill` name is drawn
from `assets/fonts/MaterialSymbolsFilled.ttf`, so a state shown by filling a symbol reads on Android
too; never work around it in one screen. After adding a `.fill` name, rebuild the font with
`scripts/build-filled-symbols.py`; `test/ui/symbol-filled.test.tsx` fails until you do.

For `bell.badge` and `bell.badge.fill`, where Material Symbols
has no badge-dot equivalent (only `notifications_active` depicting ringing waves),
it maps to `notifications_none`/`notifications` with an overlaid accent badge dot.
This gives Android a visible unread indicator on the Schedule header bell
that matches iOS SF Symbol badge behavior without altering geometry. 

A symbol is not read: a row with no label of its own is read as what is inside it, and iOS adds the
name it gives each SF Symbol ("add, Añadir enlace"). `SymbolView` hides itself from VoiceOver and
TalkBack unless it has an `accessibilityLabel`, so give one only to a symbol that says something the
text beside it does not (`test/ui/symbol-reading.test.tsx`).

## Dynamic Type and hit areas (#1168)

Dynamic Type. `patches/react-native@0.86.3.patch` makes every root `Text`
remount once when the system text size changes. Without it Fabric keeps frames measured at the old size and clips labels. Fixed chrome
(tab labels, scanner counters, the Diary toolbar title) uses
`CHROME_MAX_FONT_SIZE_MULTIPLIER` from `theme/dynamic-type.ts` and shrinks to
fit; all other text is uncapped. `test/dynamic-type.test.tsx` fails if the
patch is lost in a React Native upgrade. To check a screen, change the size
while the app runs (`xcrun simctl ui booted content_size
accessibility-extra-extra-extra-large`), then switch tabs: a cold start at
the large size does not exercise the re-measure path.

A row that stacks at accessibility sizes gives its items their width with `rowShare(inRow, weight)`
(`theme/row-share.ts`), never with a `flex` that comes and goes. Yoga keeps the size an item had
while stacked and React Native does not clear it when `flex` returns, so back at the default size
the activity page's actions ran off the screen (#1997). `test/row-share.test.ts` rejects the old
pattern.

A control whose visible shape is smaller than 44 pt
(inline search/clear glyphs, 28–40 pt text fields and rows, compact retry
buttons) keeps its look and reaches 44×44 through `hitSlop` — extended away
from neighboring controls, never into them — or `minHeight`/`minWidth` when
the layout has room. Decorative badges and the sheet grabber are exempt.

## Haptics

`lib/haptics.ts` — best-effort Expo Haptics feedback for custom controls and
meaningful outcomes. Selection/light feedback is used for custom toggles,
segmented choices, scanner capture and retry actions; success/warning/error
feedback is reserved for confirmed mutations and scanner outcomes (H22-H26,
H51). One press gives one haptic: `PressableFeedback` plays its own only when the action
played none, and `AppSwitch` on iOS leaves it to the system switch. Native `Switch`, segmented `Picker`, Wallet controls and system menus
keep their platform-provided feedback, and passive navigation/QR frame
detection stays silent.
The OS decides whether a haptic plays: iOS drops it when System Haptics is
off and Android when touch feedback is off, so no screen reads or overrides
the setting (#1170).

**Scanner and queue mapping** (`lib/scan-haptics.ts`, routed through
`haptic()`; mapped by `lib/scan-haptics.test.ts`):

| Outcome | Haptic | Where |
|---|---|---|
| Code recognized and accepted | success | general scanner, activity scanner (server-confirmed), person screen (acknowledged) |
| Stored offline, not yet confirmed | medium (light was too faint to feel) | activity scanner, person screen |
| Already registered (repeat needs a decision) | warning | activity scanner |
| Server rejected the scan | error | activity scanner, person screen |
| Unknown or revoked code | error | general and activity scanner |
| Queue entry confirmed / rejected by a sync | success / error | `useQueueTransitionHaptics` on the sync queue screen; one haptic per refresh, error wins over success, first snapshot and newly queued entries are silent |
| Queue retry / discard | light / warning | the button itself |
| Queue "notify team" fails | error | queue operations screen |
