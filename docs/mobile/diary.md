# Contacts on the phone (#935)

The Contacts tab, where people keep who they met and the companies they collected, and the staff page that links company
tags. Privacy, data and routes are in [features/diary.md](../features/diary.md).

## Event diary (#935)

`components/diary-screen.tsx` has two segments, People and Companies. `?view=people` or `?view=companies` opens one.
There is no list of attendees: people get in only by scanning them.

- **The list is never stored on the phone**, so a profile hidden later cannot come back from it. Without connection the
  page says so.
- **Scanning works without connection.** The code waits in `lib/diary-pending.ts` and is sent on reconnecting, on focus
  and at launch. It leaves the queue once the server accepts or refuses it; no connection, 429, a server error and an
  expired session keep it. One alert lists the refused ones with their time and reason, because the code names nobody.
- Being scanned by someone who shares their profile adds them too, so the list is read again on focus and on coming to the
  front.
- The star only marks a saved person, for the Favourites filter. Removing is another action, with a confirmation that says
  the other person keeps the contact.
- Search looks in the name, headline, project, challenges, location and own note. Cards never carry an email.
- The bar has the same buttons in both segments and from the first frame. Adding the search after the contacts load leaves
  the list scrolled under the bar on iOS.
- The wallet button opens the badge, which someone else scans. Account opens the ticket (H28).

**Companies** is an album from `GET /api/me/diary/sponsors`, in the server's order: colour when collected and grey when
not. A company outside the album keeps its normal look on its page.

## Scanning

Scan with NFC starts the reader at once (R008). The QR code and typing are in the menu beside it, and the QR code is the
main one on a phone without NFC. Each scan is `POST /api/me/diary/scan` with a new `Idempotency-Key`. Every error has its
own text (`lib/diary.ts`), and none names the person.

| Result | What happens |
| --- | --- |
| A new person | The two photos meet (`connection-celebration.tsx`) and their profile opens underneath |
| A company | Its logo falls on the tile and the count goes up (`company-celebration.tsx`). The last one closes the ring |
| Someone already saved, or a company collected before | No meeting animation, and the count does not change |
| A badge that is also a company's tag | Both are saved. Only the person is celebrated, and the album refreshes behind |

- The page underneath opens only once the animation covers the screen. A tap skips it, and Reduce Motion replaces it with a
  fade.
- "New" is decided against the loaded list, because `apiFetch` does not give the status code (201 or 200).

## Company tags (#935)

Staff with `sponsors:manage` open Account, Company tags: every company with its NFC and QR counts, and a button that links
a tag. A company's page has the switch that lets attendees collect it, its tags and Remove. QR codes are made and printed
on the web.

**Linking a tag** (`useStandTagLink`):

1. The phone reads the UID and writes the same Android record as on a [badge](./nfc.md#androids-new-tag-screen). No link is
   written: the serial number identifies the company.
2. When the NFC session has ended, `POST /api/enterprises/:id/stand-tags` links the serial. **Never call the network while
   the tag is held**: waiting inside the session loses the tag.

- If the write fails the tag is still linked, and the page says so.
- A 409 says whether the tag is already a badge or another company's (`usedBy`).
- A new company is not scannable, and its tags answer `stand_unavailable` until staff turn it on.

### Opening the app from a QR code

`https://<host>/s/<code>` opens `app/s/[code].tsx`, outside the session guard. Signed in, it sends the code to Contacts,
which collects it once. Signed out, `lib/company-tag-link.ts` keeps it in memory until the person signs in.

- iOS needs `applinks:<host>` in `associatedDomains` and the web's `apple-app-site-association`. The NFC plugin has
  `includeNdefEntitlement: false`, because the app never opens an NDEF session.
- Android needs `plugins/withAndroidCompanyTagLinks.js` and `ANDROID_APP_CERT_SHA256` on the web
  ([deploy](../../deploy/README.md)).
