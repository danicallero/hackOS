# Web screens by area

Rules of the web screens that are not in the [design system](../design/README.md) nor in the feature document
of their area. Two areas have their own file: [help desk](./help-desk.md) and [onboarding](./onboarding.md).

| Area | Behavior and data |
| --- | --- |
| [Applications](#applications-h12-h14) | [API](../api/applications.md) |
| [Projects, gallery and challenges](#projects-gallery-and-challenges-h16-h21-h60) | [Projects](../features/projects.md) |
| [Schedule](#schedule-h44-h48-h59) | [Calendar](../features/schedule.md#list-and-calendar), [categories](../features/schedule.md#categories) |
| [Judging and announcements](#judging-and-announcements-h36-h40-h50) | [Queue operator](../features/queue-operator.md), [notifications](../features/notifications.md) |
| [Company page](#company-page-h73) | [Sponsors](../features/sponsors.md), [sponsor planning](../features/sponsor-planning.md) |
| [Logistics](#logistics-h22-h28) | [Logistics API](../api/logistics.md), [statistics](../features/statistics-dashboard.md) |
| [Accounts and email links](#accounts-and-email-links-h7-h10) | [Public profile](../features/public-profile.md) |
| [Public pages](#public-pages-h49) | |

## Applications (H12-H14)

**Applicant form** (`/my-applications/:id`). One column with an index beside it that counts answered required
questions and flags sections with errors. Shirt size and diet form the Logistics section, last unless the
organizer moves it in the form builder. The builder places that section but does not edit its questions. The
progress row is Application, Review, Place (`applicantTimeline`); a rejection ends at Review, and a place
given up or expired ends at Place.

**Review modal.**

- Its action row shows only authorized actions and measures the space left, so More actions holds only what
  does not fit.
- Opening a response sets `?response=<id>` and closing it removes it. Copy response link gives
  `/applications/:id?tab=review|waitlist|outbox|sent&response=:id` for the current status. A link grants no
  access, and neither answers nor personal data enter these URLs.
- The search matches names, emails and the review notes the caller may read: their own, or everybody's with
  `applications:manage`. The average score is visible to every reviewer.
- Selecting by average score (`applications:decide`) replaces the selection across every page of the current
  filters. It compares the full average, not the rounded one, and leaves unscored responses out. It decides
  nothing by itself.
- Filters offer the observed values of each question. Values of one question combine with OR; questions,
  status and search with AND. Unchecked boxes and zero are values too.
- `review-sync` broadcasts only drafts seeded for the active response, and applying a remote draft never
  echoes it. Without both rules, moving between applicants loops requests and mixes scores (H13).
- The file viewer docks around the modal with the shared `DragHandle` and dnd-kit sensors. Canceling a drag
  restores its place, and empty file fields keep their slot.

## Projects, gallery and challenges (H16-H21, H60)

- `ProjectEditor` serves members and staff; the server authorizes every change. With one project,
  `/my-project` opens it directly.
- Drafts autosave with the server's revision. A response that arrives late never overwrites newer typing, and
  a conflict keeps the local answers and stops autosaving. Required fields block submitting, not saving.
- `/gallery` and `/gallery/:id` render on the server with the viewer's session and `no-store`: a project of
  one audience must never enter a shared cache. My projects loads in the browser, because the session cookie
  belongs to the API's origin.
- Only image URLs the API authorized reach the gallery and its link previews.
- The gallery and public challenge pages read the published results, never the private challenge editor.
  Winners are listed by project name, without their place. TV screens never show winners.
- Signed-in people see the gallery and challenge pages inside the app shell, anonymous visitors in the public
  one.
- The form editor (`/projects/settings?tab=form`) reuses the application builder: `QuestionsCard`,
  `TemplateField` and its sections.

## Schedule (H44, H48, H59)

- **Table.** Its minimum width is the sum of the visible columns. Never `min-width: max-content` on a fixed
  table with percentage widths: Firefox inflates the columns out of the window
  (`e2e/browser/schedule-layout.spec.ts`).
- **Public timetable.** Filters remove activities, never days. Hours without activities fold away, and blocks
  keep their real length. On narrow screens a day is a chronological list. The line of the current time moves
  every 30 seconds. The staff calendar is in [Schedule](../features/schedule.md#list-and-calendar).
- **Audience.** An item is for a set of publicly visible roles; none means everyone. The audience filter
  appears when the viewer can see at least two.
- **People and companies** on an activity are drawn only by `components/public/schedule-links.tsx`. Their rows
  link to `/people/:id` and `/companies/:id` only for signed-in viewers, because both reads need a session.
- `/timetable?activity=ID` opens an activity. It is read once when the page mounts and never written back.
- A company logo that runs into its own edges gets a margin inside its tile (`useLogoBleed` in
  `lib/company.ts`). When its host does not allow reading the pixels, the logo is drawn without that margin.

## Judging and announcements (H36, H40, H50)

Decisions a cleanup could undo by mistake:

- An unfinished evaluation never blocks ending a turn: a team may not show up, and the turn still has to be
  closed. It waits under To finish.
- A new criterion of the judging form is required by default.
- Rooms start paused, and the judging desk and the queue console say so.
- A new announcement notifies by default and cannot be saved without a destination.

## Company page (H73)

One page for staff (`/enterprises/:id`) and representatives, who read it as the first view of the
[Company portal](../features/sponsors.md#the-company-portal), beside their challenges, talks, merchandising and
attendance. `/enterprises/:id` sends them there.

| Part | Content |
| --- | --- |
| Header and details | Logo and description open a dialog; the other fields are edited in place. Only `sponsors:manage` changes the name, kind, priority, representative limit and publication |
| Pending | What the company still has to prepare, nearest deadline first (`lib/company-pending.ts`) |
| Posts | The posts that the company already answered. Staff also see the ones that wait ([approval](../features/campaigns/social-posts.md#approval-of-the-company-2207)) |
| Talks, FAQ, suggestions | The company's talks, when it has any, and what the organization wrote for sponsors |
| Members | The company's people, and anyone linked from outside it (H46). Staff add and remove members; representatives remove only outside people. The web cannot link somebody from outside |
| Tags | Staff only |

- **Pending** comes first, on a phone too. It holds the company's description, each challenge with its next step, the talk, the merchandising and, for representatives
  who may offer help (H61), their helper profile while their onboarding still asks for it. A company cannot publish, so its
  finished challenge reads as ready instead (H45). A talk asks for an hour only while there is one to give.
- A post that waits for the approval of a representative is pending too, with the day it is planned for.
  `?post=<id>` opens it, which is where its notice goes.
- A deadline is a calendar day (`sponsor_page_instructions.due_on`, `dueDate` in `/api/sponsor-pages/:page`),
  set in the settings of each portal page (H71). Home shows a representative of one company the pending row
  with the nearest one.
- Representatives read `GET /api/challenges/mine` and managers `GET /api/challenges`. The API limits a
  representative to their companies; the page then narrows to the one on screen.
- `?edit=description` opens the description. The last page of the onboarding lists what is pending.
- Old links: `?tab=members` and `?tab=judges` scroll to Members, `?tab=stand` to Tags, and `?tab=invitations`
  opens the invitations for staff. In the portal the same names go in `?section=`.

**In the challenge editor**, a representative cannot change the general data of a visible challenge, but can
still write notes to the organization, the judging form and the timing (H44, H71). Winners shows for them once
there is a winner or a submitted project (H46).

## Logistics (H22-H28)

Scanning happens in the [mobile app](../mobile/README.md), which reads RFID and QR and queues offline. The web
reads the state of the event and repairs what went wrong. Where each view lives:
[navigation](../design/navigation.md#object-views).

| Task | Mobile | Web |
| --- | --- | --- |
| Scan a ticket, badge or tag; check in to a meal or activity; decide a repeat | Yes | No |
| Assign or replace a badge | Camera, RFID or typing | Typing the code in the person's record |
| Door entry or exit | At the moment | A past one, in the person's timeline |
| Remove a badge; edit or delete a presence signal | Yes | Yes |
| Find duplicate entries and stale sessions across people | No | Yes |
| Record the exit of a person waiting for account removal | No | Yes |

- Presence signals from resolved help requests (H66) are read-only.
- The row of a person waiting for removal has no identity, so the exit is recorded from the badge they hand
  back. Only a badge whose account is waiting for removal is accepted (H24, H54).
- Lists assume more than 1000 attendees: search and pages are the API's.

## Accounts and email links (H7-H10)

- **Claiming an invitation** creates the account at the end of the steps. The language chosen there is the one
  of the page and of the new account. Diet restrictions travel as ids, so changing the language keeps them,
  and they open only after ticking that there are some (#933). Signing in from a claim returns to it.
- **Tokens in email links** (acceptance, verification, duplicate applications) travel in the URL fragment. The
  page clears it and waits for a press before sending it in a request body, so a mail scanner that opens the
  link cannot confirm, decline or verify. The confirm, decline and verify pages are never cached. Confirming
  and declining send no referrer; verifying sends only the origin, which the API's Origin check needs.
  Confirming also needs the applicant's session, and the return address after signing in never carries the
  token.
- **My profile** decides its tabs and parts in `profile-sections.ts`
  ([navigation](../design/navigation.md#web-personal-area)).

## Public pages (H49)

**Landing** (`/`). The event name, at most two actions that work now (apply or join the waitlist, the gallery,
the schedule), the facts, and one section per topic. A section with nothing published is left out: a visitor
cannot act on what is missing. With two or more open forms, the forms take the place of the schedule. Sponsors
are ordered by priority; their logo opens the company page for signed-in viewers and the company's site for
the rest.

**Indexing.** Only the landing, `/timetable`, `/privacy`, `/terms`, the public gallery and `/llms.txt` are
indexed. Everything else gets `noindex` from the root metadata, from `X-Robots-Tag` in `next.config.ts` and
from `robots.txt`, and the API sends the header on every response. Files on the public S3 host never pass
through the API, so its Caddy block adds the header ([deploy](../../deploy/README.md)). To index a new page,
add its path to `INDEXABLE_PUBLIC_PATHS` (`lib/public-paths.ts`) and give it `INDEXABLE_ROBOTS`.

**Link previews.** `/og` draws a 1200×630 card. `lib/share-destination.ts` maps every route to its card, and
its test fails when one is missing. Only anonymous public reads feed it. `src/proxy.ts` passes the path, and a
page with its own metadata adds `shareMetadata(destination)`. The language is the visitor's preference, then
`Accept-Language`, then Spanish. The card holds the event lockup, a headline and at most one fact, and must
read at 500 px wide.

**Terms and privacy** (`src/components/legal/`) cover HackUDC and the hackOS instance GPUL runs as one
service. They do not cover instances of other organizations.

- They mirror the documents of the HackUDC website (`src/pages/{terms,privacy}.md` and their translations).
  Change both sets together, with the revision date, in the three languages.
- Signing up accepts the terms and acknowledges reading the privacy policy. It is never consent to optional
  processing: sharing the CV and marketing are asked apart and never inferred.
- The image clause says that attending means consenting to images being taken and used by organizers,
  sponsors, participants and participating entities, for promotional, commercial or other purposes. Keep the
  same wording in both documents.
