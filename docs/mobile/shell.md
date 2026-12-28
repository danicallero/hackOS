# Mobile navigation

Which tabs each person sees, how `Others` works, going back, and what happens to a page when others open
over it. The same map for every surface is in [navigation.md](../design/navigation.md); the tab bar component
is in [router-tabs.md](./router-tabs.md).

## Tabs

`lib/tabs.ts` decides from the capabilities of `/api/me`, in this order:

| Person | Tabs |
| --- | --- |
| Can scan (accreditation, presence or activities) | Schedule, Scanner, Help desk*, Diary, Projects, Queue operations*, Account |
| Operates queues and does not scan | Schedule, Queue operations, Help desk*, Diary, Projects, Account |
| Anyone else | Schedule, Projects, Help desk*, Diary, Account |

\* Only with its capability: any help desk one, or `queue:operate` or `queue:admin`.

Five fit on a phone and six on a window of 700 or more. When there are more, the first ones stay and the rest
go to `Others`, always in the order Help desk, Diary, Projects, Queue operations, Account. In a horizontal bar
a single hidden tab is shown directly instead.

- Projects (key `queue`) is there for everyone, before any queue entry exists (H38).
- Every route stays registered for every account, so each stack checks its own capability and redirects to
  Schedule before mounting, also from a gesture or a deep link (H8, H22).
- `initialRouteName` is `schedule`: without it Expo Router orders routes by the length of their name, and
  going back at the root of a tab opened the scanner.
- `/api/me` is read again each time the app comes to the front, so a change of capability needs no reinstall
  (H55). That read is silent: the tabs only wait for it while there is no profile yet.

### Sections of Others

`Others` is a native menu, and its entries behave as tabs (`lib/operations-navigation.ts`):

- Choosing the open section does nothing, except Account, which returns to its root.
- Choosing another uses `replace`, never `push`. Pages inside a section push normally.
- Match a route after removing its groups: `usePathname()` can return `/others/…` for `/(tabs)/others/…`.
- `lib/overflow-tabs.ts` is the only list of sections. Never copy it or cast a route into the helper.

### Wallet entry

Wallet is not a tab and has no route (H28). A capsule with the word Ticket at the top right of Account opens
it, and so does the wallet button of Contacts. Beside a side column, or on iPad, it is a native toolbar item
that shows only the symbol. Where the capsule would touch the photo, the photo moves down. The pass itself is
in [wallet.md](./wallet.md).

### Account photo

Account shows the person's photo in the tab bar, with a ring when selected, and in the `Others` circle while
Account is open there. The menu inside `Others` keeps symbols, because native menus take no remote image. Only
the signed-in person's photo is stored on the device, and signing out deletes it. Changing it is in
[profiles.md](./profiles.md).

## Back navigation (H55, H18-H20)

- The Schedule, Scanner, Projects and Account stacks declare an anchor, so a page opened from a notification or
  a link has its owner under it.
- Selecting Account always returns to the profile, never to a settings page opened before.
- Project, challenge and Live Activities settings pages opened directly draw their own Back, also while they
  load or fail. It replaces with the owning page: Gallery for a public project, My Projects for one's own. A
  detail inside a pane has none.
- Every page needs a title, even when its header shows none (#1974): our `react-native-screens` patch gives it
  to the Back button of the iPhone Duo's side bar, which UIKit leaves without a name. The button item itself
  must have no title, not even an empty one, or UIKit draws the previous page's name over this one.
- The back gesture at the root covers the sides and the bottom of the screen. It never starts on the direct
  tabs, where a drag changes tab.

### True top on iOS (#935)

With `contentInsetAdjustmentBehavior="automatic"` a page rests at a negative offset, and `useScrollToTop` goes
to 0, below the real top. Use `useTrueTopScroll(ref)` and spread its `scrollProps`.

## A page under another

A page stays mounted under those opened over it, and every link opens one more. What repeats must stop when the
page is covered: `useClock` for the time, `setInterval` only inside `useFocusEffect`, and endless animations
only while `useIsFocused` (H55).

## Native patches to keep

Both are in `patches/react-native-screens@4.31.0.patch`. Keep them until upstream has the same fix.

- **A modal over a pending push (#1948).** UIKit starts a push on the next layout. A full-screen modal presented
  in between takes the stack off the window, and the next `Link.AppleZoom` push crashes. The patch lays the
  stack out first.
- **A page entering the window (#1987).** UIKit lays out a page's children while it adds the page. An immediate
  state update then can mount or unmount the stack of an iPad pane and close the app. `RNSPageAttachment`
  makes those updates wait until the page is in the window.
