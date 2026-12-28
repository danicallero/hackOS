# Reviewer accounts

Synthetic accounts that App Store and Google Play reviewers, and our own testing, can use on a
real deployment. This document covers how to create them, what each one can do, the text for the
store and how they stay apart from real data.

They run in the same API and database as the event, because sessions, capabilities and queues
depend on each other there. A separate database would need its own sign-in. Resetting them on a
live event needs the approval of whoever is responsible for the release.

## Setup

Set both variables on the API, only where the accounts are wanted. Without them, creating the
accounts answers 503 `review_fixtures_not_configured`.

| Variable | For |
|---|---|
| `REVIEW_FIXTURE_PASSWORD` | The password of every account |
| `REVIEW_FIXTURE_DELETION_PIN` | The six-digit code for deleting them. It never works for a real account, so a leaked one cannot remove a real person |

An administrator (`*`) creates or resets them in People › Review accounts
(`/users/review-accounts`). A reset:

- puts the six accounts back in their initial state and closes their sessions;
- keeps their addresses, `app-review-<scenario>@hackos.test`;
- deletes their projects, queues, push tokens, scanner data and anonymous records;
- is audited, and runs in one transaction. Sign-ups commit on their own: if a first creation
  fails, the accounts it made are cleaned up or reused next time.

Send the passwords, the code and the deployment's address to the reviewers privately. They never
go in the repository, and the API never returns them.

## Accounts

| Scenario | Kind | State |
| --- | --- | --- |
| `participant-delete` | Participant | Accepted and never accredited: full deletion |
| `participant-anonymize-outside` | Participant | Accredited and outside the venue: anonymization. Has a project in a queue |
| `participant-anonymize-inside` | Participant | Accredited and inside: anonymization that waits for the exit |
| `staff-exit-operator` | Staff | Scans accreditations, presence and activities, only of synthetic people |
| `participant-explorer` | Participant | For looking around, accredited and outside. Six projects, one in each stage: *Aurora Rover* (waiting, in a queue shared by two challenges), *Pixel Garden* (scored), *Nimbus Notes* (called to room A), *Tidal Lab* (inside room A), *Ember Engine* (presenting in room B) and *Draft Notes* (draft). Sees two projects of other teams in the gallery and can report them |
| `staff-queue-operator` | Staff | Runs and judges the two synthetic rooms (`queue:status`, `queue:operate`, `judge:panel`, `projects:read`, `projects:edit`) |

All six have access to the event and a ticket, staff included.

- The gallery shows them the fixture projects whatever the real gallery's phase. The published
  winners are real data and follow the real phase.
- Editing and submitting projects follow the real event's phase.
- Someone else has to record the exit of `participant-anonymize-inside`. The code does not skip
  that step ([account deletion](./account-deletion.md#inside-the-venue-pending-exit)).
- They cannot show linking a GitHub repository, an organizer with limited permissions, a company
  representative, or anything that needs real data (sponsors, statistics, exports).

## App Store review notes

Text for the **Notes for Review** field. Keep it true when a feature changes.

> **What is this app?** hackOS is the official mobile app for HackUDC, a public
> student hackathon organized by GPUL in A Coruña, Spain. Anyone eligible can
> apply through the public event website; accepted attendees receive mobile
> access. No paid content, subscriptions or in-app purchases.
>
> **Core features.** Attendees view the schedule and set activity reminders,
> open wallet passes, receive announcements and notifications, follow their
> presentation queue position and estimated time, create and edit their team's
> project (including linking its GitHub repository through the GitHub App and
> submitting it), browse the project gallery once it opens, and edit an optional
> networking profile. Staff scan entrance tickets and badges and record
> presence, meals and activities.
>
> **Review access.** Enable Development Mode by tapping the app version seven
> times on Sign In or in Account; a red DEV badge appears. Sign in with
> `app-review-<scenario>@hackos.test` and the shared password from the private
> handoff. Accounts: `participant-explorer` (walks the app: six projects, every queue stage, the
> gallery and reporting), `participant-anonymize-outside`
> (anonymization outside the venue), `participant-delete` (full deletion),
> `participant-anonymize-inside` (anonymization with a pending exit),
> `staff-exit-operator` and `staff-queue-operator` (runs the two synthetic
> rooms and judges their projects). All are synthetic, hold an event ticket and
> see only fixture data.
>
> **Account deletion and anonymization.** Account → Delete account, confirmation
> code in the handoff. Full deletion: `participant-delete`. Anonymization
> outside the venue: the primary participant. Checked-in attendees may keep
> anonymous audit data for public-funding audits; an attendee inside the venue
> is retained until an exit operator records their departure or 12 hours pass,
> for venue insurance headcounts.
>
> **Privacy and permissions.** Camera: scanning QR codes only; the app does not
> take photos. Photo library: attendees may pick a profile photo and project
> images to upload. NFC: staff read badge serial numbers, and attendees can tap
> company tags. Notifications: event announcements and queue updates. The app
> does not sell personal data. Privacy Policy and Terms: `/privacy`, `/terms`
> on the event site.
>
> **User-generated content.** Attendees' project pages (name, description,
> images, team members) and optional networking profiles (headline, bio, links,
> photo) are visible to other signed-in attendees; showing a name or photo
> requires the person's consent, and a profile is visible only to attendees who
> scanned that person. There is no direct messaging, chat or comment feature between
> users; team invitations carry no free text. Any attendee can report a project (Gallery →
> project → Report) or a saved person's profile (Report on their card) with a
> reason; reports go to a moderation inbox that organizers review, and
> organizers can edit a project or hide a profile or its photo. Other concerns
> can be sent to hackudc@gpul.org, the address in the Privacy Policy.

## How they stay apart

The marker `is_test_account` and the pointers in `review_fixture_accounts` and
`review_fixture_queues` decide what is synthetic. The email, a role or anything the client sends
never do.

- Ordinary staff, `*` included, do not see synthetic people, projects, challenges, queues or
  companies in lists, scanners, statistics, exports or the public sponsors page, and cannot reach
  them by changing an id (404).
- Synthetic staff have the ordinary capability checks plus the same boundary from the other side:
  real data answers 403. Their two roles do not appear in the role list.
- A review account cannot change the event's Wallet settings. Other event settings have no check of
  their own: they stay out of reach because the two synthetic roles lack the capability.
- `queue/fixture-boundary.ts` checks every queue, project and challenge route before validation,
  by the ids in its path, query and body. A new route there is covered if it uses the same field
  names.
- Rooms have no marker: they are synthetic because of the queue and the company they serve. The
  reset checks it before deleting one.
- **If a synthetic role gets a new capability, every route behind it must respect the boundary.**
  A new scenario needs its own marked data and pointers, so that the reset can delete it.

## Seeing whether they were used

The Review accounts page shows, for each account, whether it exists and the time and address of
its last successful sign-in. A reset clears them. It does not prove that a scenario was completed.

The API also logs each request and sign-in attempt of these accounts, marked `kind: "DEBUG"`, with
the scenario, route, status, email and address. It never logs query strings, bodies, cookies,
passwords or codes. How long logs are kept depends on the deployment.

The decisions behind these accounts, with their owners, are A20 and A38 to A46 in the
[assumptions](./account-deletion-assumptions.md#reviewers-fixtures-and-legal-text).
