# API: sponsors and challenges

Rules of the routes for companies, their challenges and what they bring (H43-H46, H58, H71-H74). How it
all works for a company is in [sponsors](../features/sponsors.md), and hours and talks in
[sponsor planning](../features/sponsor-planning.md). Part of the [API reference](README.md).

## Companies

- A company (`enterprises`) belongs to one edition. Management routes answer 404 for one of another
  edition; its profile, `GET /api/enterprises/:id/profile`, opens from any.
- **The order** on the public site is `priority` (1 first), then `position`. `POST
  /api/enterprises/reorder` only takes companies of the same priority, or moves them all to the
  `priority` it receives.
- `kind`, sponsor or collaborator, is a label for people. The pieces of a campaign draw the logos of the
  visible companies of the kinds their template takes
  ([campaigns](../features/campaigns.md#logos-of-companies-2207)).
- `description` keeps the first translation with text (en, es, gl), for older clients. Edit
  `descriptionI18n`.
- **The profile** answers 404 for a hidden company, except to its representatives and to `sponsors:manage`.
  It only shows revealed challenges and the programme that the reader may see.
- `GET/PUT /api/sponsor-faq` has the questions for sponsors (H58), and `PUT` replaces the whole list.
  Representatives and `sponsors:manage` read it; only the latter edits it.

## Who judges (H46)

Every member of the company judges its challenges, and nobody else does.

- Only `sponsors:manage` adds and removes members, and searches the accounts to do it
  (`/judge-candidates`). Each change applies the role rules of the company, such as giving Sponsor.
- The company's representatives can read who the members are.

## Challenges (H44, H74)

- Staff decide when they are published and shown (`available_from`). A representative edits the content
  and the judging form of their own.
- Once the challenge is visible only staff edit it, except `observations`: the notes for the organization,
  which never reach a public route.
- The judging form is locked for everyone once a team has been evaluated (`409 panel_locked`), except for
  its [weights](./judging.md#evaluation-sheets-h36-h44).
- Every edit keeps a version that never changes. Restoring one creates another, and leaves the visibility,
  the date and the mandatory flag as they are.

## Merchandising (H71, H72, H74)

- `PATCH` only changes the fields it carries, so two people can edit different cells of a row.
- Moving a row to another company needs access to both.
- Every change keeps a copy, also after deleting the row. Restoring brings it back with the same id.
- When an account is removed, its copies stay without the author.
