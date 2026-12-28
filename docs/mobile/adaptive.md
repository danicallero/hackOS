# Foldables and large screens

One app that resizes, not a layout per device: nothing branches on a device model
or a fold posture, only on the window the app has right now (`theme/window-size.ts`).

### Size classes

 `windowSizeClass(width)`: compact < 600 dp (phones, a folded
cover display), medium < 840 dp (a Galaxy Z Fold inner display in portrait),
expanded from 840 dp (Pixel Fold inner, tablets). `useWindowSizeClass()`
re-renders on every resize and keeps nothing between renders.

### Other breakpoints

 All live in `theme/window-size.ts`, named, each with the verified
layout that keeps it off 600/840: `TABLET_TAB_BAR_MIN_WIDTH` (700, so the portrait Fold
inner display at ~673 dp keeps the phone tab bar), `TABLET_LANDSCAPE_MIN_*` (1100 × 800,
the navigator takes the whole window; a Duo book at 951 dp does not) and
`ANDROID_LIST_DETAIL_MIN_*` (640 × 600, two panes on the Fold inner display in portrait).
Android has no reserved-region API, so it reserves `ANDROID_RAIL_COLUMN_SIZE` (76 dp,
the whole symbol bar plus a gap) in route content.

### Hardware keyboard

 `modules/hardware-shortcuts` (iOS: iPad keyboard, Mac Designed for
iPad) registers Command+1...9 for the destinations in visible order (direct cells, then
overflow) and Command+, for Account, from `components/opaque-router-tabs.tsx`. React Native
0.86 has no iOS key-event API, so this is a local Expo module (`UIKeyCommand` on the root
view controller): it needs a native rebuild and is a no-op in older development clients.

### Orientation

`app.json` does not lock portrait: a lock there makes Android
12L+ letterbox the app on an unfolded display and Android 16 ignores it there.
`theme/screen-orientation.ts` (`expo-screen-orientation`) locks portrait while the
*physical display's* smallest side is under 600 dp and its long side is at least 1.6
times the short one (an iPhone Duo panel is squarish), and unlocks it otherwise, and
re-evaluates when the display changes (fold, unfold). It is decided on the
display, not the window, so split-screen cannot flip it. iPhone keeps its portrait-only
`Info.plist`; iPad lists all four orientations (`ios.infoPlist`). The module is a
native dependency: a development client built without it applies no lock until it
is rebuilt (the lookup fails soft).

### Readable column and panes

 `components/adaptive-frame.tsx` wraps the navigator in
`app/_layout.tsx` and every `Modal` sheet (and, as `SheetFrame`, every native
modal route). A sheet's content is capped at 720 dp on compact and medium windows and at
960 dp on expanded ones. The root navigator always gets the whole window, in portrait too:
navigation and backdrops belong at the display edge, and each screen caps its own reading
column (`useParticipantLayout`; `useReadingColumn` for the tabs and the staff lists). Every list stops
at the reading width, 720 dp and 960 dp on expanded windows, staff lists included: only a grid, which
adds columns, fills the window. Where a list has a detail, the spare room is for the two side by side.
Schedule uses a proportional list beside
a detail column capped at 760 dp and aligned to the divider. The Scanner
profile uses the same alignment and its photo hero spans the full pane.
Company profiles, Help requests, the project editor and My queue center their
reading columns within the full window. Company and project editor hero
backgrounds still span the viewport. On wide windows the project editor uses
a centered inline title in a transparent bar so the wash reaches the top.

#### List and detail

The Schedule, the Scanner and the project gallery are one `TwoPane` (`components/two-pane.tsx`).
`useTwoPane()` reads the window and the crease and says whether there is room for both panes
(`enabled`), whether each one is its own native stack (`native`), the list's width and the crease to
keep clear. `TwoPane` draws the list, the hairline and the detail, or the placeholder while nothing
is chosen; the list keeps its place in the tree at every width. A screen passes `nativeBars: false`
where it has no native bar to give its panes (no Liquid Glass, iPad app on Mac).
The list's title, Back, filter and search are in the list's bar, and the window's controls stand over the list
only, so the detail's bar title starts on the line of its own content. While the detail scrolls, its bar
is painted with its own wash and ends at the hairline.
`scripts/check-patterns.mjs` rejects `listDetailLayout` in any other screen or component.

#### Scanner list/detail

Where `useTwoPane().enabled` (`lib/scan-pane.ts` holds the rules), the reader stays on the left and a scanned badge or QR opens that
person's profile (`PersonOperationsScreen` with `embedded`) on the right instead of pushing
`scan/person/[id]`; a new scan replaces the person, Android back clears the pane, and the person
route hands a deep link or a people-list/history tap to the scanner as `personId` params. Compact
windows still push the route.
"View people" opens the people finder over the scanner pane only. Rows show
every person's account photo, whether or not their public profile shares it; the person
screen uses the person profile's header (blurred photo hero bleeding to the viewport edges, centered
avatar, name and email). The embedded person's name stays centered below the avatar, not in the pane
bar; its cards use the full available embedded detail-pane width, including in non-compact windows,
over the neutral page. `SideBleed` plus the scroll-edge blur continue under the system column while
foreground content stays within the host's side inset. Folded standalone person routes use the same
neutral page under the photo hero; asymmetric side-column insets keep the hero centered
on the display. Standalone person routes
keep the hidden native title as the back-chevron label.
The meal/activity scan result shows the same photo. On iOS the pane is its own
native stack (`components/pane-people-stack.ios.tsx`, an independent react-navigation tree):
its root bar carries the role filter and sync status beside the title the page draws, `People` is pushed with the native
back item, integrated search and filter over the same page the tab has, and the route's header is hidden
(`headerShown: false`) because a native bar over the pane swallows touches on RN chrome drawn
under it. Android uses `PeopleFinderPane`, an RN panel with the same header.
`lib/scan-pane.ts` holds the pure rules (`peopleDestination`, `backAction`).
An empty detail pane (no scan yet, no activity selected) shows `PanePlaceholder`, a
ContentUnavailableView-style symbol, headline and line that fade out when a result replaces them.
The scanner surface (`NfcScannerSurface`) doesn't scroll at the standard text sizes: it measures its
own height, takes off the bar, the title and the tab bar, and `surfaceFit`/`readerFit` (`theme/layout-screens.ts`) switch to a dense stats line and
a row of icon-over-label actions, then shrink and hide the reader symbol, instead. At accessibility
text sizes every part keeps its natural height and the surface scrolls under the bar (`topInset`),
so the actions can always be reached (#1906). `useNativeBarClearance` gives `topInset`: beside a side
column the top inset is 0 but the native bar still stands lower, so there its own height counts (#1921).
`WashPage` starts there too, or its open search covered the title on a folded Duo (#2018). On
tablet-width windows without NFC, the availability message and alternative
actions stay together below the stats.
Actions side by side go through `ScannerActionRow`, never through one `ScannerActionButton` per
column: a long label ("Introducir código manualmente") wraps and every button takes the tallest
height. On iOS the row is a single SwiftUI `Host`, since separate Hosts size themselves alone (#1895).
The compact row draws the icon above the label on both platforms and never shrinks the text. It is
56 pt with one line of label and 74 pt with two, icons and first lines level. On iOS its label stops
growing at 17 pt (`xxLarge`), the size React Native gives it on Android at the largest standard
setting; accessibility sizes use the column instead. A third of a narrow pane
only holds short words, so the manual entry action reads "Teclear código" there instead of
"Introducir código manualmente"; a word over eight letters would be split (#1907).
Sheets retain their own content cap. The tree is identical at every width, so fold, unfold and window resizing never
remount the navigator or lose a draft; `test/ui/adaptive-layout.test.tsx` covers it.

A list pane with a native bar is at least `NATIVE_SEARCH_PANE_MIN` (388 pt) wide: UIKit never makes an
open search field narrower than 280 pt, and in a narrower bar the field ran off the display's leading
edge (#1922).

### Asymmetric safe areas

 On a foldable iPhone the system status indicators and
the Dynamic Island run down one side and the horizontal insets differ by pose, and
a plain `ScrollView` never insets for them. Foreground content is padded per edge:
root screens through `contentStyle` in `app/_layout.tsx`, each tab's Stack through
`useTabStackScreenOptions` (`components/navigation.ts`; the foldable `TabSlot` stays
unpadded so the system can move its native bars into the column; Android pads
`TabSlot` itself; a Stack nested in a tab's Stack pads its own screens the same way and its route
in the parent takes no side padding, or its bar is cut at the column and stays horizontal, #1915), sheets through `SheetFrame` (which measures the
sheet's own safe area). Backgrounds still fill the display. The DEV badge clears the
same side.

### Auth and status screens

 `AuthScreen` (`components/auth-ui.tsx`) centers its form with
`authFrameExtra` (`lib/auth-frame.ts`): on the window beside the system's column, or on the
first page of a book pose (the crease is in window points; a left column is subtracted because
the screen's content starts after it). Rule: that extra and the 24 pt gutters pad a full-width
frame *outside* the form's 440 pt cap, never the capped View itself. Padding the capped View instead collapses the form to nothing in the iPhone Duo book pose. The extra also assumes the
side column is already padded, as the root Stack's `contentStyle` does for sign-in; screens drawn
instead of the Stack (session restore/offline, pending removal, maintenance, upgrade) get the
same padding through `StacklessScreen` in `app/_layout.tsx`, or their form straddled the crease.
`test/ui/auth-frame-layout.test.tsx` lays out both variants for book, flat, iPad and phone windows.

### Vertical tab bar

 Apple moves bars to the side wherever it reserves a column
(outer display, inner display in landscape, the outer edge of a Split View half) and
keeps horizontal bars on the inner display in portrait. On a foldable iPhone with
Liquid Glass, `modules/system-tab-bar`'s `SystemSideBar` hosts a `UITabBarController`
over the whole window, so UIKit places the column around the camera: the direct tabs
are `UITab`s, and the overflow is a separate prominent tab (iOS 27) whose `UIMenu`
opens from it. It takes touches only on its tabs. The controller is attached and
sized only at layout, never on entering the window, by autoresizing or to an empty size. A page
covered while the phone unfolds comes back with its old size and grows in the same pass, and UIKit
drops the column of a controller narrower than the window until the next resize (#1923). The overflow's menu button must
already stand over that tab before the touch: a button moved there on press opens its
menu in the window's top corner. It is used only while the system reports a vertical
bar edge. Android, older systems and binaries without the module use the JS
`VerticalTabBar` (symbol only, overflow circle underneath); the number of direct tabs
follows the height left below the indicators (`routerTabBarVerticalBudget`).
iPad and the iPad app on Mac keep bottom tabs as the window changes size, and have no side column
(`theme/fold-region.ts`), although a resized iPad window reports a bar edge. The
Mac path ignores UIKit’s vertical-bar trait because it can promote the side-bar
controller to a top tab bar that overlaps the screen header.
Other iOS landscape windows at least 600 pt tall without a system column keep a 64 pt
leading column. Native navigation bars in foldable tab screens span the full window,
so the system moves their icon items (back, bell, add, edit) into the same column,
above the tab bar; custom views in a toolbar (the filter) stay horizontal.

### People finder hides the tab bar

 The people finder (`scan/people`,
`activities/people`, `others/people`) hides the bar; Back restores it. The embedded
finder pane beside the scanner keeps it.

### Closing a search

 The iOS 26 close button dismisses the search controller and
empties the field without a cancel or text-change event, so lists stayed filtered.
`patches/react-native-screens@4.31.0.patch` reports the empty text when the controller is
dismissed, also when the keyboard was already gone (#1908); keep it when upgrading until
upstream does.

### A search that changes header

Schedule's search is in the route header on a narrow window and in the list pane's own on a wide one,
so unfolding the Duo mid-search replaces the field, and a new one starts empty over a list that is
still filtered (#1908). `headerSearchOptions` takes `getInitialText` for a screen that does this:
`patches/expo-router@57.0.21.patch` opens the new field with that text, once its stack is on screen.
A search collapsed into its button refuses the keyboard, so `focus` in the `react-native-screens`
patch opens it through its controller.
Screens that keep one header, such as Gallery, do not need it.

### System behavior kept

 `MainActivity` already declares
`configChanges="...|screenSize|screenLayout|smallestScreenSize|orientation"`, so
resizing never recreates the activity, and `windowSoftInputMode="adjustResize"`.
Insets come from `react-native-safe-area-context`, per edge.

### Bar color

 The navigation theme paints the same page background behind
floating bars and sidebars, avoiding a visible seam with the navigation library's
default canvas on iPad and Duo. Every page draws its own title
([page titles](./ui.md#page-titles)) under `fixedScrollHeaderOptions`
(`lib/screen-header-options.ts`): a transparent bar with the native soft
scroll-edge blur, clear at rest and blurred under scrolling content, without a permanent material
background. The scroll view stays first in the native descendant chain. The
two-pane Schedule on iOS Liquid Glass mounts each column as its own native stack (`PaneNativeStack`) and hides the route header (H4, H55): the list pane's bar holds the filter menu
and the native integrated search beside the title; the detail pane's bar holds the alerts and add
items (passed as `barItems`). The route header stays hidden in every window, a folded Duo included: a
visible route header there inset the nested stacks and pushed the list bar off screen, so no pane
position depends on a header height. Android and iPad on Mac draw the bar of each column.

### Fold and island (iOS 27.1)

 `modules/fold-region` reads `UIView.reservedRegions(kind:)`
for the key window: `getPose()` asynchronously returns the fold, Dynamic Island and vertical-bar
edge in window points; regions are `null` before iOS 27.1 or when none is active. Moving the hinge
changes neither window size nor traits, so an invisible view under the app holds a
`UIHingeInteraction` and reads the bar edge and the regions in `layoutSubviews`, which UIKit runs
again when they change; the scene's `effectiveGeometry` covers a Split View swap. The module emits
only a pose that changed. JavaScript subscribes to those events and reads the initial/resized pose asynchronously,
so layout never waits synchronously for UIKit while a sheet is being presented. In Split View the
left app gets the column on its left edge while its safe-area insets stay 0, so `useSideInsets`
(`lib/vertical-bar-edge.ts`) folds a 64 pt column into the insets from that edge. The profile avatar's
collapse uses the island region as its morph target; when that sits in the side column, off the
page's axis, it drains into the top edge instead (see [the profile page](./profiles.md#the-profile-page-h7-h55-935)). Schedule mounts its
`ScrollViewMarker` only with its list: the native marker aborts the app when it finds no scroll
view below it, which crashed the Duo's two-pane Schedule while the bar was being measured. `theme/fold-region.ts` has `useDivisionRegion()` and `AdaptiveFrame` spans both pages of a vertical fold (book pose) and Schedule and Gallery put the list before the crease and the detail after it (`bookCrease()`, `listDetailLayout(..., crease)`). The list pane's width glides to the crease with `useAnimatedPaneWidth` (`lib/use-animated-pane-width.ts`, `motion.duration.base`, no animation on first render, a snap under reduced motion) in Schedule, Activities, Scanner and Gallery, instead of jumping. The hook also returns the target as a plain width, so the pane keeps its size if Reanimated's first update is lost while the Duo unfolds (#1908). In every two-pane screen the detail pane starts after the crease (`marginLeft: gutter`, then the divider hairline), so the crease reads as the hinge in page colour and the activity wash begins exactly at the hairline; without a crease the gutter is 0 and the panes touch. A horizontal

### Freezes while unfolding (iOS 27)

Unfolding rebuilds the two-pane screens, so the main thread and the JS thread measure text at the
same time. UIKit's search field leaves a main-queue observer on its text storage after both are gone;
when React Native's JS thread creates a storage at that address, it waits for the main thread while it
holds the text-measure lock the main thread needs, and the app never answers again (#1898).
`modules/text-storage-observers` removes a text storage's observers when the storage is freed. It covers
every screen, since any resize, rotation or synchronous layout can meet the same lock. The lock itself is
in React Native's core, which is prebuilt on iOS, so `patches/` cannot change it: delete the module once
the app ships a React Native with [the upstream fix](https://github.com/react/react-native/pull/59614).
`test/text-storage-observers.test.ts` proves the wait and the fix on a Mac; elsewhere it only checks that
the module is linked.

To diagnose a freeze, run `sample <pid>` on the simulator app: this one shows
`TextLayoutManager::measure` waiting on a mutex on the main thread and `NSOperation waitUntilFinished`
under `NSTextStorage processEditing` on the JS thread.

### Full-bleed backdrops and sheets

A backdrop reaches the display's edges on every device and only the content keeps its reading width (#1894). Three things cut it short, so a new one goes through the shared piece for each: a page padded for the side column (draw the base wash in `SideBleed`), a scroll view on that page, which clips a hero drawn inside it (`useScrollBleed` gives the scroll view the column and hands the padding back to its content), and a width cap above it (never put a hero inside `readable.content`; the ticket's stage is painted by `RevealOverlay`, behind the capped frame). `test/ui/painted-span.ts` measures the stretch a view really paints; assert it for a new hero. When the content container is itself the reading column (`WashPage`, onboarding, the gallery), `useScrollBleed().column(readable.content)` keeps the column's width and place. It hands back the padding the route gave, so a `WashPage` route keeps the Stack's padded `contentStyle`: without it the rows ran under the clock and Back (`test/wash-page-routes.test.ts`, #2018). A horizontal strip (`ImageStrip`) runs under the column too, so its page's scroll view has to bleed (#1916).

`SheetBar` adds no side inset: every sheet's frame already stands beside the column, and a second offset put the action over the title on a folded Duo (#1917).

Full-bleed backdrops (sign-in, update required, onboarding) draw through `SideBleed`, which runs the wash under the system's side column (a folded Duo's hinge bar) and overshoots so the window clips it; `AdaptiveFrame` and `withSheetFrame` take `fill` so those screens skip the readable-width cap and the wash reaches every edge. The Schedule detail pane's wash and category mark span the whole pane while its text stays in a 760 dp column, and its scrolled title sits on the soft `TopEdgeBlur`. Sheet routes (`/form-sheet`, `/glass-sheet`) inset their content from the side column in `NativeFormSheetScreen` and mark it with `SideInsetsAppliedContext`, so floating controls inside do not offset twice; content sheets stay compact cards on every window (`SHEET_SIZE` in `components/navigation.ts`: only creators and editors are whole-screen), so a wide window never stretches a few options; the whole-screen form card (`FormCard` in `components/form-card.tsx`: the `/form-screen` route, and the `RisingFormCard` routes `help-desk/new-request`, `networking-profile` and `helper-profile`) bleeds under the column, drops its own top radius once it rests (the display's corners clip it), centres its grabber on the area the column leaves (`immersiveHeaderFrame`) and its forms pad by `useSideInsets`, with floating controls placed at `useCardChromeTop` (status bar plus a corner allowance beside a side column). `StepNavigationRow` keeps each button independent and draws them with `ActionButton`; the primary button fills the row when there is no back button.
fold (laptop or tabletop) is not avoided: the whole display stays available so lists scroll to the real bottom edge. Schedule and Gallery
show list and detail side by side on expanded windows (840 dp and up). The module is a native dependency: it needs a
rebuilt development client, and without it every call reports "no region".

### Other foldables

Other foldables (Android, Samsung, Pixel, Xiaomi, Honor): the size classes, the 720 dp
readable column, the orientation policy (no portrait lock on a 600 dp+ or squarish display),
per-edge content padding and the side-region tab bar are driven by window size and safe-area
insets, not by a device model, so they apply wherever the platform reports those values.
The iOS 26 toolbar items (`EntryBackToolbar`, symbol buttons) are iOS-only; Android keeps its
own headers. Untested on a device or emulator so far (no Android foldable run yet).

Not built: a Jetpack WindowManager fold feature for Android (React Native exposes none; it would need a
native module over Jetpack WindowManager `FoldingFeature`), two-pane list/detail
layouts for expanded windows, and dual-screen devices that span a hinge (Surface Duo).
The iPhone Duo guidance in the third-party skills is iOS 27.1-specific and was used
only for its framework-neutral principles.
