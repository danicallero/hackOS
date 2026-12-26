# Mobile scanners and offline data (H22-H27)

Story map: H22 accreditation, H23 badge replacement (offline first, deferred revocation sync), H24 presence, H25 meals, H26 activities. NFC details are in [nfc](./nfc.md), the activity scanner's route in [operator](./operator.md#activities-h26).

## Scanner

`app/(tabs)/scan/index.tsx` — thin wrapper around the shared
`GeneralScannerScreen` (NFC-first scanners with camera/manual fallback selected by capability:
accreditation, badge replacement, door presence, meals, and activities),
a dedicated primary tab for operators (see `docs/navigation.md`). Its
person/people drill-down routes live under `app/scan/`. Screen-level
scanner routes follow the system light/dark appearance: backgrounds, native
headers, glass controls, status/navigation bars and tab icons all use the same
scheme. Only the explicit camera preview retains its dark surface.

On Liquid Glass the scanners put their navigation actions in UIKit's top toolbar;
iOS <26 and Android draw them (`AdaptiveBackButton`, `ScannerQueueButton`) as
44-point opaque glass buttons inline on the camera surface. The camera preview
is non-interactive so it cannot steal those hit targets on older iOS. Activity
scanning keeps queue status and statistics above the input actions; the general
scanner's queue-sync capsule uses the same native toolbar as the activity scanner, with a separate circular filter and an 8-point gap. Both screens reserve the same header height above the statistics. Scanner and activity
people-directory actions use the same person-with-magnifier symbol. On iOS
26+, People Finder has the system's large title, as Gallery, through
[`ListScreenHeader`](./ui.md#header-buttons). Grouped by role and scrolled past the first
group, the bar carries the current role and its count under the title. Older iOS and
Android draw the header every list has there. Because `react-native-screens` can attach an
asynchronously populated iPad `FlatList` at its compact scroll edge, Queue
operations renders its regular-width heading
as the list's first item while keeping back, filter, and search in native
toolbar chrome. This guarantees the heading is visible on initial entry;
compact-width iPhone keeps the native large-title presentation.
Camera-owned torch/manual-entry buttons and modal-owned close/save actions
remain attached to their surfaces rather than moving into navigation chrome.

### Person screen and badge

Opening a person from People Finder or a scan shows the current badge as the
last row in Personal data. When a badge is assigned, swipe that row left to
reveal the deliberate Replace and Delete actions; an unassigned person keeps
the separate Link badge action in the Accreditation section. Server lookup
responses with a null badge clear the cached badge. Mutations reload from the
freshly returned sync snapshot, and older concurrent profile/timeline requests
cannot overwrite newer loads. The presence register refreshes the timeline before enabling actions again.
Its primary button records the valid next movement; the secondary button
retains the other movement’s date/time editor for past entries and exits. Scanner error
feedback appears centered directly below Confirmed, Checked in, and Inside,
with wrapping text and flexible height so it stays in the upper scanner area.

The local `modules/camera-capabilities` Expo module reads the back camera's
actual torch support from AVFoundation/Camera2. Flash-capable devices keep
manual entry at bottom-left and the torch at bottom-right. Devices without a
torch (including supported iPads and the iPad app running on Mac) omit the
non-functional torch action and place manual entry in its bottom-right slot,
directly below the People action.

A code typed or pasted by hand goes through `lib/typed-code.ts` on both platforms. Badges, hardware
UIDs (with or without separators) and `STAND-` tags are sent in upper case, as the server stores
them. Ticket codes and company tag links keep their case, because the server compares them exactly.

## QR scan gating

`components/QrCamera.tsx`. Only `barcodeTypes: ["qr"]`
is accepted, and a raw `onBarcodeScanned` hit is gated behind two independent
checks before `onValue` fires: a geometric frame test (`lib/qr-frame.ts`) and
a temporal stability test (`lib/qr-scan-stability.ts`).

- *Frame test.* `getBarcodeFrameObservation` rejects the read unless every
  corner point falls inside the centered 264px frame square, the viewport's
  center point falls inside the code's polygon (rules out edge-of-frame
  partial reads), and the code's area is at least 15% of the frame's area
  (`MIN_BARCODE_TO_FRAME_AREA_RATIO`) — this forces the operator to bring one
  QR deliberately into the foreground instead of auto-firing on whatever
  passes through the background.
- *Stability test.* `advanceQrScanCandidate` then requires 2 consecutive
  detections of the same data (`REQUIRED_DETECTIONS`), spanning at least
  65ms (`MIN_STABLE_DURATION_MS`) with no gap over 750ms
  (`MAX_DETECTION_GAP_MS`), while the code's center drifts by no more than
  0.08 frame-widths (`MAX_CENTER_SHIFT`) and its area changes by no more
  than 25% (`MAX_AREA_CHANGE_RATIO`) between detections — this rejects a
  still-focusing or still-moving frame. The gap accommodates Expo Camera's
  500ms throttle for identical barcode payloads.
- While waiting for a QR, the rounded frame and the opening in the shade expand
  together by 1.2% and return to their base size.
- A confirmed read gives haptic feedback and immediately calls the scan handler.
- The iOS QR viewer zooms in and can be dismissed with Back or by swiping
  down or right. Its preview stays mounted over a black backing until the
  zoom-out finishes. Its controls use native Liquid Glass where available.
  With Reduce Motion, the viewer opens and closes immediately and skips
  the waiting pulse.
- A confirmed scan locks the camera for 1200ms and resets the candidate on
  blur, viewport resize, or `scanningEnabled` toggling off.
- *Android quirks.* `expo-camera` does not guarantee the same `cornerPoints`
  ordering, mirroring, or presence as iOS (it can report
  horizontally-mirrored points, or omit `cornerPoints` in favor of an
  axis-aligned `bounds` box) — `qr-frame.ts` normalizes for this by
  re-ordering points around their centroid (`orderPoints`, via `atan2`)
  rather than trusting platform order, and falls back to `pointsFromBounds`
  when fewer than 4 corner points are reported.

## Offline queue and sync

`lib/scanner-db.ts` (native: `scanner-db.native.ts`)
owns two WAL-mode SQLite files — see [Scanner cache encryption & isolation](./scanner.md#scanner-cache-encryption--isolation) — and `lib/scanner-sync.ts` sends scanner mutations to the server first.
The server response is authoritative: an online accreditation, badge rotation,
or scan is never blocked by a local SQLite failure. Only a transport failure is
written to the encrypted offline queue, preserving the same persisted scan id
as `Idempotency-Key` for replay in creation order. The latest server
snapshot/revocation set is rendered even when its best-effort SQLite cache
write fails; SQLite is the fallback for offline directory/activity reads.
A sync waits 1.5 seconds for that write and then returns with the write as
`pendingSave`. A slow write is not a failed one: the "can't save scans" warning
follows only its outcome, so it appears if the write fails late and goes away by
itself when it finishes (#2004). One write runs per operator, and only the newest
snapshot that arrived meanwhile is written after it.
The small plaintext scannable-activity index is committed before the
event-sized encrypted people portion, so force-quitting during a newly received
snapshot cannot leave an otherwise intact offline roster without its activity
choices. Activity scans themselves are inserted into the durable per-operator
queue before a sync is attempted, and are replayed with that persisted scan ID
when the app next regains a server connection — including after a cold restart.

Scans at meals and registrable activities are attendance events, so a serving
that already happened is never dropped. When the server knows of an earlier scan
this device did not (another scanner was offline too), it answers
`scan_repeat_unconfirmed` (409) and `deliverScan` in `lib/scanner-sync.ts` decides:

- first attempt, within 15 s of the scan: the person is still at the counter, so
  the scanner asks Add another / Do not add. The refused entry stays in the
  queue as failed until the operator answers.
- otherwise: it is resent with `allowRepeat` and `takenOffline`, recorded, and audited as a
  `repeat_override` with `takenOffline: true`. Retrying a failed repeat from the
  queue does the same.

Each scan carries `deviceId` (the install) and `clientScanId` (its queue id), so
the server records it once whoever sends it.

App and API versions can be mixed. An API without `scan_repeat_unconfirmed`
refuses a repeat with a 409 that has no code, which the app treats the same way;
it records the resend through `allowRepeat`, without the offline mark or the
device-scan deduplication. The rejection count lives in its own table
(`scan_rejections`) because older builds refuse a queue whose columns changed.

Before queuing, a scan asks Add another / Do not add whenever the person already
has a scan of this activity: the server count plus this device's unsynced queue
entries for them (`pendingActivityScans` in `lib/scanner-model.ts`, matched by
scanned code, badge, ticket or expected owner), or the local roster count,
whichever is higher. The queue term covers offline repeats the roster could not
tie to the person, such as a badge accredited on this device and not yet synced.

A scan rejected as "timestamp must be in the past" (device clock running
ahead of the server's) is corrected once by the measured clock skew — read
from the API's `Date` response header in `lib/api.ts` — and retried before
being failed permanently; the sync queue shows a clock-skew warning banner
while the clock is off.

There is one queue: `/scan/sync-queue` (`components/sync-queue-screen.tsx`). The
status button of both scanners opens it with one tap (`ScannerQueueButton`, or
`queueStatusBarItem` in the native iPad pane), on top of the scanner, so Back
returns to the scanner it came from. It counts and filters scans by the same
three states as the button's badge (`scannerQueueHealth`: rejected, waiting,
confirmed), lists the rejected ones first, and links to the full scan history.
When this device cannot write its database (`localError` in
`lib/use-scanner.ts`), the button shows `!` and the screen says not to scan
offline with it: online scans still reach the server, but the next one without
connection would be lost. A permanently rejected scan shows a `ManualLogDetails` block
(`components/scan-details.tsx`) with every field (person/badge/user IDs, method,
reason, timestamp, activity, etc., resolved against the local
`scanner_people`/`scanner_activities` cache where possible) an operator
needs to log the transaction by hand in the web admin panel, with Retry and
Discard under it. Discard (`deleteScan` in `lib/scanner-db.ts`) asks first, and
is always a manual, per-scan action, never automatic or triggered by attempt
count alone.

One case leaves the queue on its own (H54): the server says that the person or
their badge no longer exists. `forgetRejectedScan` deletes the scan, with its
encrypted payload, and leaves in the error history only its kind, the time and
the reason, so the operator still learns that it did not count.

The same screen shows the local error history. Attempts of one scan that failed the
same way are one line.
Retryable errors remain attached to their queue item until the next attempt;
permanently rejected errors remain visible until an operator explicitly
discards that scan, so a transient or business failure is never silently lost.
Failed queue rows retain the operation, person or user ID, badge when it was
available, log ID, timestamp, source, activity/direction, and notes needed to
reconcile the original action even when the local roster can no longer resolve
the person. A transient sync failure (not a business rejection) surfaces via
the same stale-data banner used elsewhere in the app, on the sync-queue,
Activities, and People screens; a genuine HTTP 409 conflict (where auto-retry
pauses) keeps its own message with a manual retry action, since that case
needs a person to look at it rather than wait for reconnection.

Queued scans stop replaying after `SCANNER_REPLAY_MAX_AGE_DAYS` (6 days,
`@hackos/shared/idempotency`), one day inside the server's 7-day
`idempotency_keys` retention (#994). An older scan could re-execute once its
key is purged, so `replayPendingScans()` fails it locally with
`scan_replay_expired` without sending it; it stays in the sync queue for the
operator to log manually or discard.

## Scanner state transitions

**Badges accredited offline (H22, H25, H54).** A badge assigned on this device
but not yet synced is real for the operator: the activity scanner resolves it
from the queued accreditation or rotation (`pendingBadgeClaim`,
`lib/scanner-model.ts`) and records the scan with `expectedUserId`. The
accreditation replays first with its own `assignedAt` (the API bounds it: not in
the future, not before the previous assignment, at most 72 h old) so the scan's
timestamp is not "before the assignment". If the badge went to someone else the
accreditation is refused (409) and the dependent scan is rejected too
(`badge_owner_mismatch`) instead of crediting the real owner.

A scan is inserted in SQLite before any network
request: `pending -> acknowledged` only after a 2xx response (including an
idempotency replay), or `pending -> failed` for an explicit 4xx business
rejection. The server replays its stored answer for a repeated
`Idempotency-Key`, so each final rejection is counted (`scan_rejections`) and the next
send uses `<scan id>:<rejections>`; a clock correction, a recorded repeat and a
manual Retry are therefore evaluated again. A lost response keeps the same key.
Network failures leave it `pending` and stop ordered replay until a
later foreground/15s/manual sync. Failed items stay visible and can be reset to
`pending`. Accreditation never applies its badge mapping locally before the
acknowledgment. Badge rotation, presence, meals, and activities apply local
operational feedback immediately, then the post-replay full snapshot converges
them to server truth.

Activity and meal scanners also resolve entry-ticket QR tokens, including for
participants without a badge. Offline activity payloads preserve the original
credential and the API revalidates tickets on replay, with the same repeat
confirmation and idempotency as badge scans. Scanner lookup errors appear
centered below the statistics on both screens and dismiss after six seconds.

All operational scans (activities/meals, presence and badge operations) refresh
the shared pending queue immediately after durable local
storage. Reader and manual input availability do not wait for replay, snapshot or
statistics requests. Sync verdicts update only the matching result, and local
activity counts remain part of repeat detection when a server snapshot is stale.
Scanner replay, snapshot and badge-assignment requests time out after five seconds;
network timeouts retain the original idempotency key and queue the mutation.
Badge assignment remains authoritative only after server acknowledgment. Contact
scans and their separate replay queue use the same request deadline and retain
their existing offline fallback.

## Scanner cache encryption & isolation

Staff/scanner devices carry two distinct local caches, split into separate
SQLite files with different lifetimes, encryption keys, and OS backup
treatment (`lib/scanner-crypto.ts`, `lib/scanner-db.native.ts`). The
repository has focused adapter tests for the encryption/isolation paths;
physical iOS/Android and EAS verification remains a release-gate task in
`docs/mobile-release.md`.

- **Attendance roster** (`hackos-scanner-roster.db`, `scanner_people` +
badges/activities/scan-count tables) — every field beyond the plaintext
`ticket_token`/`badge_id` lookup keys (name, email, role, event access,
`food_intolerance_notes`, `notes`, presence state) is AES-256-GCM encrypted
as one JSON blob per person under a single roster key
(`expo-crypto`'s `AESEncryptionKey`, persisted in `expo-secure-store`).
The database file lives in SQLite's default document directory so a
previously synchronized roster remains available after a cold offline
restart. On first open after this storage change, a legacy `Paths.cache`
database — or a roster stranded in the earlier hand-built Documents/SQLite
migration path — and its SQLite sidecars are copied into SQLite's actual
default directory before legacy copies are removed; if several files exist,
the newer one wins. The roster
is intentionally removed only by `wipeAttendanceRoster()`, which deletes
every table, removes any residual legacy cache copy, and retires the roster
key. Every sign-out path
calls it (`lib/storage-usage.ts`), a failed wipe is retried at the next launch,
and so does "Storage" → "Clear cache" (operators only). A fresh
`GET /api/scanner/snapshot` fully reconstructs it on next sign-in. Since
encrypting `name`/`surname`/`email` rules out pushing search into SQL,
`listScannerPeople` decrypts the (event-sized) roster once per call and
filters/sorts in JS instead.
- **Offline scan queue** (`hackos-scanner-queue.db`, `pending_scans`) — the
only record of a not-yet-synced transaction, so it stays in the default
(non-cache, backed-up) document directory and is not wiped on ordinary
sign-out or by the account screen's "Clear cache" action. It is wiped for
the signed-in account during account closure. Every row is
encrypted with its own `created_by_user_id`'s key
(a distinct `expo-crypto` key per staff member, also in `expo-secure-store`,
marked `WHEN_UNLOCKED_THIS_DEVICE_ONLY` on iOS so a restored backup can't
carry a usable key to a different device). `pendingScans`,
`replayPendingScans`, and `retryFailedScans` are always scoped to the
currently signed-in user's own rows: a different staff member signing in
on the same device cannot list, decrypt, or replay a predecessor's still-
queued scans (replaying under the wrong session would also misattribute
the action server-side). The same user signing back in later recovers
their own queue, conflicts included, exactly as they left it — the queue
is keyed by owner, not by session. The pre-split `hackos-scanner.db` cannot
be safely migrated: its plaintext pending rows have no owner column, and
assigning them to the first authenticated operator could misattribute a
scan. On first authenticated queue access the app retires that app-owned
file and its SQLite `-wal`, `-shm`, and `-journal` sidecars without importing
any row; staff must re-record scans that existed only in the old queue. If
the OS refuses deletion, queue initialization fails closed and retries on a
later authenticated call. A fresh install does not create the legacy file
just to inspect it, and retirement addresses the default `document/SQLite`
directory through an Expo FileSystem URI on both platforms. The encrypted
roster validates its table shape on open; a corrupt or incompatible roster
schema is deliberately removed and rebuilt from the next snapshot, while an incompatible
durable queue is left untouched and fails closed rather than being
reinterpreted or deleted. A scan recorded before the server's current badge
assignment boundary is a terminal stale-credential result: API enqueue and
locked processing reject it, and the mobile queue deletes the encrypted
payload rather than retrying it under the replacement participant. Devices
that remain offline can still retain a stale identity until reconnect/expiry
or a device wipe; central tombstones prevent permanently retired credentials
from being accepted or re-uploaded.
