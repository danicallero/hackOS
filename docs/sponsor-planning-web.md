# Sponsor planning on the web (H73)

The enterprise detail page opens with the company's logo and identity over the
logo wash, the same hero language as the public company page.

The whole company is one page, without tabs: read on the page, short edits in
dialogs. The header holds the logo (opens its dialog), name, kind, website,
description, a link for each of those still missing, the publication state (a
button for staff, text for representatives) and **Edit**.

Below, **Before the event** lists everything the company prepares, one row
per step, each linking to where it is done: what is left first, nearest
deadline first, then what is done. A circle marks a step still to do and a
filled check a done one, so the list doubles as the company's progress. Steps:

- **Team** (representatives only): how many people the company has, or, while
  the representative is alone, to invite colleagues; it opens Members, whose
  invitation link brings them in, since each person gives their own allergies
  and answers.
- **Your details** (representatives with event access): their own allergies
  (Preferences), then the meals and activities still unanswered
  (Profile, RSVP).
- Each challenge's next step (description, public criteria, a prize, the
  judging questionnaire, and, for staff only, publishing; H45), or its state
  once nothing is missing; for a representative an unpublished challenge reads
  "Hidden".
- **Talks**: no hour booked, a talk with no hour, or no content; omitted when
  there is nothing to show or book.
- **Merchandising**: no items, or how many there are.
- **Team answers** (representatives only): how many colleagues have not
  answered the meals and activities offered to them.
- **Technical help** (representatives who may offer help, H61): whether their
  helper profile is published, which is what makes the help desk send them the
  teams' requests; it opens the profile's Mentoring tab.

A row shows the deadline the organisation set for that page (Challenges,
Merchandising or Talks), or since when it is overdue. **Members** sits beside
the list (below on narrow screens), then **Tags** for staff or the sponsor
**FAQ** for representatives.

Home's **For you** shows a representative of one company the first row still
to do, by name with what it needs and its deadline, and **Complete** opens it.

The Details, Logo and Publication dialogs each save only their own fields. Each
logo variant has its own preview with upload, removal (both immediate) and an
optional URL field. **Members** lists the company's members plus anyone linked from outside it
(H46). Only staff add or remove members; representatives remove outside people.
The web offers no way to link someone from outside.

Old `?tab=` links still work: `profile` opens Details, `members` and `judges`
scroll to Members, `stand` to Tags, and `invitations` opens `/users/invites` for
staff.

A representative of exactly one company (without `sponsors:manage`) reaches its
page from the **My company** menu entry, and the page has no back link.

In the challenge editor, a representative reads a published challenge's title,
texts and prizes as text in their language, with a notice to write to the
organization for changes. Notes to the organisation, the judging questionnaire
and timing stay editable (H44, H71). Save is enabled only with unsaved changes.
The tab holding the judging questionnaire and timing is **Judging**
("Evaluación"). A representative's **Publication** tab says the organisation
publishes the challenge at the reveal (or when it is scheduled) instead of
showing disabled controls, and **Winners** appears for them only once the
challenge has a winner or a submitted project (H46). Staff see every tab and
control as before.

Each planning page's settings (the gear in Logistics) also hold a **Deadline**,
a calendar day stored as `sponsor_page_instructions.due_on` and served as
`dueDate` by `GET/PUT /api/sponsor-pages/:page` (H71, H73). It is shown beside
the page's instructions and in each company's Before the event list.

The Logistics Challenges sheet lists a representative's own companies before
the others' when sharing is on.

The summary appears for sponsor managers and representatives. Representatives
load challenges through `GET /api/challenges/mine`, managers through
`GET /api/challenges`; both read merch through `GET /api/sponsor-merch`. The API
limits a representative to their own companies and the page scopes the result
to the company being viewed. Accounts without sponsor access do not see the tab.
The Talks and Merchandising rows open that Logistics view
(`/sponsor-logistics`), filtered by the company for sponsor managers.

Activities are not part of this summary until slots own activities (H68-H70).
