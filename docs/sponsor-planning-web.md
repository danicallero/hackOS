# Sponsor planning on the web (H73)

The enterprise detail page opens with the company's logo and identity over the
logo wash, the same hero language as the public company page.

Its **Summary** tab is where a company's challenges are listed and opened; there
is no separate Challenges tab, and old `?tab=challenges` links land here. Each
challenge shows its title, a description excerpt, its prizes, its publication
state and one next action (description, public criteria, a prize, the judging
panel, then publishing), linking to the editor tab that resolves it.
Merchandising sits beside the challenges (below them on narrow screens) as
compact rows with their location. Each column's "add" or next-step action is a
link button under the content it completes.

**Profile** groups the form in headed rows and keeps unsaved edits while
switching tabs. Each logo variant has its own preview with upload, removal
(both immediate) and an optional URL field saved with the form. **Members**
lists everyone who judges the company, the same for staff and representatives:
members, plus outside judges marked **Judge**, whom representatives add with
**Add judge** (H46). Only staff add or remove members; representatives remove
outside judges only. **Tags** is staff-only.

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
