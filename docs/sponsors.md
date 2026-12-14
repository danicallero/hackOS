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
description, criteria and prizes of other companies' challenges. The dedicated
`/api/sponsor-challenges` routes return an explicit content projection without
judging panels, evaluations or queue data. They are authenticated portal routes
and do not add content to public feeds. Turning the switch off makes these
routes return 403 to representatives; a representative's own records remain in
the existing company-scoped challenge workspace.

When merch sharing is on, the merchandising list includes other companies'
rows. Those rows have no edit or delete actions, and the response's
`enterprises` array still contains only companies the caller may edit. The
company-scoped write routes continue to enforce enterprise membership, whether
or not sharing is enabled.

Activities sharing is outside this release. Adding it later should use a
separate page key and independent switch; H73 is also deferred.
