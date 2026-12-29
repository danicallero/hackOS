# Web help desk (H61-H67)

The help desk screens on the web. The rules, states and errors are in [help desk](../features/help-desk.md).

Code: `app/(app)/help-desk/` (pages), `components/help-desk/` (categories, availability), and
`app/(app)/settings/profile/mentoring-section.tsx`.

## Routes

| Route | Shows | Access |
| --- | --- | --- |
| `/help-desk` | The requests, in two views: `help` (the ones the helper took, the open ones and the rest of the team's) and `mine` | `HELPDESK_OFFER` and being a helper for `help`; `HELPDESK_REQUEST` for `mine` |
| `/help-desk/requests`, `/help-desk/inbox` | The same screen; `requests` starts on `mine` | Same |
| `/help-desk/requests/:id` | One request | Requester, helper or coverage reader, as the API decides |
| `/help-desk/requests/:id/requester` | The requester's public profile | A helper, when the API sends `requesterProfile` |
| `/help-desk/helpers`, `/help-desk/helpers/:userId` | The support team, and one helper's public profile with their hours | Any help desk capability |
| `/help-desk/hours` | Opening hours | `HELPDESK_MANAGE` |
| `/help-desk/coverage` | Coverage of the event | `HELPDESK_COVERAGE` |
| `/settings/profile?tab=mentoring` | Support profile, request alerts and hours. `?next=` returns there once the profile goes from unpublished to published | Whoever may be a helper, also an accepted mentor who has no role yet |

- Without `?tab=`, the first view the person may open is selected, `help` before `mine`. `open`, `claims` and
  `assigned` still open `help`.
- Each page renders `HelpDeskSectionHeader`: the views, the support team, the gear with the settings the
  person can use, and Request help. A coverage-only reader never queries the request lists.
- Record links carry the list they came from in `?from=`, validated in `navigation.ts`. A notification link
  has none and falls back by capability.
- An eligible helper whose profile is not published sees a notice with a link to publish it (H61, H66).

## Requests

- After any help desk event, and after its own changes, `useHelpdesk` expires every cached help desk read.
  Otherwise a list left behind would show its 30-second copy when the person goes back.
- Losing a claim to somebody else says so and refreshes the list. Buttons follow `viewer` (`canEdit`,
  `canRelease`, `canCancel`), never the status.
- Editing an open request warns that it goes to the end of the queue, and cannot save without changes. The row
  and the record show the position in the queue.
- `requests/request-editor.tsx` creates and edits. Closing it with changes asks first, and a pending save
  cannot be closed.
- Other is the first row of the category list and excludes the rest (`TopicsPicker`). Only the support profile
  can add categories (`allowAdd`).
- The Request help button and form are off only with an explicit `open: false`. `useHelpdeskSchedule` reads
  the hours again every minute and at the next change.

## Support team and coverage

- The team list and the coverage are read again every 60 seconds, because presence and hours change without a
  help desk event.
- **Planned hours and being inside the venue are different facts**, always shown apart. The green dot is only
  presence, and it has no "outside" version. Coverage counts both and never infers who is in both groups. Past
  and future slots have no presence count.
- The role shown is the highest visible one (`visibleRoleName`, H8). `kind` only groups people.

## Hours (H62, H64)

A helper's availability and the opening hours share the day timeline (`availability-timeline.tsx`): drag to
create, move or resize. The dialog with dates is its keyboard alternative. Everything is in the event's time
zone, each day writes its hours under its name, and every change saves the whole set at once; when saving fails, the saved hours and the edit both stay.

| | Availability | Opening hours |
| --- | --- | --- |
| Days | Those of the [support team dates](../features/help-desk.md#hours-h62) | The same |
| Limit | 24 real hours for each interval; nothing outside those dates | None; a window may span days |
| Overlaps | An error in the dialog | Dragged windows that touch are merged |
| Empty | No hours planned | Always open |
