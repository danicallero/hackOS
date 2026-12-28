# Scanners and offline data (H22-H27)

The scanners of the app: accreditation (H22), badge replacement (H23), the door (H24), meals (H25) and activities (H26),
and how they keep working without connection. Reading badges by NFC is in [nfc.md](./nfc.md).

- [Screens](#screens)
- [Sending a scan](#sending-a-scan)
- [Repeats](#repeats)
- [Badges linked without connection](#badges-linked-without-connection-h22-h25-h54)
- [Sync queue](#sync-queue)
- [Data from the server](#data-from-the-server)
- [Reading a QR code](#reading-a-qr-code)
- [Encryption and isolation](#scanner-cache-encryption--isolation)

## Screens

| Screen | What it does |
| --- | --- |
| Scanner tab (`GeneralScannerScreen`) | Tickets and badges: accredit, replace a badge, register entries and exits. What it offers depends on the capabilities |
| `/activities/<id>` ([operator.md](./operator.md#activities-h26)) | Meals and activities |
| `/scan/sync-queue` | The scans saved on this phone, from the status button of both scanners |
| People finder and a person's page (`app/scan/`) | Link, replace and delete the badge, and register past entries and exits |

- Both scanners start with NFC. The camera and typing a code are always there, and are the only inputs on a phone
  without NFC.
- A typed code goes through `lib/typed-code.ts`. Badges, hardware UIDs and `STAND-` tags are sent in upper case, as the
  server stores them. Tickets and company tag links keep their case, because the server compares them exactly.
- `modules/camera-capabilities` says whether the camera has a torch. Without one (some iPads, the app on a Mac) the torch
  button is not drawn.
- Reading does not wait for a sync, a snapshot or a statistics request.

## Sending a scan

Every scan has its own id, sent as `Idempotency-Key`, and the server's answer decides.

| Scan | Order |
| --- | --- |
| Accrediting and replacing a badge (`submitScannerMutation`) | Sent first. It is queued only without connection or after a 5xx, so a broken local database never blocks it |
| The door, meals and activities (`enqueueLocalScan`) | Saved in the encrypted queue first, then sent |

A queued scan is sent in order of creation when the app comes to the front, every 15 seconds and on demand. A connection
failure stops the replay there, to keep the order.

| State | When |
| --- | --- |
| `pending` | Not confirmed yet |
| `acknowledged` | The server answered 2xx, also when it replayed an earlier answer |
| `failed` | The server refused it (4xx). It stays until someone acts on it |

- **Keys.** The server replays its stored answer for a repeated key, so after a final rejection the next send uses
  `<scan id>:<rejections>`. A lost answer keeps the same key. The count is in its own table (`scan_rejections`), because
  older builds refuse a queue whose columns changed.
- Requests time out after 5 seconds. A change that times out is queued with its key.
- **Wrong clock.** A scan refused for being in the future is corrected once with the difference measured from the `Date`
  header of the API, and sent again. The queue warns while the clock is wrong.
- **Six days.** Replay stops at `SCANNER_REPLAY_MAX_AGE_DAYS`, one day before the server deletes its keys (#994), because
  an older scan could run twice. It fails with `scan_replay_expired` and someone registers it by hand.
- **Accreditation is only applied after the server confirms it**, so the same one is not given twice (H22). Badge
  replacement, the door, meals and activities show at once and are corrected by the next snapshot.
- Activity scanners accept tickets too, also from people without a badge. The original code is kept and the server checks
  it again on replay.

## Repeats

A serving that took place is never lost, but a second one is confirmed.

- Before queuing, the app asks Add another or Do not add when the person already has a scan of that activity. It counts
  the server's scans plus this phone's unsynced ones (`pendingActivityScans`), or the local count when it is higher.
- The server can know of a scan this phone does not, and answers `scan_repeat_unconfirmed` (409). Within 15 seconds of the
  scan the person is still there, so the app asks. Later it sends it again with `allowRepeat` and `takenOffline`, which is
  audited as `repeat_override`.
- `deviceId` and `clientScanId` go with each scan, so the server records it once whoever sends it.
- An older API answers that 409 without a code. The app treats it the same way.

## Badges linked without connection (H22, H25, H54)

- An activity scanner resolves a badge linked on this phone and not yet synced (`pendingBadgeClaim`), and sends the scan
  with `expectedUserId`. So do confirmed repeats and entries registered from a person's page (H24).
- The accreditation is sent first with its own `assignedAt`, so the scan is not earlier than the badge. The server accepts
  it if it is not in the future, not before the previous assignment and at most 72 hours old.
- If the badge went to someone else, the accreditation is refused and so is the scan (`badge_owner_mismatch`). It is never
  given to the other person.
- A scan taken before the badge's current assignment is refused for good, and its data is deleted from the phone.

## Sync queue

The status button shows how many scans wait, or `!` when one was rejected or this phone cannot write its database. In that
last case the screen says not to scan without connection: online scans still arrive, but an offline one would be lost.

- Rejected scans are first, with every field someone needs to register them by hand on the web, and Retry and Discard.
- **Only a person discards a scan**, one at a time and after a confirmation. The exception is a person or badge that no
  longer exists (H54): `forgetRejectedScan` deletes it and keeps only its kind, time and reason.
- A connection problem shows the usual notice of old data. A conflict that stops the replay has its own message and a
  Retry.

Saving a snapshot can be slow. A sync waits 1.5 seconds and goes on with the write as `pendingSave`: slow is not failed, so
the warning follows only its result (#2004). One write runs per operator, and then only the newest snapshot. The index of
activities is saved before the people, so closing the app halfway does not leave a phone without activities.

## Data from the server

| Route | Notes |
| --- | --- |
| `GET /api/scanner/snapshot` | Always the whole roster, because badge history has no time per row and only a full copy is sure to match. Has the photo of everyone with one, whatever their profile says, and tickets only for roles with event access. People being deleted or anonymised are not in it (H54) |
| `GET /api/scanner/role-stats` | Confirmed, checked in and inside by role. If it fails, the app counts from the local roster, which is an approximation |
| `GET /api/logistics/scan-log` | The person's own scans; `LOGISTICS_STATS` is needed for others' |

The scan history has two routes (`others/scan-log` and `scan/scan-log`) so that Back returns to where it was opened.

Server rules: [idempotency](../api/idempotency-matrix.md).

## Reading a QR code

`QrCamera` accepts a code only when it is deliberately in the frame and still, so it does not read whatever passes by.

| Check | Rule |
| --- | --- |
| Position (`lib/qr-frame.ts`) | Every corner inside the 264 pt frame, the centre of the view inside the code, and at least 15% of the frame's area |
| Stability (`lib/qr-scan-stability.ts`) | Two detections of the same code, at least 65 ms and at most 750 ms apart, moving under 0.08 of the frame and changing size under 25% |
| After a read | Locked for 1.2 seconds |

- 750 ms is needed because Expo Camera reports the same code only every 500 ms.
- Android can give the corners in another order, mirrored or not at all. `qr-frame.ts` sorts them around their centre and
  falls back to the bounding box.
- The preview does not take touches. On iOS before 26 it stole them from the buttons above it.

## Scanner cache encryption & isolation

Two databases with different keys and lifetimes (`lib/scanner-crypto.ts`, `lib/scanner-db.native.ts`):

| | Roster (`hackos-scanner-roster.db`) | Queue (`hackos-scanner-queue.db`) |
| --- | --- | --- |
| Holds | People, badges, activities, counts | Scans not yet confirmed |
| Encryption | AES-256-GCM per person. Only the ticket and badge ids are readable, to look them up | AES-256-GCM with one key per staff member |
| Deleted | On every sign-out and with Clear cache. A failed deletion is tried again at the next launch | When the account is closed, and everyone's when the developer mode changes server. Sign-out and Clear cache keep it, because it is the only record of those scans |
| Unknown format | Deleted and built again from the snapshot | Left alone, and scanning offline stops: it is never reinterpreted |

- The keys are in SecureStore with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so a restored backup cannot be read on another phone.
- **Another operator on the same phone cannot list, read or send someone's queue.** Sending it would also credit the wrong
  person. The owner finds it as it was when they sign in again.
- Names and emails are encrypted, so a search decrypts the roster and filters in memory.
- The old `hackos-scanner.db` is deleted without importing it: its rows do not say who made them.
- A phone that stays offline can keep old data until it connects. The server still refuses retired badges.
