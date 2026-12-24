# Mobile NFC accreditations (H22-H26)

## NFC accreditations (H22–H26)

### Linking a badge

Physical badges now use NTAG213 NFC tags. Pairing and replacement on the
person screen keep linking as a direct primary “Link with NFC” action. A
compact ellipsis button to its right opens a native menu with the secondary
“Scan QR code” and “Enter code” alternatives. The swipe-revealed Replace badge
action opens a native system dialog with QR first, NFC as the preferred primary
action below it, and Cancel. Manual entry is available only in the linking menu.
Android draws the same stacked dialog through `lib/alert.ts` + `AlertHost`
(NFC, QR, Cancel); outside/back also dismiss it.
Badge linking renders as separate rounded Liquid Glass controls: a tinted NFC
primary capsule and a circular overflow menu, without a shared section surface.

Role selection and event-access warnings apply before the chosen input opens.
NFC opens the system Core NFC sheet on iOS and a cancelable reader overlay on
Android; typed/QR codes use the same assignment and replacement mutation paths,
including duplicate/revoked-badge and ticket validation. Manual input reuses
the camera's `ScannerCodeEntry` sheet and trims whitespace; canceling any input
submits no mutation. There is no intermediate custom method chooser.
For NFC, the seven-byte hardware UID is saved as `badgeId`,
using uppercase hexadecimal without separators; tags are neither written nor
required to contain NDEF records. This supersedes the physical QR-card medium
still described in `plan/historias-hackos.md`, following the product decision
for NFC badges; the normative plan remains unchanged pending human revision.
Existing ticket and Wallet QR codes remain readable by the camera.
External readers that emulate a keyboard can enter the full badge UID in
Enter code manually. Configure the reader to emit all 14 hexadecimal digits in
badge order, including leading zeros and without separators. This uses the text
field and register action. Continuous reading and direct USB/PC/SC reader
integration require a separate input path.

## NFC-first scanner surfaces

The general scanner and activity/meal scanners lead with NFC on a dark,
camera-free surface. The scanner tab uses the NFC waves symbol. iOS scanner actions use real SwiftUI
buttons (Liquid Glass on iOS 26+, bordered system buttons on earlier versions),
with equivalent glass controls on Android. Both operational scanners use the same reading area and bottom camera/manual
controls. Checked-in is the general scanner's primary count; confirmed and inside
remain secondary. Activity/meal scanners lead with total scans/servings, then
unique people and repeat scans/extra servings. Building occupancy is a separate
context metric. Both operational surfaces are fixed layouts that scroll only at accessibility
text sizes ([adaptive](./adaptive.md)), fading out under the window's bar or below a
pane's opaque one: statistics
stay at the top, the NFC symbol occupies the center of the remaining space, and
People Finder sits immediately above camera and manual entry at the bottom. Queue
status is at the top right. The general scanner's role-filter trigger is a
48 × 48 circular icon beside queue status, with the same symbol tinted blue when
active. Its native iOS SwiftUI menu disables action dismissal so operators can
select multiple roles without reopening it; Android keeps its anchored filter
panel open until dismissed. All clears the multi-selection.
The camera is a secondary explicit action for tickets, Wallet QR codes and
other QR badges. Until that action is chosen, no camera preview is mounted and
no camera permission is requested. The fallback uses the same full-screen modal camera as badge linking in the
person details. A single QR read closes the modal and releases the camera;
canceling returns to NFC without recording a scan. Manual entry remains available without camera permission.
All manual code inputs use `ScannerCodeEntry`: one opaque system-themed card
above the keyboard, with a labeled code field and adjacent Cancel/submit actions.
Manual-dialog actions use the regular control size with a 48-point minimum touch
target; bottom scanner actions retain the large size. On iOS the shared actions use native Liquid Glass buttons (opaque native buttons
on older versions); Android uses the same shared action geometry.
The manual card has a 32-point outer radius and 16-point content inset, matching
the 16-point field curves. Both iOS actions share one 48-point native HStack/Host
with safe-area adjustment disabled: the dialog owns keyboard displacement,
and a measured React Native wrapper supplies explicit native width and height.
The native row is positioned inside that 48-point wrapper, with equal-width
actions and an 8-point gap; it does not participate in sizing the card.
NFC-first and camera scans default to Register scan; Diary, badge linking and
replacement supply their own action labels. There is no camera-only dark variant.

### Reading sessions

On iOS, the general scanner opens one Core NFC session per tap. Activities and
meals never open an iOS session on entry: tapping the central NFC symbol begins a loop;
tapping it again or canceling the system reader ends it. On Android, both operational surfaces enter
with NFC enabled once hardware support and the activity are available. They show
only the tappable NFC symbol, without a session button or reader overlay. A gray
symbol means disabled; blue means enabled. The symbol toggles reading on both
platforms; there is no separate NFC session button. Android's general reader stays
enabled across reads until toggled off or navigation; the activity reader pauses
for results and operator decisions. Other badge/contact workflows retain the
Android instructional overlay. Subsequent sessions wait for native session teardown
and operator decisions, including repeat-serving confirmation. Leaving the screen
or backgrounding the app stops the loop. Activity counters include servings or
passes, distinct people, repeats and the number currently inside the building;
server counts are preferred, with the synced roster as the offline fallback.
Activities sums the same `/api/scanner/role-stats` occupancy buckets as Scanner,
without the Scanner role filter, and refreshes on focus, sync and logistics events.
A failed refresh clears the server count and uses the roster fallback.
On iOS 26+, both scanners' queue status lives in a native trailing
toolbar view, aligned with the native Back button. Its symbol is always the
sync arrows; a native badge carries the queue state: the number of scans saved
on this device and not yet confirmed, or `!` (red) while a scan was rejected
(`queueStatusBadge` in `lib/pane-header-items.ts`). The accessible label stays
Ready or Needs attention. Tapping it opens the Device queue sheet,
where the detailed queue state remains visible. The NFC symbol is centered between
the statistics and camera/manual actions. The idle instruction is Tap to scan
(es/gl: Toca para escanear); the three bottom actions sit just above the tab bar,
using its published inset once plus 4 points. Earlier iOS and Android place both controls at
the same safe-area offset in the floating header.

### Result panel

The activity result panel is centered with equal top/bottom padding and uses an opaque semantic content surface: the
outcome in its tone above the person's centered photo (with the outcome symbol as a badge), name and email, then the
person's scan or serving count as a large number under a hairline. Dietary details sit in an amber panel with
restriction tags, and scroll. The per-person
count has no visible caption (its meaning remains in the accessibility label).
The count is orange for a repeat awaiting a decision and green only after server confirmation.
Decision actions sit side by side, stacking for narrow screens or larger text. Liquid
Glass remains on scanner controls/navigation, following Apple's
[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
guidance to reserve it for the functional layer and avoid overuse.
Reads reuse the identity lookup, repeat-confirmation, revocation and encrypted
offline-queue paths used by camera scans.

NFC controls stay hidden until hardware support is confirmed. Devices without NFC
retain explicit camera and manual entry, including badge linking and replacement.
The iOS usage description explains reading badge serial numbers for attendee
identification at check-in, meals, and activities. After a camera denial, the app
shows the available alternative inputs and retries permission only after an
explicit retry action where the platform permits it. NFC support checks inspect
hardware availability without starting a reader session.

### Native reader

`lib/nfc-reader.ts` serializes native sessions and releases them on completion,
cancellation, navigation, backgrounding and unmount. iOS uses `MifareIOS` and
Android uses NFC-A reader mode with NDEF checking skipped and takes the UID
straight from `DiscoverTag`, without a technology connection or NDEF read.
The discovery listener is installed before reader mode starts, so an already
present tag is not lost between registration and a technology request. Cancel
releases the discovery wait, removes the listener, and unregisters reader mode;
subsequent reads wait for that cleanup. Blank NTAG213s work on both platforms.

Android also claims NFC-A tags while the app is closed
(`plugins/withAndroidNfcTagClaim.js`, H22–H26): the main activity declares an
`android.nfc.action.TECH_DISCOVERED` filter with a single `NfcA` tech list.
NTAG213 badges carry a factory NDEF Capability Container in page 3 (OTP,
`E1 10 12 00`, not erasable) and no records, so without a claimant Pixel phones
show the system "New tag / Tag empty" screen; with it Android starts hackOS
instead. Tapping a badge therefore opens the app. Limits: another app claiming
NfcA produces the chooser; Android 16+ lets the user disallow tag intents per
app; apps targeting an SDK above Baklava need `DISPATCH_NFC_MESSAGE` on the
activity. Pixel behavior still needs physical verification.

While the app is in the foreground on Android, `setNfcShield(true)` (root
layout) keeps NFC-A reader mode registered between scans with no listener, so
tapping a badge outside a scan is swallowed by the app instead of reaching the
system tag dispatch ("New tag" screen or another activity). A scan replaces
that registration and `syncShield()` restores it when the scan finishes; the
shield is released on unmount and is best effort (if NFC is off or unsupported
Android falls back to the claim filter above). It never reads or writes tags.

Linking a badge by NFC (`person-operations-screen`, H22/H23) additionally
writes the tag: `startNfcRead(message, { claimBadge: true })` follows the UID
read with an NDEF message holding one Android Application Record for the
release package (`lib/nfc-badge-claim.ts`; debug builds drop their `.debug`
suffix), so any Android phone with hackOS opens it directly and one without it
is sent to the Play Store instead of the system "New tag" screen. It contains
no attendee data and the tag is never locked. Writes use raw MIFARE Ultralight
page commands on both platforms (`mifareUltralightWritePage` on Android,
`sendMifareCommandIOS` on iOS), so the iOS entitlements stay `TAG` only. The
header page is written last and every page is read back. The write
is best effort: the badge is linked by its UID anyway and the screen shows
`scannerNfcWriteFailed` after the link succeeds. Scans for
activities, meals and check-in never write. The Capability Container (page 3)
is OTP and cannot be erased, which is why a record is written instead.
Physical OEM verification remains required, especially on Oppo Find N6 with
ColorOS 16/17: pairing, consecutive reads, cancel/reopen, background and folded/
unfolded states with the same tags used on another working Android device. The iOS package patch avoids `connectToTag`, caches the detected UID, and
invalidates the native session immediately; it also skips the package's automatic
NDEF payload read. Scanners use only the UID. Unsupported hardware, disabled NFC,
malformed UIDs and reader errors produce localized feedback; cancellation does
not submit a mutation.

A new native build is required after installing `react-native-nfc-manager`;
Expo Go and iOS Simulator cannot exercise real NFC reads. Verify on physical
iPhone and Android with the same NTAG213: identical UID, pairing, replacement,
revoked-tag rejection, meals/repeats, offline replay, cancel/reopen, navigation
and background cleanup. Enable the NFC Tag Reading capability in the Apple
App ID and regenerate provisioning profiles; the Expo plugin adds TAG-only
entitlements, the usage description and Android NFC permission.
