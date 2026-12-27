# Sponsors

Sponsor routes and request/response contracts are listed in the
[`API reference`](./api/sponsors.md#sponsors-h43h45-h58-h72-h74). Sponsor
representatives are identified by their `sponsors` membership rows. The
`sponsors:manage` capability grants organization-wide management. Staff can
open only the Company portal views granted by their capabilities; a sponsor
association gives representatives their own companies' views.

## Representatives of several companies (H44, H68, H72)

A person can hold `sponsors` rows for several companies in one edition and acts
for each of them with the same rights as a single-company representative.
`GET /api/enterprises/mine` returns `{ enterprises }`, every company the caller
represents in the viewed edition by name (empty for nobody). On the web:

- The Company portal opens a representative's company directly when they have
  one, and lists their companies when they represent several.
  The sidebar entry sits after Home either way: **My company** for exactly one
  (`soleSponsorEnterpriseId`), **My companies** for several.
- In Logistics, Merchandising and Challenges show every company the person
  represents as its own editable group, with the company column naming each
  row's owner and a company picker on new rows. RSVP lists each company's
  members under its name; a cell shows only a given answer (unanswered and not
  asked are blank), and the totals row names each answer with its count. Talks acts for one company at a time: the Logistics
  page picks it in the header and passes it to `SponsorScheduleTab` as
  `company`, with the person's other companies as `siblings`; the booking panel
  names the company, and an hour a sibling holds shows that company's name and
  switches to it when pressed.
  `?company=<id>` preselects one of the person's companies (Talks) or filters by
  it (the other views).
- Accepting a sponsor invite on an existing account (`POST
  /api/invites/link-account` returns `enterpriseId`) replaces the invite page
  with that company's page and confirms it with a toast.

A representative can read their own company's page
(`GET /api/enterprises/:id/profile`) before the reveal, because onboarding ends by
handing them to it (H59). That page still lists only revealed challenges. Any other
hidden company answers 404 to them, as it does to every attendee without
`sponsors:manage`. The Company portal opens the record below its tabs, with
the logo and name above the website and publication state, and a ruled description
section in the left content column. The back arrow appears only when there is a
company list to return to, and always returns to that list within the portal.
Planning tasks stay in one column and members plus manager tags or representative
FAQ stay together in the other. Its details editor previews the public header,
website and description using the current draft. Staff can edit a company's
category, priority, representative limit and visibility in Details;
representatives only edit their presentation.
The tags section keeps NFC and QR actions in its heading, followed by the
company's tags or an NFC-themed empty state, then any scanning activation notice.
The company overview groups unfinished planning actions under To do and links
talk summaries to Talks. Suggestions include missing profile fields and the
organisation's text entries from the sponsor FAQ; questions remain in FAQ.

## Role in Discord (H43)

Representatives can get the sponsor role of the event's Discord server by themselves, from a button in a
channel. It follows their `sponsors` rows: see [Discord](./campaigns/discord.md#the-role-of-the-sponsors-h43).

## H71 cross-company reads

Each page has its own organization-managed sharing switch, stored with that
edition's `sponsor_page_instructions` row. `challenges` and `merch` default to
private. `schedule` (the talks page) is private too. Instructions are trilingual and shown by `page-instructions.tsx`:
one collapsible line, open until the account collapses it, or an icon button
(`variant="button"`) for toolbars. Sponsor managers change both from the page header's
settings gear (`sponsor-page-settings.tsx`): the sharing switch is a menu item
and the instructions are edited in a dialog, together with the page's deadline
(`due_on`, served as `dueDate`; H73).

When challenge sharing is on, sponsor representatives can read the title,
description, prizes and notes of other companies' challenges before the
reveal too, so nobody plans the same one, never their criteria. The
dedicated `GET /api/sponsor-challenges` route returns an explicit content
projection without judging panels, evaluations or queue data. It is an
authenticated portal route and does not add content to public feeds. Turning the
switch off makes it return 403 to representatives; a representative's own
records stay editable.

When the talks page is shared, `GET /api/sponsor-activities` returns other
companies' activities that have an hour, with title, description, type and speaker
names (never their accounts). `?enterpriseId=` names the company being planned
for and leaves out only that one, so a representative of several companies also
sees the talks of their other companies; without it every company they
represent is left out. A talk without an hour is a draft and is never shared
(H69). Representatives see each talk's title, next to its
company, on the hour it takes, and nothing more; they cannot edit them.

## Planning sheets (H71, H72)

Challenges and merchandising are two instances of one sheet,
`apps/web/src/components/common/sponsor-sheet/`: one row per record, grouped by
company, with inline editors for short values, a labelled detail side panel per row and
quick row creation (on phones, or without inline editing, the new row is a side
panel too). `ChallengesSheet` and `MerchSheet` are content only, so a
hosting page supplies layout and heading; `scope` is `"all"` for the
organisation or `{ companies }`, the companies the person represents, which
makes only those companies' rows editable. A host passes `header` to put the instructions, history and settings gear
(secondary actions) and the add button (primary action) in its heading (without it they sit in the toolbar). Everyone
uses both sheets from [Logistics](./navigation.md#sponsor-logistics)
(`/sponsor-logistics`), where a hosted `PageHeader` places those actions beside
the title. Staff do not get redirected out of the Challenges view: holders of
`sponsors:manage`, `queue:admin` or `challenges:manage` use the shared sheet
there, as do sponsor managers. `?company=<id>` opens either sheet filtered by
a company, linked from the company summary for sponsor managers.

| Spreadsheet column | Field | Edited |
|---|---|---|
| Sponsor | owning company | on creation |
| Challenge | `title_i18n`, `description_i18n` | full editor |
| Prizes | `prizes` | full editor |
| Observations | `observations` | inline |

The notes are private to the company and the organisation (and to other
companies while the page is shared), never public, and stay editable after the
reveal. Criteria and visibility are not on the sheet; they are edited in the full
editor. Pressing a challenge the reader can edit opens that editor; another
company's challenge opens as a read-only detail.

When merch sharing is on, the merchandising list includes other companies'
rows. Those rows have no edit or delete actions, and the response's
`enterprises` array still contains only companies the caller may edit. The
company-scoped write routes continue to enforce enterprise membership, whether
or not sharing is enabled.

On desktop, merchandising fields are edited in the list and adding appends an
empty row to it. On phones a row opens its detail and adding opens a dialog.

Activities sharing is outside this release. Adding it later should use a
separate page key and independent switch.

## Representative invitations (H8, H43)

Representatives can invite colleagues from their company’s Members section. Each new role-free sponsor link expires after seven days or ten redemptions; representatives can copy or withdraw any listed active link. Creating another link does not invalidate existing links, so each can be withdrawn independently. Redemption links the claimant to that company using the existing user-invite flow. The enterprise-access policy permits a representative to manage only their own companies and sponsor managers within their existing scope; creation and withdrawal are audited transactionally, and creation supports idempotent retries. The list excludes links with assigned roles, unlimited expiry or unlimited redemptions. Staff invitation management remains unchanged.

### Representative limit (H43, H46)

Sponsor managers can cap how many representatives a company has from the company's details dialog (`enterprises.representative_limit`, empty means unlimited); the change is audited with the update. With a cap set, the Members section shows how many representatives the company has against it. The cap only bounds links a representative created (`user_invite_links.created_by_representative`): while the company is at or over it, representatives cannot create links (the action is disabled with the reason, and the API answers 409 `representative_limit_reached`), and their existing links cannot be redeemed. The claim page says the company reached its limit and to contact the organisation. Links the organisation creates, including through the same company route, and members staff add by hand always seat the person. Redemption locks the company row before counting, so concurrent claims for the last seat have exactly one winner; someone already representing the company takes no new seat. Lowering the cap keeps every existing member.
