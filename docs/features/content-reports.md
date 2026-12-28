# Content reports (H18)

Attendees see content written by other attendees: project pages in the gallery and the
public profile of the people in their diary. They can report either one, and organizers
review the reports in the web app. There is no messaging between users, so reports cover
published content only.

## Filing a report

`POST /api/reports` takes `projectId` or `userId`, a reason (`inappropriate`,
`harassment`, `spam`, `other`) and up to 500 characters of detail.

- Only event attendees can report (403).
- A project must be one the reporter can see and not their own team's (400). Anything they
  cannot see answers 404.
- A person must be in the reporter's diary, the same rule as reading their profile, and
  not themselves (400).
- Reporting the same target again returns the open report. An attendee can have 10 open
  reports per edition; a new target after that answers 409. The reporter's row is locked
  while the limit is checked.
- The audit row `content_report.created` leaves out the reported content, the reason and
  the detail.
- Synthetic review accounts can only report, and be reported, inside the fixture data.

The mobile app offers **Report** at the bottom of a gallery project and on a saved
person's card.

## The organizer inbox

The web page **Reports** (`/reports`) reads `GET /api/content-reports`, open reports
first. Reports on projects need `projects:edit` and reports on profiles need
`users:write`; a moderator sees only the kinds they hold. Without `limit` the route
returns at most 200 reports.

`PATCH /api/content-reports/:id` closes a report as `actioned` or `dismissed`, with an
optional note that is audited as the reason. A closed report answers 409. Closing does
not change the content: organizers edit the project or hide the profile with their own
tools.

## Data

- `content_reports` belongs to an edition; a project report takes its project's. The
  inbox, the limit and the rule of one open report per target all use the viewed edition.
- The reported content is never copied. Staff read it live, so content that was edited or
  hidden does not linger in the report.
- Reports are deleted with either account or with the project
  ([account deletion](./account-deletion-data.md)).
- Only moderating staff read what the reporter wrote; the reported person never does.

The Privacy Policy gives `hackudc@gpul.org` for concerns that do not fit a report.
