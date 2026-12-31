# Onboarding

The steps a person completes when they join an edition, on the server side. The web
journey is in [onboarding (web)](../web/onboarding.md) and the mobile one in
[account](../mobile/account.md).

Code: `apps/api/src/modules/onboarding/`, `apps/api/src/modules/event/onboarding-config.ts`
and the contract in `packages/shared/src/onboarding.ts`.

## Steps

The order is fixed: welcome, profile, dietary, networking, support profile, RSVP,
notifications, share, completion.

| Step | Who gets it | Pending while |
|---|---|---|
| Networking | Everyone. It is always optional: the settings cannot require consent | Undecided |
| Support profile | Holders of `helpdesk:offer`, wildcard included | Not published. Always optional, for accepted mentors too. A "no" holds for later editions, except for somebody accepted as a mentor since |
| RSVP | People with offers ([activity RSVPs](./catering-rsvp.md)) | An open offer has no answer. "Not sure" is an answer, and a closed offer never blocks |
| Welcome, share, completion | Everyone | Not marked as seen |
| Completion | Everyone | A required step that applies is not finished |

`GET /api/me/onboarding` also returns `companies`, the companies of the edition the
person represents, so the journey can name them and end on their page (H73).

## Decisions

`PUT /api/me/onboarding/:step` stores completed, skipped, deferred or declined. It needs
an `Idempotency-Key` and locks the user's row. Decisions belong to the person and are not
audited.

- What the person already filled in elsewhere (profile, diet, notifications, sharing,
  mentor, RSVP) reads as completed even without a stored decision, or after deferring or
  declining it. If that data goes away, the step opens again.
- Accepting an invitation stores the steps its form asked: details with a shirt size, and diet (H9, H10).
- **Deferred** steps are still owed. Each client decides when to offer them again: mobile
  once each time the app is opened from scratch, and not when a link, widget, shortcut
  or notification opened it; the web at the next sign-in or browser session.
  `deferUntil` is only for released app versions, which send the next morning.
  Deferring a required step leaves completion unavailable.
- **Skipped** steps come back when the settings get a new revision. **Completed** steps
  come back on a new revision only with `reaskOnChange`, and **declined** ones only if
  they are also required.
- Declining **networking** withdraws the consent to share the profile in the same
  transaction, audited as `public_profile.updated`. Completing or deferring it never
  gives consent: only saving the [public profile](./public-profile.md) does.
- **Both profiles are one step on screen.** While neither is answered, web and mobile ask about sharing and
  helping together and record both answers. The API keeps the two steps apart.
- **Share** is offered on the last page of the web, not as a step, unless the settings require it. Finishing
  without it records nothing.
- Publishing the support profile is independent of sharing the public profile.

## Settings

Organizers edit them with `GET/PUT /api/event/onboarding` (`event:manage`): which steps
are on, required or asked again, for which attendance kinds, the welcome text, a pair of
logo and accent color, and the profile fields asked. By default only the profile step is
required. Changing which steps are on, required or for whom raises the
revision.

Settings live in the edition's row and decisions are stored per person and edition, so a
new edition starts with neither.

## Attendance kind

The view `event_attendance_kinds` derives whether someone is a participant, mentor,
sponsor or staff in an edition, in that order of preference. The role the person holds in
the edition decides, which is the one their form gave them: the default Participant role,
then Mentor. The `attendance_kind` of a confirmed form only counts for somebody without a
default role that enters the event, because a role made by an admin does not tell its kind.
The form editor does not ask for it, so it is almost always `participant`. Nobody sets the
kind by hand. Without evidence in the
edition the kind is unknown and no RSVP is offered. Read it through
`access/attendance.ts`.
