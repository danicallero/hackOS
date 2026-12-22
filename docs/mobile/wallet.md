# Mobile wallet (H28)

How Wallet is opened from Account (the reveal overlay) is under [Wallet entry](./shell.md#wallet-entry).

## Ticket and badge screen

`wallet-screen.tsx`
renders ticket/badge QR codes. After an eligible session is restored, a
best-effort startup warmup stores the `/api/me/ticket` payload under an
account-scoped cache key and discards a response if the session changes. The
screen reads with `useCachedApi`'s `cacheFirst` option: the stored payload
renders as soon as storage answers, without waiting for a slow or unreachable
server, while the request revalidates it; only a failed request adds the
stale-data banner (`components/stale-data-banner.tsx`,
reused across schedule, queue, wallet, notifications, sponsor announcement
management, queue operations, and the scanner's sync-queue/activities/people
screens for this offline pattern). The banner has
no retry button — every screen that can show it also wires pull-to-refresh
(`RefreshControl`) to the same reload, and `lib/format-date.ts` renders its
"last update" timestamp as a bare time for today, "Yesterday, <time>" for
yesterday, a weekday name for the rest of the week, and a short date beyond
that.

`components/wallet-screen.tsx` — the ticket/badge toggle is a `SegmentedControl`
plus a swipe over the QR card itself as an alternative. The swipe gesture is
nested *inside* the page's `ScrollView`, so it declares itself simultaneous with a `Gesture.Native()`
stand-in for the `ScrollView` — without that relationship the ancestor
ScrollView's own gesture wins outright and the swipe never activates at all.
Switching sides (by swipe or by tapping the control) plays a directional
cross-slide: the incoming card enters from the side the drag came from
while the outgoing one exits the other way (Reanimated's
`SlideInLeft`/`SlideInRight`/`SlideOutLeft`/`SlideOutRight`, keyed on the
selected index so both play simultaneously). The swipeable host view keeps
a fixed `minHeight` matching the full card's own height, so a badge that
isn't assigned yet — a much shorter `EmptyState` — doesn't shrink the
touch area available for swiping back. Android reserves its screen-edge strips for system Back, so a swipe starting very close to an edge can be taken by the system.

## Accepted spot decline (H15)

Accepted
spots also expose the existing authenticated decline endpoint after a final,
destructive confirmation; success refreshes both ticket and profile state
(H15).

## Apple and Google Wallet passes

When an existing Apple pass is opened, the app
passes both the shared pass type identifier and the selected account/purpose's
serial number to PassKit, so another account's pass with the same type
identifier cannot be selected at random. The Apple Wallet action is the system
`PKAddPassButton` control (`@premieroctet/react-native-wallet`'s
`RNWalletView`, iOS only) — per Apple's Add to Apple Wallet guidelines, the
button must be the system control, not custom artwork — wired to
`react-native-wallet-manager`'s `addPassFromUrl` (authenticated fetch of the
`.pkpass` endpoint with the session cookie, then native
`PKAddPassesViewController` presentation). The native button is mounted only
on iPhone and iPad: an iPad-compatible build running on macOS is reported by
`expo-device` as `DeviceType.DESKTOP`, where PassKit cannot create the button
and the wallet dependency would otherwise crash while force-unwrapping it.
On macOS the screen instead downloads the authenticated `.pkpass` and opens
the system share/save handoff, matching the web wallet's download behavior.
Google Wallet still goes through
the existing `saveUrl` endpoint via `Linking.openURL`. On Android, the `.pkpass` download first
hands its `expo-file-system` content URI to the local Android-only
`modules/wallet-handoff` module. One system chooser resolves `ACTION_VIEW`
across the canonical MIME type and every supported legacy alias using
`EXTRA_ALTERNATE_INTENTS`; a default Google Wallet handler no longer hides
an installed importer accepting a different alias. Each intent carries a
read grant and URI ClipData. Scoped manifest queries let Android discover
those handlers without broad package visibility. No handler (or an older dev
client missing this module) falls back to Expo's share/save sheet. The chooser
can only offer apps that declare `.pkpass` import support; it does not add
support to an OEM wallet. A new Android native build is required.

## Responsive Account and Wallet (H28, H55)

Account uses the Contacts native toolbar pattern beside a rail or on iPad: no title, trailing Ticket action, matching canvas and no root back action. Its form remains a centered 720 pt reading column. Wallet uses two stable panes when its measured viewport reaches 720 pt: compact Ticket/Badge selector and QR on the left, holder and pass actions on the right; narrower windows stack those groups. Resizing preserves the selected credential. The personal queue keeps its back action without a redundant My queue title.

The native Account and Contacts bars stay transparent in either orientation, preserving the system scroll-edge treatment instead of clipping the profile with an opaque band. iPad profile avatars use 144 pt; phone and Duo sizes remain unchanged. Contacts keeps Wallet in-page, changing the same native toolbar item to Close. My Projects opens My queue in-page with its opener becoming Close; both overlays enter and exit on the right and respect Reduce Motion. Back gestures and Android Back close an open overlay before leaving its owner.
