# Sponsors

Sponsor routes and request/response contracts are listed in the
[`API reference`](./api-reference.md#sponsors-h43h45-h58-h71-h72-h74). Sponsor
representatives are identified by their `sponsors` membership rows. The
`sponsors:manage` capability grants organization-wide management; unrelated
staff and challenge judges do not gain sponsor portal access through this
feature.

## H71 cross-company reads

Each page has its own organization-managed sharing switch, stored with that
edition's `sponsor_page_instructions` row. `challenges` and `merch` default to
private. Their instructions are trilingual and shown by `page-instructions.tsx`:
one collapsible line, open until the account collapses it, or an icon button
(`variant="button"`) for toolbars. Sponsor managers change both from the page header's
settings gear (`sponsor-page-settings.tsx`): the sharing switch is a menu item
and the instructions are edited in a dialog.

When challenge sharing is on, sponsor representatives can read the title,
description, prizes and notes of other companies' challenges before the
reveal too, so nobody plans the same one, never their criteria. The
dedicated `GET /api/sponsor-challenges` route returns an explicit content
projection without judging panels, evaluations or queue data. It is an
authenticated portal route and does not add content to public feeds. Turning the
switch off makes it return 403 to representatives; a representative's own
records stay editable.

## Planning sheets (H71, H72)

Challenges and merchandising are two instances of one sheet,
`apps/web/src/components/common/sponsor-sheet/`: one row per record, grouped by
company, with inline editors for short values, a labelled detail view per row and
quick row creation. `ChallengesSheet` and `MerchSheet` are content only, so a
hosting page supplies layout and heading; `scope` is `"all"` for the
organisation's pages (`/challenges`, `/sponsor-merch`) or `{ enterpriseId }`,
which makes only that company's rows editable. A
host passes `header` to put the instructions, history, settings gear and add
button in its heading (without it they sit in the toolbar). Representatives use
both sheets from Logistics (`/sponsor-logistics`), where a hosted `PageHeader`
places those actions beside the title; the organisation's two routes take them
there. `/challenges?company=<id>` opens the challenges page filtered by a
company, linked from the company summary for sponsor managers.

| Spreadsheet column | Field | Edited |
|---|---|---|
| Sponsor | owning company | on creation |
| Challenge | `title_i18n`, `description_i18n` | title inline, description in the full editor |
| Challenge notes | `observations` | inline |
| Prizes | `prizes` | full editor |

The notes are private to the company and the organisation (and to other
companies while the page is shared), never public, and stay editable after the
reveal. Criteria and visibility are not on the sheet; they are edited in the full
editor. A title typed inline replaces every language while it has never been
translated, and only the reader's language afterwards.

When merch sharing is on, the merchandising list includes other companies'
rows. Those rows have no edit or delete actions, and the response's
`enterprises` array still contains only companies the caller may edit. The
company-scoped write routes continue to enforce enterprise membership, whether
or not sharing is enabled.

Activities sharing is outside this release. Adding it later should use a
separate page key and independent switch; H73 is also deferred.
