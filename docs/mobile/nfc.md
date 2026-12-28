# NFC badges (H22-H26)

How the app reads and links the event's NFC badges. The queue and the rules of a scan are in
[scanner.md](./scanner.md).

## NFC accreditations (H22–H26)

Badges are NTAG213 tags. The badge id is the tag's hardware UID: seven bytes, as 14 upper-case hexadecimal digits without
separators. Scanners use nothing else from the tag.

- An external reader that types like a keyboard works in Enter code if it sends all 14 digits in order, with the leading
  zeros and without separators.
- The camera still reads tickets, Wallet codes and other QR badges.
- Badges are linked and replaced from a person's page. NFC is the main action, with the QR code and typing as
  alternatives. All three use the same checks, and cancelling changes nothing.

## Reading

| | iPhone | Android |
| --- | --- | --- |
| General scanner | One system sheet per tap | Reading from the start, and it stays on between reads |
| Meals and activities | Tap the symbol to start a loop; tap again or cancel to stop | Reading from the start; it pauses for the result and for questions |

- The symbol is blue while reading and grey when off. Tapping it switches it.
- Leaving the screen or the app stops reading. The next session waits until the previous one has closed.
- No camera is mounted and no camera permission is asked until someone chooses the camera.
- NFC controls appear only when the phone has NFC. Asking for that does not start a session.
- A linked badge or a scan by NFC goes through the same lookup, repeat question, revocation and queue as one by camera.

## Native reader

`lib/nfc-reader.ts` runs one session at a time.

- **iOS** uses `MifareIOS`. Our package patch takes the UID without `connectToTag` and skips the automatic NDEF read, so
  blank tags work and the sheet closes at once.
- **Android** uses NFC-A reader mode without the NDEF check, and takes the UID from the discovery event. The listener is
  installed before reader mode starts, or a tag already on the phone would be missed.

### Android's "New tag" screen

NTAG213 tags come with an NDEF container in page 3 that cannot be erased, and no record. Pixel phones then open the
system's "New tag" screen. Three things avoid it:

| When | What |
| --- | --- |
| hackOS is closed | `plugins/withAndroidNfcTagClaim.js` declares a `TECH_DISCOVERED` filter for `NfcA`, so the badge opens hackOS |
| hackOS is open and not scanning | `setNfcShield(true)` keeps reader mode on without a listener, so the tap does nothing |
| The badge was linked by NFC | Linking writes an Android Application Record (`lib/nfc-badge-claim.ts`), so any Android phone opens hackOS, or Google Play without it |

Limits of the filter: another app that claims `NfcA` makes Android ask which to open, Android 16 lets the person turn it
off per app, and targeting an SDK above Baklava will need `DISPATCH_NFC_MESSAGE` on the activity.

The record holds **no attendee data and the tag is never locked**. It is written with raw page commands, the header last,
and every page is read back. If writing fails the badge is still linked by its UID, and the screen says so
(`scannerNfcWriteFailed`). Scans never write.

Both platforms write with those raw commands, so the iOS entitlement stays `TAG` only.

## Testing

Expo Go and the simulators cannot read NFC. Use an iPhone and an Android phone with the same tag, and check that both read
the same UID, linking, replacing, a revoked badge, a repeated meal, a scan without connection, cancelling and opening
again, and leaving the app while reading. The Apple capability and profiles are in
[credentials.md](./credentials.md).
