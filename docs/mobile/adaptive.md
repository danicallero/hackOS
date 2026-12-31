# Foldables and large screens

How the app fits phones, foldables, tablets and Macs (H55). Nothing asks for a device model or a fold posture:
layouts depend on the window the app has now, its safe areas and the regions the system reports.

- [Sizes and orientation](#sizes-and-orientation)
- [Columns and panes](#columns-and-panes)
- [Side column](#side-column)
- [Fold and island](#fold-and-island)
- [Full-bleed backdrops and sheets](#full-bleed-backdrops-and-sheets)
- [Bar color](#bar-color)
- [Search](#search)
- [Scanner](#scanner)
- [iPad and Mac](#ipad-and-mac)
- [Freezes while unfolding](#freezes-while-unfolding)

## Sizes and orientation

All breakpoints are in `theme/window-size.ts`:

| Window | Meaning |
| --- | --- |
| Under 600 dp wide | Compact: phones, the outer display of a foldable |
| Under 840 dp | Medium: the inner display of a Galaxy Fold in portrait |
| From 840 dp | Expanded: tablets |
| From 700 dp | Six tabs. A Fold's inner display in portrait, about 673 dp, keeps the phone bar |
| Android, from 640 x 600 | List and detail side by side |

A resize, a fold or a rotation never mounts the navigator again and never loses a draft.

**Orientation.** `app.json` does not lock portrait: Android 12L and later would show the app with black bars on
an unfolded display, and Android 16 ignores the lock there. `theme/screen-orientation.ts` locks portrait while
the display's short side is under 600 dp and its long side is at least 1.6 times the short one. It looks at the
physical display, so split screen does not change it.

## Columns and panes

- Reading content is at most 720 dp wide, or 960 on expanded windows, staff lists included. Only a grid, which
  adds columns, fills the window. The navigator always has the full window and each screen limits its own column
  (`useParticipantLayout`, `useReadingColumn`).
- Schedule, the scanner and the project gallery are a `TwoPane`. `useTwoPane()` says whether both panes fit
  (`enabled`), whether each has its own native bar (`native`), the width of the list and where the crease is.
  `scripts/check-patterns.mjs` rejects `listDetailLayout` anywhere else.
- The list keeps its place in the tree at every width. Its title, Back, filter and search are in its own bar.
  An empty detail shows `PanePlaceholder`.
- With native bars each pane is its own stack (`PaneNativeStack`) and the route's header stays hidden at every
  width. A visible one would move the nested stacks and push the list's bar off the screen.
- A list pane with a native bar is at least `NATIVE_SEARCH_PANE_MIN` wide, because UIKit never makes an open
  search field narrower than 280 pt (#1922).
- `AuthScreen` limits its form to 440 pt. The margins go outside that limit: inside it, the form collapsed to
  nothing on an open iPhone Duo.

## Side column

A foldable iPhone moves its bars and indicators to one side: always on the outer display, and in landscape on
the inner one. That makes a large safe area on one side only, and a plain `ScrollView` does not leave room for it.

| What | How it leaves room |
| --- | --- |
| A root screen | `contentStyle` in `app/_layout.tsx` |
| A tab's stack, or a stack nested in it | `useTabStackScreenOptions`. The parent's route takes no side padding, or the nested bar is cut (#1915) |
| A sheet | `SheetFrame` |
| A screen drawn instead of the stack (session, maintenance, update) | `StacklessScreen` |
| Android's vertical bar | `ANDROID_RAIL_COLUMN_SIZE`, 76 dp |

In Split View the left app gets the column on its left while its safe area stays 0. `useSideInsets` adds 64 pt
there, from the edge the system reports.

### Vertical tab bar

| Where | Bar |
| --- | --- |
| A foldable iPhone with Liquid Glass, while the system reports a vertical bar | `SystemSideBar` of `modules/system-tab-bar`: a `UITabBarController` over the window, so UIKit places it around the camera |
| Android foldables in a compact squarish window or with two panes; older iOS; a landscape iOS window at least 600 pt tall | Our own `VerticalTabBar`, with symbols only. The height left decides how many tabs fit, at most five |
| iPad, and the iPad app on a Mac | None: the bar stays at the bottom, even though a resized iPad window reports a bar edge |

Two traps of the system one:

- It is attached and sized only during layout. A page covered while the phone unfolds comes back with its old
  size, and UIKit drops the column of a controller narrower than the window (#1923).
- The menu button of `Others` must be over its tab before the touch, or its menu opens in the window's corner.

The navigation bars of the tabs use the full window, so the system moves their icons to the column. A custom
view in a toolbar stays horizontal.

## Fold and island

`modules/fold-region` reads the fold, the Dynamic Island and the edge of the vertical bar from iOS 27.1, in
window points. Without the module, or on older systems, every region is `null`.

- Moving the hinge changes neither the window nor its traits, so the module watches a hinge interaction in an
  invisible view and sends only the changes. JavaScript reads the first value asynchronously: waiting for UIKit
  could block while a sheet opens.
- **A vertical fold** (open like a book): list and detail go one on each page, and a form on the page with more
  room. The list's width moves to the crease with an animation, or at once with Reduce Motion.
- **A horizontal fold** is not avoided: lists use the whole display.
- The photo of a profile shrinks into the island when it is at the top, and into the top edge when it is in the
  side column or there is none, as on iPad ([profiles](./profiles.md#the-profile-page-h7-h55-935)).
- `ScrollViewMarker` is only mounted together with its list. With no scroll view below, it closes the app.

Android reports no fold: React Native has no API for it, and we have not written a module over Jetpack
WindowManager.

## Full-bleed backdrops and sheets

A backdrop reaches the edges of the display and only the content keeps its reading width (#1894). Three things
cut it:

| What cuts it | Use |
| --- | --- |
| The page leaves room for the side column | `SideBleed` for the wash |
| A scroll view clips what is inside it | `useScrollBleed`, which gives the scroll view the column and returns the padding to its content. A page with an `ImageStrip` needs it too (#1916) |
| A width limit above it | Never put a hero inside `readable.content`. `AdaptiveFrame` and `withSheetFrame` take `fill` |

- When the container is itself the reading column, use `useScrollBleed().column(readable.content)`. A `WashPage`
  route keeps the stack's `contentStyle`, or its rows go under the clock (#2018).
- `SheetBar` adds no side padding: the sheet's frame already stands beside the column (#1917). A route sheet marks
  it with `SideInsetsAppliedContext`.
- Content sheets stay compact on every window (`SHEET_SIZE` in `components/navigation.ts`). Only creators and
  editors fill it.

`test/ui/painted-span.ts` measures the width a view really paints: use it for a new hero.

## Bar color

The navigation theme paints the page's background, so no seam shows around floating bars. Every page has a
transparent bar (`fixedScrollHeaderOptions`) with the system's soft edge, clear until something scrolls under it.
The scroll view must be the first in the native tree for that edge to work.

## Search

Our patches of `react-native-screens` and `expo-router` fix two problems of the native search; keep them when
upgrading until upstream does (#1908):

- iOS 26's close button empties the field without telling React, so the list stayed filtered.
- Schedule's search is in the route's header on a narrow window and in the list's bar on a wide one. Unfolding
  while searching creates a new field, which `getInitialText` in `headerSearchOptions` fills. Screens with one
  header do not need it.

## Scanner

- With two panes the reader stays on the left and the scanned person opens on the right; a new scan replaces the
  person, and Android's Back clears the pane. `lib/scan-pane.ts` has the rules. On a compact window it pushes
  `scan/person/[id]`.
- The people finder opens over the scanner's pane only. As a page of `Others` it hides the tab bar.
- `NfcScannerSurface` does not scroll at standard text sizes. It measures its height and first makes its figures
  and actions denser, then shrinks the reader symbol, then hides it (`surfaceFit`, `readerFit`). At accessibility
  sizes everything keeps its height and the page scrolls (#1906).
- Beside a side column the top safe area is 0 and the native bar still has height: `useNativeBarClearance` gives it
  (#1921).
- Buttons side by side go in one `ScannerActionRow`, so all take the height of the tallest (#1895). The narrow row
  uses a shorter word for manual entry, because a word of more than eight letters would be split (#1907).

## iPad and Mac

- `modules/hardware-shortcuts` gives Command+1 to 9 for the destinations in order and Command+, for Account.
- The iPad app on a Mac has no Liquid Glass bars in its panes and ignores the vertical bar edge, which would turn
  the side bar into a top one over the header.

## Freezes while unfolding

Unfolding rebuilds two-pane screens, so the main thread and the JavaScript thread measure text at the same time.
UIKit's search field leaves an observer on its text storage after both are gone. When React Native creates a
storage at that address, each thread waits for the other and the app never answers again (#1898).

`modules/text-storage-observers` removes the observers when a storage is freed. The lock is in React Native's
prebuilt core, which a patch cannot change: delete the module when the app has a React Native with
[the upstream fix](https://github.com/react/react-native/pull/59614).

To recognise it, run `sample <pid>` on the simulator's app: the main thread waits in
`TextLayoutManager::measure` and the JavaScript thread in `NSTextStorage processEditing`.
