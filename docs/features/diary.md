# Event diary (#935)

The private list of the people and companies an attendee met at the event. People get
into it only by scanning their badge or ticket, and companies by scanning one of their
tags. A saved person is shown with their opt-in [public profile](./public-profile.md)
(#934). The interface calls it Contacts ("Agenda", "Axenda"); the code, routes and tables
say `diary`.

Code: `apps/api/src/modules/diary/`, and `apps/api/src/modules/sponsors/stands.ts` for the
company tags. The mobile screens are in [mobile diary](../mobile/diary.md).

## Privacy rules

Scanning and reading the diary needs event access and no capability, so representatives and
judges have one too.

- **No browsing.** There is no people directory and no way to save someone by id. That is
  a product decision (#935): scanning a badge is a deliberate exchange in person, and
  browsing everyone is not. No capability, not even `*`, lets an attendee read the profile
  of someone they have not saved, except the people the schedule and the company pages
  already show ([public profile](./public-profile.md#what-a-reader-sees)).
- **Only the public card.** A saved person is shown with the public profile fields and a
  company with its public card. No badge, ticket or email appears in a response.
- **Hidden profiles reveal nothing.** Scanning someone who does not share their profile
  answers `profile_not_shared` (409), without a name or id, and stores nothing.
- **Never copied.** Only the owner's favorite and note are stored. The card is read each
  time, so a person who stops sharing or loses access shows as unavailable
  (`person: null`), and a company that is hidden again as `sponsor: null`. The owner can
  still remove the entry.
- **Private to the owner.** Anyone else gets 404, and staff have no route to read diaries.
  Diary writes are not in the audit log: that would copy private contacts into a list that
  staff read.
- **Nothing reaches the company.** Scanning a tag gives the attendee the company's card and
  tells the company nothing.
- **No notice.** The scanned person gets no push, and no realtime event carries diary data.
- Scans are limited to 20 a minute per account
  ([rate limiting](../api/rate-limiting.md)).

### The TV connections graph

The list, notes and favorites are private, but the existence of a connection is not: it
feeds the public connections graph on the [TV screens](./tv-screens.md). Two people are
joined while either of them keeps the entry, so removing a contact leaves the line if the
other keeps theirs; web and mobile say so when removing one. Only people who share their
profile appear. What the screen shows and how to leave it is in
[public profile](./public-profile.md#the-tv-connections-graph).

### Mutual scan

Scanning a person also puts the scanner in that person's diary, in the same transaction.

- It happens only while the scanner shares their own profile. Otherwise the other person
  would get a card the scanner never agreed to show. Nobody needs to share in order to
  scan: then only the scanner saves the contact.
- It is skipped if the scanned account is being removed or has no event access.
- Accounts are locked in ascending id order, so two people scanning each other at once
  cannot deadlock.
- Removing an entry never removes the other side's. A later scan adds it again.
- Companies are always one-way.

## Data

`diary_entries` holds the owner, one target (a person or a company), `starred` and a note
of up to 500 characters. Partial unique indexes per owner, target and edition make a second
scan, a retry and a concurrent save end in one row. Nobody can save themselves.
Writes lock the owner's row and answer 409 if the account is being removed.

Entries belong to an edition: lists and scans use the viewed one, changing an entry of
another edition answers 404, and a tag of a closed edition answers 409 `edition_closed`.

## Scanning

`POST /api/me/diary/scan` takes the code as read. It accepts a badge serial number, a
ticket, a company tag, or a tag link on the host of `WEB_URL`.

One code can be a person's badge and a company's tag at the same time. The server looks for
both and saves what is available:

- The person is the main entry and the company comes in `relatedEntries`. 201 if something
  was new and 200 if not; notes and favorites are kept.
- If one of the two is not available, the other is still saved. If neither is, the answer
  is one of `profile_not_shared`, `diary_self`, `stand_unavailable` or
  `diary_code_unknown`, and none names the person.
- The holder of a badge is checked again after locking the accounts, and a badge that
  changed hands meanwhile is retried with its new holder.
- Serial numbers ignore case. Tickets do not.

## The companies to collect

`GET /api/me/diary/sponsors` lists the revealed companies that staff marked as scannable
(H45), plus the ones the person already collected, even if
scanning was turned off later. So progress never goes backwards. A company that is hidden
again leaves both counts. They come in the order of the public logos, collected or not.

`enterprises.stand_scannable` is off by default, so a company without a stand never shows
up. A scannable company without tags is listed, but nobody can collect it yet.

## Company tags

What attendees scan to collect a company: an NFC tag or wristband, or a printed QR. Staff
with `sponsors:manage` create them. The company's representatives cannot see or change
them. The schema calls them stands (`sponsor_stand_tags`).

- A tag belongs to the company, not to a person. A company can have several, each with an
  optional label of up to 40 characters ("Table 3").
- An NFC tag is identified by its serial number and a QR by `STAND-` plus 16 characters.
- The same wristband can be a person's badge and a company's tag. Saving the person never
  saves their company unless staff linked that wristband to it.
- A code belongs to one company; a second one gets 409 `stand_tag_in_use` with `usedBy`
  (`ticket` or `stand`). The exception is a tag of a closed edition, which can
  [move](./editions.md#6-reassigning-tags-wristbands-and-badges).
- Removing a tag does not touch the badge, and changing a badge does not move the tag.

Routes for `sponsors:manage`. Writes accept `Idempotency-Key`, and writes and exports are
audited:

| Route | Does |
|---|---|
| `GET /api/enterprises/stands` | Every company with its tags |
| `PUT /api/enterprises/:id/stand-scannable` | Turns collecting on or off |
| `GET`, `POST /api/enterprises/:id/stand-tags` | Lists or adds the tags of a company |
| `PATCH`, `DELETE /api/enterprises/:id/stand-tags/:tagId` | Changes the label or removes the tag |
| `GET /api/enterprises/:id/stand-tags/:tagId/qr.svg` | The printable QR |
| `POST /api/enterprises/stands/qr` | One QR for each scannable company without one. Running it twice creates nothing |
| `GET /api/enterprises/stands/codes.csv`, `/qr.zip` | Exports of the scannable companies; 409 `stand_codes_empty` if there is nothing. The audit row has counts and never codes |

On the web they are in Companies › Tags (`/enterprises?view=stands`) and in the Tags section
of each company. On mobile, staff link a wristband by tapping it
([company tags](../mobile/diary.md#company-tags-935)).

## Tag links

Every tag has a link, `https://<host of WEB_URL>/s/<code>`, and printed QR codes contain it.
NFC tags hold no link: they are read by serial number. There is no separate secret in the
link, because any phone can read the serial number anyway.

- With the app installed, the link opens it and collects the company. This needs the
  associated domain on iOS and `ANDROID_APP_CERT_SHA256` on Android
  ([`deploy/README.md`](../../deploy/README.md)).
- Otherwise `/s/[code]` on the web collects it. Signed out, it asks to sign in and comes
  back to the link.

## Web

`/people` has two tabs, People and Companies. People are added with the app, which has the
scanner; the web shows and edits what was saved.

Saving and marking as favorite are separate: removing a favorite never removes the entry,
which has its own "Remove" with a confirmation. The page refreshes on the `directory` topic
and when the window gets focus.

## Account removal (H54)

Both deleting and anonymizing remove the person's diary and every entry about them in other
diaries. Their data export includes their own entries. What others noted about them is
those people's private data and is not exported.
