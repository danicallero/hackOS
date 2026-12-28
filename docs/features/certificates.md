# Certificates (#1083)

PDF documents issued by the organisation that anyone can check with a code: attendance, hours, activities, accepted spot and those
created in settings. This document says who gets each one, when it stops being valid and how it is checked. Code:
`apps/api/src/modules/certificates/`.

**They carry no signature or electronic seal.** The trust comes from the issuer printed on them and from a public page for a code nobody can
guess. What needs a real signature is requested and signed by email.

## Where things are

| What | Where | Capability |
|---|---|---|
| Review people and give hours | `/users?view=certificates` and the person's Certificates tab | `presence:manage` |
| Issued documents, guests | `/certificates` | `presence:manage` |
| Types, attendance policy | `/certificates/settings` | `presence:manage` |
| Attendance and UDC CSV | The Export CSV menu of the review | `logistics:stats` |
| Own certificates | My profile, Wallet | Access to the event |
| Check one | `/verify` and `/verify/<code>` | Public |

## Who gets one

### Attendance policy

One for each edition, audited. It applies to the types with the attendance policy.

| Setting | Effect |
|---|---|
| `minHours` | Hours inside the venue that give the certificate. Only confirmed time counts (H24). Empty turns automatic issue off |
| `minReviewHours` | From here, and below `minHours`, staff review case by case. Empty, there is no review |
| `awardHours` | Hours printed on automatic certificates. Empty, the measured ones |
| `issuerName`, `issuerTaxId` | Who issues them, and the tax id printed after the name |

**Changing `awardHours` revokes the automatic certificates already issued in that edition.** Those with hours given by hand stay.

### Requirements of each type

| Field | Effect |
|---|---|
| `requiresEventEnd` | Not before the event ends. Attendance has it on, because it says the person completed the event |
| `demoRequirement` | To have presented: to any challenge, to a mandatory one or to a chosen one. A challenge a certificate needs cannot be deleted (409 `challenge_required_by_certificate`) |
| `exemptRoleIds` | Roles that skip the hours, the wait and the presentation, such as organisers |
| `audienceRoleIds` | Roles that can receive it. Empty, everyone |
| `selfService` | People download it themselves. They need access to the event |
| `allowGuests` | For people without an account, only issued by staff |
| `identityPolicy` | Without identification, optional or required |
| `requiresActivity` | The name of a talk or activity is required |

The types are shared by all the editions. Two editors at once do not overwrite each other: the second gets a conflict. Turning a type off
does not revoke what was issued.

When someone does not meet the requirements, the answer says which one is missing (`certificate_hours_not_met`, `certificate_review_required`,
`certificate_event_not_ended`, `certificate_demo_required`, `certificate_demo_jury_required`, `certificate_not_available`).

### Hours given by hand

Staff see the door passes and scans of the person and decide the hours, with a reason. They may differ from the measured ones, which never change. A
missed meal is a hint, never a reason to refuse by itself.

- The hours allow every type of attendance, also with automatic issue off. They stand in for the presentation, but not for the
  wait until the event ends.
- Changing them revokes the attendance certificates with other hours. The person downloads new ones, with another code.
- Approving, issuing and removing the account take turns on the person, so none works with old data.

## Types that come with hackOS

| Type | Says | Note |
|---|---|---|
| Attendance | That they took part and completed the event | Never says hours |
| Attendance hours | The same, with the hours | |
| Activities | Each activity where they were scanned, without meals | With none, 409 `certificate_no_activities` |
| Accepted spot | That they have a place, not that they attended | For everyone with access to the event, staff included. No requirement can be added |

**Accepted spot follows access.** When someone loses their last role with access, or their account is suspended, database triggers revoke it
(`event_access_lost`). Swapping roles in one transaction keeps it. If access comes back, a new one can be requested; the old one stays revoked.

For HackUDC 2027 this type prints the admission letter in `admission-letter.ts`. **The code recognises it by the name of the event and the year.**

Created types write their own text in three languages with `{recipient}`, `{event}`, `{issuer}`, `{activity}`, `{hours}`, `{dates}` and `{venue}`. They only say
hours if these were given by hand or come from `awardHours`.

## Life of a certificate

- There is one valid document for each person, type, activity, language and edition. Asking again returns the same one.
- Its text, hours and activities are frozen when it is issued.
- If the person attends more later, Attendance hours and Activities offer Update. The new one has another code. **The old one is still valid**
  as it was, and its page says there is a newer one.
- Revoking needs a reason. The page then says revoked without personal data, and the PDF is deleted.
- Removing the account (H54) deletes its certificates of every edition, and their codes answer 404 like unknown ones.
- Issuing in bulk skips those who are missing the event end, the presentation or the activities, and does not repeat what exists.
- A guest is issued with a name and, with the attendance policy, with hours and a reason, because there is nothing measured.

## The PDF

**There is one copy.** The first download draws it and stores it with its SHA-256. Everyone receives the same file afterwards. A copy that does not match its
hash is never served (500 `certificate_copy_corrupt`). To draw it again, revoke it and issue another.

- **The identity number is printed as it was at that first download.** It is in the PDF on purpose, because its owner sends it to administrations. The
  data of the check and the lists never return it.
- Every page ends with a QR, the code and how to check it (`lib/pdf-copy-footer.ts`). A new PDF for participants must use `stampCopyFooter`
  and leave `COPY_FOOTER_RESERVE` free.
- The font (Arimo) and the logo are in `apps/api/assets` and read from the working directory. Emoji are dropped. A letter the font does not have makes it
  fail with 409, because a name must not be printed wrong.
- `embedDocumentFont` pads each glyph to an even length. Without it, viewers drop letters although the text can be selected: `@pdf-lib/fontkit`
  writes that table wrong.

## Checking one

`/verify/<code>` shows the official PDF. It can also compare a file: the browser works out its hash and only sends that. `/verify` does it without a code.
Search engines are told not to index them, the referrer is not sent, and the PDF is limited to 60 requests a minute for each address.

## CSV for universities

Both have people with confirmed hours or hours given by hand, filtered by university but not by the state chosen in the list. Each download is audited. The
university is the one in their newest application, or else in their profile.

| Format | Rows | Hours |
|---|---|---|
| General | Also those pending review | Measured and certified, in two columns |
| UDC | Only those who get the certificate | Certified. The columns are those of the university's template, one row for the whole event |

The door and activity exports always have the measured data, never the given hours.

## Editions

Each certificate and each award belongs to an edition. Staff work on the one being viewed, and one of another edition answers 404.

A closed edition does not let staff issue, revoke or change settings. **Its participants can still get their own certificate**, and all of them can
still be checked. See [editions](./editions.md).
