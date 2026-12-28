# Mobile navigation and tab bar

Tabs, overflow, back behavior and the tab bar itself. Workspace and tab mapping across surfaces: [`navigation.md`](../design/navigation.md).

## Navigation & tabs

Every tab route stays registered for every account, so each hidden tab stack checks its own capability: Scanner requires an accreditation, presence or activity scan capability (including the wildcard), Queue operations `queue:operate`/`queue:admin`, and Help desk any help desk capability. Unauthorized entry redirects to Schedule before mounting the stack, including gesture navigation and deep links (H8, H22, H55). The `(tabs)` layout sets `initialRouteName: "schedule"`, so a tab-level back (the dock swipe, `safeBack` at a tab root, Android back) returns to Schedule; without it Expo Router orders routes by name length and the hidden `scan` route comes first.

The reusable component contract is documented in
[`docs/mobile/router-tabs.md`](router-tabs.md). This section documents only the
hackOS adapter: capability policy, localized destinations, and the native
`Others` menu. Keeping those concerns separate is what lets the tab shell be
distributed to other Expo Router apps without importing hackOS code.

### Tab set

`lib/tabs.ts` (`primaryTabs`/`overflowTabs`) — pure functions mapping
`me.capabilities` (including `queue:status`) and `me.hasQueueItems` to the
custom tab bar;
see `docs/design/navigation.md` for the
full model. Every platform uses `components/opaque-router-tabs.tsx` through
the reusable `components/router-tabs.tsx` shell: iOS 26+ renders Liquid
Glass surfaces, Android 12+ blurs the page behind the same geometry, and
earlier versions of both use solid surfaces. Five total destinations are shown directly on compact
layouts; tablet-width layouts can place up to six before using `Others`,
whose bar surface and circle become 56pt instead of 64pt. With no scan
capability, Schedule, Diary, and Account are direct; Queue
joins them for accounts with `queue:status` even before the first queue
entry so the empty state and tutorial are available. Other accounts see
Queue only when they have an actual queue entry. `queue:status` is assigned
through the configurable role-permission editor, never inferred from a role
name. For
`ACCREDIT_SCAN`/`PRESENCE_SCAN`/`ACTIVITY_SCAN` (or the
admin `*` wildcard) holders, the daily tools take the bar — Schedule,
Scanner — and Queue,
Diary, Account, and any secondary operations join them directly while five
fit, moving to Others only beyond that.

Queue-only
operators instead get Queue operations in the primary bar; scanner
operators with queue access find it in Others, preserving Scanner's direct
placement.

### Wallet entry

Wallet is not a tab: a
glass capsule at the top-left of Account's scrolling content, with the wallet
symbol and the word Ticket (`RolePill`, the shape the holder's role takes on the
wallet stage), opens it (H28), as does the wallet button in Contacts. The capsule
scrolls away with the content on both platforms, and where it would touch the
centered avatar (a narrow phone, large text) the avatar starts below it
(`accountAvatarDrop`). Beside a side column or on iPad it is a native toolbar
item, which shows only the symbol and carries Ticket as its accessible name. `components/account-wallet.tsx` shows it in a
transparent modal over the whole display: a card grows out of the button into
the wallet and folds back into it, and the QR modules spread from the center
(`components/reveal-qr.tsx`). Reduce Motion fades instead. Pulling the dark
stage down shrinks it with the finger and, far or fast enough, closes it. Native toolbar
buttons cannot be measured, so their position is computed
(`lib/wallet-reveal.ts`). The pass is shown on a dark stage
(`components/wallet-immersive.tsx`): the holder's role and the close
control on the right, the Ticket/Badge control, a white card
with the code, the app mark and the holder's name, the platform wallet button,
and the holder's role opposite the close button. Android's system
back also closes it.
The wallet has no route: this modal is the only way in, from Account or Contacts.

### Account photo

When the signed-in person has an account photo (#934), the direct Account
tab shows it instead of the person symbol, with a ring in the tab tint when
selected, and the Account screen header shows it in place of the initials.
On a compact phone a participant's Account sits behind Others, so the Others
circle shows the photo filling the whole circle, with no ring, while Account
is open. The signed-in person's own photo is cached on disk (`persist` on
`PersonAvatar`/`useApiImage`, cleared on sign-out) so it still shows offline;
every other person's photo stays memory-only.
Tapping the Account avatar (or the one at the top of the networking profile
editor) opens a native menu (#934): Take photo, Choose from library and, when
a photo exists, Remove photo (`components/profile-photo-menu.tsx`, one hook
`lib/use-profile-photo.ts`). Pulling the page down enlarges the photo (see [profiles](./profiles.md#the-profile-page-h7-h55-935)). The picker crops square (`allowsEditing`), then
`lib/profile-photo.ts` re-crops the center square, downsizes to 1024 px and
re-encodes as JPEG at 0.8, far under the API's 5 MB cap, and posts it as
multipart `file` to `POST /api/me/photo` (removal is `DELETE`), each attempt
under its own `Idempotency-Key`. The avatar shows a spinner meanwhile and
`/api/me` is refetched afterwards: the API answers a new `?v=` route, which is
also part of the image cache key, so every avatar reloads. Failures show a
localized alert (denied camera access, rejected image, account being removed
= 409, generic); the API has no other profile lock. `expo-image-picker`
(config plugin in `app.json`, iOS usage strings; Android needs no extra
permission) and `expo-image-manipulator` provide the native pieces.
`components/person-avatar.tsx` loads the private `/api/users/:id/photo` route
with `expo-image` and the session cookie as a request header (`useApiImage`;
React Native's own `Image` drops that header on Android, `expo-image` sends
it) and keeps the mascot until it has drawn or if it cannot load. The items inside the native `Others` dropdown
keep SF Symbols: UIMenu/Android menu items accept symbol names, not an
authenticated remote image.

### Profile source

`app/(tabs)/_layout.tsx` — reads capabilities from a shared `/api/me` fetch
(`lib/me-context.tsx`, `lib/use-me.ts`) and keeps the custom RouterTabs shell
mounted while the profile revalidates. Every route stays registered in the
hidden `TabList`; only the direct buttons and, when needed, the separate
Others circle are capability-driven. The fetch refetches on app foreground, so a
capability change made elsewhere (web admin) shows up without a reinstall
(H55's explicit acceptance bar). `useMe` only surfaces `loading: true` while
it is unknown whether someone is signed in (`docs/mobile/auth.md`); a foreground
revalidation of an already-loaded profile — including the `inactive ->
active` blip iOS sends when Control Center, Notification Center, or the app
switcher briefly covers the app — refreshes quietly instead. The tab layout
mirrors that split (`meLoading && !me`), so a background revalidation never
flashes Schedule over the selected tab.

### Others pseudo-tabs

The entries inside the native `Others` dropdown (Account for participants;
eligible personal Queue, Diary, Account, and Queue operations when a scanner
operator has queue access — routes under `app/(tabs)/others/`) are intentionally
pseudo-tabs (`lib/operations-navigation.ts`):

- Selecting the pseudo-tab whose section is already on screen is a no-op, except
  Account returns from a settings child to its profile root.
- Changing pseudo-tabs always uses `replace()`, never `push()`, so repeated
  selections do not stack duplicate queue/diary/account screens.
- Deeper screens inside a section (e.g. the person drill-downs) still push
  normally on top of that section's root.
- Route matching must normalize Expo Router route groups first, because
  `usePathname()` may return `/others/...` while tests and typed hrefs still
  use `/(tabs)/others/...`.
- `OVERFLOW_TAB_KEYS` plus the descriptor maps in `lib/overflow-tabs.ts` are
  the only destination registry. `lib/operations-navigation.ts` derives its route
  union and section matching from that registry; never duplicate the list or
  cast a new route into the helper. Exhaustive tests iterate every registered
  destination so a future pseudo-tab cannot silently inherit another
  section's `noop` behavior.

Do not re-implement these as plain `push()` calls or stack-style route launches: that regresses the back stack and duplicates overflow pages.

## Tab bar rendering

The custom tab
bar is an absolute overlay, so the screen keeps its full-height content and
the list can pass behind the translucent Liquid Glass surface (a live
blur on Android 12+, opaque on earlier versions). In light mode the hackOS adapter uses the native
interactive `regular` material for the outer tab surface, preserving the
visible liquid-glass rim used by the app's other floating controls; dark
mode keeps the clearer material. On iOS 26+ the horizontal bar's direct group is a standalone system `UITabBar`
(`modules/system-tab-bar`, #1360), so the glass, the pressed lens, drag,
long press, large content viewer and tab accessibility are UIKit's own; the
overflow circle stays a separate control 8 pt to its right, as tall as the
bar's glass (62 pt on iPhone, 44 pt on iPad, where the bar and the circle are
centered together; the view reports the glass through `onGlassLayout`), and
without overflow the system bar stands alone. A system
selection runs the same `TabTrigger` press as a tap on a JS cell (reselect
actions and haptics included), and the selected item follows the route (none
while an overflow destination is open). The account tab shows the photo, or
the mascot, as a round untinted image. It needs a native rebuild.

**JS bar** (Android, iOS < 26 and binaries built before the module; the side column is under [Vertical tab bar](./adaptive.md#vertical-tab-bar)).
Its direct surface is one native gesture
surface: it owns every touch from touch-down (the cells' Pressables still
receive the touch, so they ignore press and long press while the lens is
shown; VoiceOver and keyboard activation still use them). The lens swells slightly with the bar while a finger is down, glides to the
finger, follows it in both directions, and lands on the cell under the
finger; a tap on a distant tab travels the same way. Lift, travel and
landing run on the UI thread from shared values. The tab switches on release
(tap or drag) and the lens settles alongside; the animation never holds the
navigation back. A tap or held press
without movement runs that cell's normal press, a drag only switches, while
the
separate Others circle remains its own menu (native `MenuView` on iOS; a
hand-rolled card matching that look on Android — see `navigation.md`). On the native-search path, `allowToolbarIntegration` is disabled so `integratedButton` stays in the header instead of being adopted by the custom bottom bar.

The tab shell
publishes `useRouterTabBarInsets()` from `lib/router-tabs-inset.ts` (the
reusable shell contract is documented in
[`router-tabs.md`](router-tabs.md)):
`contentBottomInset` is the reusable safe clearance for scroll endings and
`tabBarHeight`/`tabBarBottomPadding` can position floating controls above the
bar. Scroll views that retain iOS automatic inset adjustment use
`useRouterTabBarScrollBottomInset()` so UIKit's bottom safe area is not counted
twice.

## Back navigation (H55, H18-H20)

The Schedule, Scanner,
My Projects and Account stacks declare a route anchor, so opening a child
from a notification or cold deep link retains its owning screen underneath.
Top-level tabs keep their normal tab navigation. Selecting Account (by a
tap, tab scrub, shortcut or overflow menu) returns to the account profile,
rather than restoring a previously opened notification setting. Project and challenge routes
also keep their explicit native back toolbar while loading, after an error,
and when displaying public read-only content. Embedded detail panes omit that
route-level control; their list owns selection. A directly opened gallery
project returns to Gallery, while a private project returns to My Projects.
Live Activities preferences also render an entry back toolbar for direct openings
(#966). On foldable iPhone this is a native symbol item in the system vertical
bar; when stack history exists the native back item remains in charge. Entry
toolbar actions replace with the owning page rather than popping unrelated
parent-tab history.

UIKit gives the back button it draws in iPhone Duo's side bar no accessibility
label, so our `react-native-screens` patch sets one on the previous page's back
item: its title. Every page therefore needs a title even when the header shows
none (#1974). That button item must
have no title: with one, even an empty one, UIKit ignores the chevron-only mode and
draws the previous page's name over this page's title, or leaves its row of the
long-press menu blank.

The root iOS back recognizer covers side navigation and the bottom dock outside child stacks; native stacks retain their content gesture. A dock back swipe never starts inside the direct tab group: the group's gesture activates on touch-down and blocks it, so drags there always scrub; outside the group the dock still accepts the back swipe. It rejects vertical drags and short horizontal movements. 

## Android window adaptation

Android navigation responds to the current window. Compact passport proportions use a rail; tall covers keep the phone bottom bar. Opened windows at least 640 × 600 dp use list/detail panes, including portrait folds; narrower or short landscape windows keep one pane. This is window geometry, not physical hinge occlusion detection. The overflow hub uses the same visible-tab budget as the bar, lists only hidden destinations, and redirects to Account when none remain.

## True top on iOS (#935)

Under `contentInsetAdjustmentBehavior="automatic"`
a page rests at a negative offset (the status bar, plus any native header),
but `useScrollToTop` scrolls to y 0, and iOS clamps programmatic and restored
offsets to the raw `contentInset` (0). A tab re-press or a return to the app
(e.g. back from the browser) therefore left the page that far below its top.
Scroll-to-top screens use `useTrueTopScroll(ref)` (`lib/use-true-top-scroll.ts`)
instead of `useScrollToTop(ref)` and spread its `scrollProps`: it learns the
true top from the offsets seen before the first drag, scrolls there on
re-press, sets `scrollToOverflowEnabled`, and moves a page iOS restored to
y 0 back to its true top. Android rests at 0 and is unchanged. A guard test
fails when a screen with the automatic inset calls `useScrollToTop` directly.

## A modal over a pending push

UIKit starts a push or replace on the next layout, not when it is asked to. A full-screen modal
presented in between (the onboarding, right after the tabs replace the session screen) takes the
stack off the window: the transition never starts, and UIKit hands its leftover swipe-back
interactor to the next push. With `Link.AppleZoom` that push crashes in
`_startInterruptibleTransition:` (#1948). `patches/react-native-screens@4.31.0.patch` lays the stack
out before presenting, so the transition starts first; keep it when upgrading until upstream does.
`test/zoom-push-after-modal.test.ts` fails if it is lost.

## A page entering the window

While UIKit puts a page in a window it walks the page's child controllers and lays each one out. `react-native-screens`
sends sizes and safe areas from that layout as immediate state updates, and an immediate update applies every pending
React change on the spot. When one of those unmounted or mounted the stack of an iPad pane, the list UIKit was walking
changed and the app closed while it opened (#1987). `patches/react-native-screens@4.31.0.patch` adds
`RNSPageAttachment`: immediate updates wait between a page's `willMoveToWindow:` and `didMoveToWindow`, then run in the
same frame. Keep it when upgrading until upstream does the same. `test/page-attachment.test.ts` fails if it is lost or
if a new immediate update skips it.

## A page under another (H55)

A page stays mounted under those opened over it, and every link opens one more, so whatever a page repeats
goes on for nobody. What repeats stops with the page: `useClock` (`lib/use-clock.ts`) for the time, a
`setInterval` only inside `useFocusEffect`, and `useDrift` or any other endless animation while `useIsFocused`.
`test/covered-page-timers.test.ts` fails on a timer outside `useFocusEffect`.
