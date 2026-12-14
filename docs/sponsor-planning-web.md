# Sponsor planning on the web (H73)

The enterprise detail page opens with the company's logo and identity over the
logo wash, the same hero language as the public company page.

The whole company is one page, without tabs: read on the page, short edits in
dialogs. The header holds the logo (opens its dialog), name, kind, website,
description, a link for each of those still missing, the publication state (a
button for staff, text for representatives) and **Edit**.

Below, **Challenges** lists each challenge with a description excerpt, its
prizes, its publication state and one next action (description, public
criteria, a prize, the judging panel, then publishing), linking to the editor tab
that resolves it. **Talks** shows the company's hours and talks and links to
Logistics; it is omitted when there is nothing to show or book.
**Merchandising** and **Members** sit beside them (below on narrow screens),
then **Tags** for staff or the sponsor **FAQ** for representatives.

The Details, Logo and Publication dialogs each save only their own fields. Each
logo variant has its own preview with upload, removal (both immediate) and an
optional URL field. **Members** lists everyone who judges the company: members,
plus outside judges marked **Judge**, whom representatives add with **Add judge**
(H46). Only staff add or remove members; representatives remove outside judges
only.

Old `?tab=` links still work: `profile` opens Details, `members` and `judges`
scroll to Members, `stand` to Tags, and `invitations` opens `/users/invites` for
staff.

A representative of exactly one company (without `sponsors:manage`) reaches its
page from the **My company** menu entry, and the page has no back link.

In the challenge editor, a representative reads a published challenge's title,
texts and prizes as text in their language, with a notice to write to the
organization for changes. Notes to the organisation, the judging panel and
timing stay editable (H44, H71). Save is enabled only with unsaved changes.

The summary appears for sponsor managers and representatives. Representatives
load challenges through `GET /api/challenges/mine`, managers through
`GET /api/challenges`; both read merch through `GET /api/sponsor-merch`. The API
limits a representative to their own companies and the page scopes the result
to the company being viewed. Accounts without sponsor access do not see the tab.
The links under Challenges and Merchandising open that Logistics view
(`/sponsor-logistics`), filtered by the company for sponsor managers.

Activities are not part of this summary until slots own activities (H68-H70).
