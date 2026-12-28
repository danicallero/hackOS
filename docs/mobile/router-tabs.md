# RouterTabs: the tab bar component

The custom tab bar of the app (H55): what `components/router-tabs.tsx` owns, what its adapter
`components/opaque-router-tabs.tsx` owns, its geometry and its traps. Which tabs each person gets is in
[shell.md](./shell.md) and the vertical bar of foldables in [adaptive.md](./adaptive.md#vertical-tab-bar).

It exists because the system's tab bar cannot do what the app needs on every platform: a separate `Others`
circle that opens a menu, and one look on iOS and Android.

## Two layers

| Layer | Owns |
| --- | --- |
| `RouterTabs` | Registering the routes, drawing the direct tabs, material, gesture, selection, safe-area insets |
| `OpaqueRouterTabs` | Capabilities, texts, symbols, which tabs are direct, the `Others` menu and where it navigates |

`RouterTabs` knows nothing about capabilities or texts. Props are documented by their types.

- `routes` is the complete registry, always the same: Expo Router needs every route mounted from the first
  render, also those only `Others` opens. Change `tabs` and the menu, never `routes`.
- `RouterTabs` does not move extra tabs to `Others`. The adapter decides, and development builds warn when
  there are too many.
- `overflow` is the drawn control; `systemOverflow` is the same menu as data, for the system's side column.
- `fallbackTheme` is for a dark screen while the system is light, where the bar is opaque.

## What draws it

| Platform | Bar |
| --- | --- |
| iOS 26 and later | A system `UITabBar` (`modules/system-tab-bar`, #1360), so glass, press, drag, long press and accessibility are UIKit's. `Others` is a separate circle 8 pt to its right |
| iOS 26 with a side column | A `UITabBarController` over the window, with `Others` as a separate tab |
| Android 12 and later | Our own bar with a live blur of the page |
| Older systems, or a build without the module | Our own bar, opaque |

In light mode the outer glass is `regular`, because clear glass loses its edge on a light page.

## Interaction

- A tap runs Expo Router's own press, so each tab keeps its stack and a second tap scrolls to the top or, in
  Schedule, returns to the current activity. A screen listens to `tabPress`.
- `onTabSelect` fires only when a drag ends on another tab. Use it for haptics, never to navigate: the bar
  already does, and the route would change twice.
- In our own bar one gesture covers the group: the lens follows the finger and the tab changes on release, on
  the cell under the finger. The animation never delays the navigation.
- With Reduce Motion the lens still follows the finger, and arrives without an animation.
- Each tab is a pressable with role `tab`, its label and its selected state. `Others` says the open section and
  its selected state. The drag is never the only way to change tab.
- While a section of `Others` is open, the circle keeps its size and material and shows that section's symbol.

## Geometry

| Window | Height | Inner padding | Tabs with `Others` | Tabs without |
| --- | --- | --- | --- | --- |
| Under 700 | 64 | 8 | 4 | 5 |
| 700 or wider | 56 | 6 | 6 | 6 |
| Side column | Fits the height, at most 5 | | | |

The bar floats over the content, so a page gives room at its end:

| Hook | Use |
| --- | --- |
| `useRouterTabBarBottomInset()` | Bottom padding of a list |
| `useRouterTabBarScrollBottomInset()` | The same, for a scroll view with `contentInsetAdjustmentBehavior="automatic"`: UIKit already adds the safe area |
| `useRouterTabBarInsets()` | Placing something above the bar: `tabBarBottomPadding + tabBarHeight` |

They already include the safe area. A second fixed padding is the usual cause of a list that ends too high. On
Android the bar can enter the gesture area but never covers the three system buttons (#1997).

## Problems

| Symptom | Cause |
| --- | --- |
| "Couldn't find any screens for the navigator" | A route was registered conditionally, or `TabSlot` and `TabList` are not direct children of `Tabs` |
| Taps work and dragging does not | A parent gesture takes the touch |
| `Others` stacks the same screen several times | The menu used `push`. Sections use `replace` |
| A list ends behind the bar | It does not use the inset hooks |
