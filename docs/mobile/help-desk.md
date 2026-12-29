# Help desk on the phone (H61-H67)

The screens of the help desk and their traps. Who may do what, states and notices are in
[features/help-desk.md](../features/help-desk.md). Everything shown comes from the API; the phone only validates the form.

## Entry

Any of `helpdesk:request`, `helpdesk:offer` or `helpdesk:coverage` adds the Help desk tab (`canUseHelpDesk` in
`lib/tabs.ts`). Its place in the bar is in [shell.md](./shell.md).

| Route | Screen |
| --- | --- |
| `(tabs)/help-desk` | The person's own requests and, for helpers, everyone's |
| `(tabs)/help-desk/helpers`, `coverage` | Support team, coverage |
| `help-desk/new-request`, `request/[id]` | The form and a request |
| `help-desk/helper/[id]`, `requester/[id]` | Profiles |
| `helper-profile` | The help desk part of the public profile editor |

An accepted mentor without event access can open only `helper-profile` and `help-topics`
(`use-helper-preparation-access`). There `helper-profile` is a plain page with Sign out, because it is their home.

## Requests (H64-H66)

- **Helpers** see four sections: claimed by them, claimed by others, available and closed. The order, the grouping, the
  filters and the closed sections stay on the phone (`lib/help-list-prefs.ts`) and are deleted on signing out. Filters never
  change the queue's order.
- **Without a category** a request is Unspecified and is sent as `other: true` with `topicIds: []`. No picker has a row for
  it. Tapping the chosen challenge again clears it.
- With a request already open or claimed, Request help leads to it instead of opening the form.
- While the desk is closed the form does not send, and a line says when it opens (`GET /api/helpdesk/schedule`, read again
  at each change of hours). Editing an open request still works.
- What a person can do comes from the request's `viewer`. A second tap in the same frame is dropped, and a claim that
  someone else won shows the conflict and reads again.
- In the pickers Close restores the draft as it was, and the check confirms it. In a project's challenges each tap is saved,
  so Close only closes.

Only an opened request has a coloured wash: blue while waiting, green when solved and red when cancelled. Text on it uses
the label colour, because the warning, success and secondary colours fail contrast there
(`test/ui/help-contrast.test.ts`).

## Helper profile (H61-H63)

A helper is edited in the [networking profile editor](./account.md#networking-profile-editor-934-935), as a Help desk
section, and shown in the common [profile page](./profiles.md#the-profile-page-h7-h55-935).

- **Available to mentor** is the published state. It also sets `published` in `/api/me/mentor-profile`, because the
  onboarding's mentor step is done only with that one. The server also shares the public profile, and the screen shows it.
  No category is needed.
- **Request alerts** (H66) writes a pair: every challenge clears both fields, the company's challenges sets
  `ownChallengesOnly`, and some challenges fills `challengeIds`.
- Changes show at once and are saved one after another, and a refused one takes back only itself.

### The hours dial (H62)

`availability-dial.tsx` sets the hours of one day. The rules are in `lib/availability-dial.ts`.

- A dial is one calendar day. Its ends stop at 0:00 and 24:00 however far the finger turns.
- An end lands on quarters of an hour. Within an hour of the other end it pushes it (`follow`), and the middle moves the
  whole stretch. A finger anywhere else scrolls the page.
- Add section puts one in the free hours with most daylight, up to four a day. Two that touch become one.
- A stretch over midnight shows on both days and is saved as one, of 24 hours at most.
- Hours outside the support team dates of the event cannot be chosen. Without event dates or hours the section is not shown.
- A screen reader hears the day with its hours, and changes each end as an adjustable value.

## Support team and coverage (H63, H67)

- Presence is a green dot on the photo, and the row's label says it in words. It is what the door scans say (H24), not the
  planned hours.
- Coverage joins consecutive hours with the same helpers into one row (`coverageDays` in `@hackos/shared/help-desk`), so a
  gap is one "Nobody scheduled".

## Sheets

- On iOS the form's `ScrollView` is directly under the native screen. A wrapper between a `formSheet` and its scroll view
  can cut the form when the system sizes the sheet. Ordinary pages and Android keep the wrapper.
- UIKit does not make room under a transparent bar of a **sheet**, so `HelpPage` adds it from `HeaderHeightContext`.

`lib/use-help-resource.ts` loads every screen: it keeps the last answer on screen and reads again on focus, on
`helpdesk.request.changed`, on `domain:helpdesk` and on a notification.
