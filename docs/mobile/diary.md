# Mobile event diary and company tags (#935)

Server behavior: [`diary.md`](../diary.md).

## Event diary (#935)

The first visit opens a three-step tutorial (scan a wristband, see a shared profile,
collect companies); the (?) in the header, left of the wallet button on both segments, reopens it, like the one in My queue. A visit that
starts with a scan, a tag link or another overlay postpones it to the next visit.

`components/diary-screen.tsx`, routed as `app/(tabs)/diary/index.tsx` (its own
`Stack`, like Schedule, so the screen can drive a native header) when the tab
is direct and `app/(tabs)/others/diary.tsx` inside Others (`diary` is an
`OVERFLOW_TAB_KEYS` entry; see `docs/navigation.md` for placement). One
segmented control splits it into **People** | **Companies**. There is no
directory to browse: people get into the diary only by a badge scan. The
`?view=people` / `?view=companies` route parameter opens a segment directly.
Pull-to-refresh, focus and foregrounding refetch, which is also how a person
who was scanned sees the scanner appear (scans are mutual when the scanner
shares a profile, `diary.md`). The list itself is never written to the
offline cache, so a profile hidden later cannot reappear from device storage;
without a connection the screen shows the offline state (`RequestFeedback`:
"You're offline" with Retry). Scanning still works offline: a code that never
reached the server is queued on the device (`lib/diary-pending.ts`, one entry
per code, cleared with the account's other caches), "Waiting for connection: n"
shows above the scan button, and the queue is sent on reconnect, on focus and
on launch. A code the server accepts or refuses leaves the queue; with no connection, too many
requests, a server fault or an expired session it stays. One alert lists what was refused, each with
the time of its scan and the reason, since the code names nobody.
Removing a person asks for confirmation with a body saying the other person
keeps the contact and the connection can stay on public event screens while they do.

### Header

The diary uses the system header, laid out like Schedule. On iOS 26
(`isRealLiquidGlassAvailable`) it is the transparent native bar: the list
scrolls under it with the system scroll-edge effect. iOS has no left-aligned title on the bar row, so the
navigation title is empty and "Contacts" (`tabDiary`) is a leading title without a capsule (`type.title`, `title2` on narrow phones, weight 700, `accessibilityRole="header"`). That title uses a fixed black or white from the color scheme, not the dynamic label color, because iOS 26 flips a bar item's appearance with what scrolls behind it. The native search
(`headerSearchBarOptions`, `integratedButton` placement) and the favorites
star, a native bar button (`star` / `star.fill`) drawn as the same
circle as the search button, sit on the right, after a wallet button (`wallet.pass`, with the tutorial's (?) on its left) that opens the badge/ticket wallet as the same overlay as Account (`WalletReveal` in `components/account-wallet.tsx`, H28), opened on the badge (`initialPurpose="badge"`), the
card someone you meet scans; Account opens on the ticket. The ticket and badge
cards keep fixed sides (ticket left, badge right): a swipe left goes to the
badge, and each card's slide follows from its own index. iOS 26 folds bar items that do not fit into a "…" menu, so the title
is `title2` below 400pt and follows the text setting only from 440pt. The wallet button stays on Companies. On iOS 26, search uses the same native `integratedButton` as Schedule: expanding it replaces the toolbar actions, and canceling restores them. Android and earlier iOS use
the same drawn header as every list (`ListScreenHeader`): the title and one circle each for the (?), the wallet, the star and the search, which
expands into the field. The bar holds the same buttons from the first frame, in
both segments and with nobody saved: adding the search once the contacts load
makes UIKit leave the list scrolled under the bar. Search and the star filter
the segment on screen; Companies match by name and
by the note on them.
Below the header, the scroll content starts with the shared scan pill
(`BadgeLinkActions`, as on the scanner screens), then the People | Companies
control, then the list.

### People

People lists the `kind: "person"` entries of `GET /api/me/diary` (favorites
first, then newest) and a quiet unavailable row for a hidden profile. Saving
and favouriting are separate: the star (`components/favourite-star.tsx`, drawn
as a filled/outline path on Android, whose Material font only has the outline
glyph) only marks a saved person and drives the Favorites filter; the row menu
holds Note (500 characters; `components/diary-note-editor.tsx` is a native
page sheet with circular Cancel and Save and a field above the keyboard, the
same editor for people and stands) and an explicit "Remove from diary" with
confirmation. Un-starring never removes anyone. A speaker or company
representative opened from the schedule or a company page without a scan has
no diary entry, so their profile shows no star, note, remove action or CV row
(the API sends no `cvUrl` and the CV route answers 404 until the scan). Search filters saved cards
locally by name, headline, project, challenges, location and the owner's note,
ignoring accents and case; cards never carry an email, so contact details are
not searchable. Rows (`components/diary-person-row.tsx`) are one full-width
pressable that opens the profile, with the avatar zooming into it on iOS; the trailing star and menu are separate
siblings so they never also open it. A profile hidden after it was saved keeps
only the menu (no star). The diary's header owns the status-bar area on both
platforms; on Android the profile hides the status bar while it is in front.

Contacts orders the actions Ticket, Favorites, Search from left to right,
groups Favorites and Search together, and keeps the wallet/ticket button
on a separate native background (`separateBackground`). Search is the native `integratedButton` search and toolbar actions stay mounted while searching. Legacy headers use the same
grouping with their existing search field. People/Companies switching, saved
contacts, favorites and wallet actions retain their existing behavior.

## Companies album and scanning

Companies is a sticker album (`components/company-album.tsx`) from
`GET /api/me/diary/sponsors`: a progress ring with collected / total, then a
three-column grid in the API's order (sponsor priority, then name, as the public logo grid; collected and uncollected interleaved). Collected companies are full-color logos on a white disc
and zoom (`Link.AppleZoom` on the disc, `AppleZoomTarget` on the company page's logo card) into
the company page. When the reader has scanned that stand, the page also shows
a "Collected <date>" line, Favorite / Note (or Edit note), the note and "Remove from collection" (same
`PATCH`/`DELETE` below, read from `GET /api/me/diary/sponsors`); without a scan they are absent. Companies in the album that are not collected yet are the same disc with the logo desaturated and faded (`Desaturate`, a saturation blend overlay: RN's `filter` has no grayscale on iOS), on the page too with a neutral hero and "Visit their booth to collect it"; they open the page like collected ones, while companies outside the album (not scannable) keep the normal full-color look. The album lists
every revealed scannable company, even before its tags are generated. The zoom source is a plain
untransformed view (the scan celebration animates inside it), so open and dismiss zoom work.
Stand favorites and notes use the same `PATCH`/`DELETE /api/me/diary/:entryId`.

Scanning follows R008: the primary "Scan with NFC" control opens the existing
reader immediately (`lib/nfc-reader.ts`, UID only, never writes or claims the
tag; `lib/nfc-uid.ts` normalization), one tap from the list. "Scan QR code"
(the gated `QrCamera`) and "Enter code" sit in the compact ellipsis menu.
"Enter code" opens the shared `ScannerCodeEntry` with `appearance="system"`
(the light/dark card of the note editor, not the dark camera card) and a title
that fits badges and stand tags alike. On hardware without NFC the primary
control becomes "Scan QR code". Canceling any
input sends nothing. Each scan is `POST /api/me/diary/scan` with a fresh
`Idempotency-Key`. A saved person is pinned in a Saved section at the top of
People; a collected stand switches to Companies, where its badge springs in
with a fading halo and a success haptic. Every error code (`diary_code_unknown`,
`badge_revoked`, `profile_not_shared`, `stand_unavailable`, `diary_self`, 403
for an account without event access, 429) maps to its own localized alert
(`lib/diary.ts`); none names a person. Badges, stand tags and the staff
scanners share the NFC-A UID encoding, so a stand tag is never accepted as a
badge (`diary.md`).

## Celebrations

A scan that adds a person who was not yet in the loaded
diary (never a re-scan, never a stand) plays `components/connection-celebration.tsx`:
a transparent full-screen `Modal` (or, for a QR scan, an overlay inside the
scanner's own modal, which stays up until the result arrives so the animation
starts at once instead of waiting for the camera to slide away) where the viewer's photo (from `useMeContext`)
and the scanned person's slide in from opposite edges (a 0.85 s ease-in that keeps accelerating until they meet, which
starts after about 0.2 s, once the overlay has painted) and meet with a
single spring overshoot (damping ratio about 0.6, no repeated wobble). Then a ring,
ten particles in the accent color burst from the join (about
3.2 s; a tap skips it). The ring and particles stay hidden until the burst.
The new person joins the list, and their profile (`/people/[id]`) opens, only
once the overlay covers the screen (about 0.2 s in, or on an earlier skip), so
the card never shows before the animation and the profile is already open
underneath when it fades. The photos are the usual `UserAvatar` (initials until
the authenticated photo draws), and every beat is a Reanimated transform driven
by shared values, so the frames stay on the UI thread.  Haptics through
`lib/haptics.ts`: light and medium as the photos approach, success at the
merge (the lib has no user setting; it is best-effort and silent where there is
no engine). A tap anywhere skips it; it never outlasts its timer. Under
reduced motion it is a 1.1 s crossfade of the two photos and the glyph, with no
travel, ring or particles and only the success haptic. It announces
`diaryConnected` ("You are now connected with {name}") to screen readers and
labels the overlay with it. The API reports `created` only as the status code
(201 vs 200), which `apiFetch` does not expose, so "new" is decided against the
loaded diary entries. Not verified on a device.

Scanning a stand (QR, NFC or a `/s/<code>` link) plays `components/company-celebration.tsx` instead:
the logo springs in over a wash of its own color (`useImageTint`) with pulsing rings and a rising
haptic beat (about 3 s), and the company page opens underneath as it fades. Tap to skip.

Menus use `MenuTriggerIcon` (`native-ui.tsx`)
as their visible trigger: a `Pressable` inside `MenuView` takes the touch
before the menu on Android, so the menu never opened.

Physical NFC and camera verification is still pending; tests mock both
(`lib/diary.test.ts`, `lib/directory.test.ts`, `test/ui/diary-screen.test.tsx`,
`test/ui/person-profile.test.tsx`).

## Company tags (#935)

A tag may simultaneously be a current person badge and an explicitly assigned
company tag; unassigned and former person badges are valid company tags too.
Agenda scans resolve the latest server assignment (including a reassignment
while waiting for account locks), save both public destinations atomically,
and return the company in `relatedEntries` alongside the primary person.
`DiaryScreen` refreshes the album without switching tabs or playing a second
company animation while the person celebration opens their profile. Stand-only
scans retain the company album/highlight flow. A private profile is never saved
or revealed just because its badge also identifies a public stand.

Company tags are what attendees scan to collect a company in their Diary
([`diary.md`](../diary.md#company-tags)): NFC tags or wristbands linked by
serial number, and printed QR codes. Staff with `sponsors:manage`
(`canManageStands` in `lib/tabs.ts`, the same gate as the web Company tags
page) open Account → Staff → Company tags (`components/stands-screen.tsx`,
routed as `app/others/stands.tsx`). The screen lists
`GET /api/enterprises/stands` alphabetically with a name search (accent- and
case-insensitive). Search is the native header search
(`headerSearchBarOptions`, `integratedButton`) on iOS 26 Liquid Glass and the
shared `ListScreenHeader` search on older iOS and Android, as on People.
Each row shows the logo, the name, the NFC and QR counts (with "Not
scannable" for a company attendees cannot collect yet), a round NFC button
that links a tag directly and a chevron.

Both Company tags screens keep the `ScrollView` (with
`contentInsetAdjustmentBehavior="automatic"`) as the screen's root element so
the native large title collapses into the inline title as it scrolls; a
wrapping `View` hides the scroll view from the native header and the first
card draws under the title. The NFC modal lives inside the scroll view, and
only the legacy header (no Liquid Glass) wraps it.

### Company detail

Tapping a row pushes `app/others/stand/[id].tsx`
(`components/stand-detail-screen.tsx`, titled with the company name). It
reads the same staff list and shows:

- a "Scannable" switch that turns the company's scanning on or off (`PUT
  /api/enterprises/:id/stand-scannable` `{ scannable }`, the web Company tags
  call, with a fresh `Idempotency-Key`); it flips at once and rolls back with
  an alert if the request fails, and while off the section footer says
  attendees can't collect the company;
- a filled "Link tag" button, the same read as the list's NFC button;
- the linked tags in "NFC tags" and "QR codes" sections (label above the
  serial or token, monospaced). Swiping a row reveals Remove (also a
  VoiceOver/TalkBack action); after a native destructive confirmation (a QR
  warns that printed copies stop working) it calls `DELETE
  /api/enterprises/:id/stand-tags/:tagId` with a fresh `Idempotency-Key`. A
  failure keeps the row and shows the server's reason. The list reloads on
  return, so its counts follow.

### Provisioning a tag

The row's NFC button and the detail's "Link tag"
start reading at once (R008), through one shared hook
(`useStandTagLink` in `components/stand-tag-link.tsx`, with the Android read
sheet). It is the same tap as accrediting a badge, in the same order:

1. `startNfcRead` with `claimBadge` (`lib/nfc-reader.ts`, serialized with the
   other scanners) reads the UID (`lib/nfc-uid.ts`, the encoding every scanner
   uses) and writes only the Android package claim of the badge flow
   (`nfc-badge-claim.ts`: MifareUltralight pages on Android, the iOS
   tag-reader session on iOS), so Android hands the tag to hackOS. No
   `/s/<code>` link is written: the company is identified by the serial;
2. after the NFC session ends, the screen links the serial:
   `POST /api/enterprises/:id/stand-tags` `{ kind: "nfc", uid }` with a fresh
   `Idempotency-Key`. The API call never runs while the tag is held: waiting on the network inside the session loses the tag. Writing
   first is harmless because the claim is the record every badge already
   carries. A 409 says whether the wristband is already someone's badge ("use
   an unassigned one") or already a company tag (`standLinkErrorKey`, from
   `usedBy`); any other failure shows the server's reason. A failed claim
   write still links the serial and says so (`claimFailed()`).

A company must also be scannable before its tags award the medal: a new
company is not (its row says "Not scannable"), and scanning answers
`stand_unavailable` until staff turn it on (the detail switch, or web Company
tags).
On the list, the result line offers "Link another" for the same company, so
several tags or wristbands are linked in a row without leaving the screen; on
the detail the new tag appears in "NFC tags" and the button stays in place. On hardware without NFC the actions stay
disabled and one line points to serial-number entry on the web. QR codes are
generated and printed from the web.

### Opening the app from a QR code

The printed link opens `app/s/[code].tsx`, which is
outside the session guard: signed in, it sends the code to the Diary
(`?view=companies&collect=<code>`, `collectCompanyTagHref`), which collects it
through `POST /api/me/diary/scan` once and celebrates on the Companies album;
signed out, it keeps the code (`lib/company-tag-link.ts`, in memory) and
`RootLayout` resumes it after sign-in. Native wiring in `app.config.ts`:

- iOS: the `react-native-nfc-manager` plugin with `includeNdefEntitlement:
  false` (TAG reader format only; the claim is written through the tag-reader
  session, never an NDEF reader session) and `applinks:<host>` next to
  `webcredentials` in `associatedDomains`; the web serves the matching
  `apple-app-site-association` (`applinks` for `/s/*`);
- Android: `plugins/withAndroidCompanyTagLinks.js` adds a VIEW + BROWSABLE
  `autoVerify` filter for `https://<host>/s/…` to the main activity; the
  badge `TECH_DISCOVERED` filter (`withAndroidNfcTagClaim.js`) is unchanged
  and is what opens the app from a linked NFC tag. App Link verification
  needs `ANDROID_APP_CERT_SHA256` on the web
  ([`deploy/README.md`](../../deploy/README.md)).

These native changes need a new build. The flow is covered by
`lib/nfc-reader.test.ts` (claim writes, with `react-native-nfc-manager`
mocked),
`test/ui/stands-screen.test.tsx`, `test/ui/stand-detail-screen.test.tsx`,
`test/ui/company-tag-link.test.tsx`,
`lib/company-tag-link.test.ts`, `test/company-tag-links-plugin.test.tsx`, the
Diary `collect` test and `lib/tabs.test.ts`. It has not been tested on NFC
hardware, and the universal/app links have not been opened on a device or
simulator build yet.
