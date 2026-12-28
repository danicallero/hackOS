# API: logistics and schedule

Accreditation, presence, scans of meals and activities, and the programme (H22-H27, H48, H59). Part of
the [API reference](README.md). Elsewhere: [Wallet passes](../features/wallet-passes.md),
[RSVPs](../features/catering-rsvp.md), [event settings](../features/event-settings.md), and the screens on
[the web](../web/screens.md#logistics-h22-h28) and in [the scanner](../mobile/scanner.md).

## Presence (H24)

Three facts are recorded separately: accreditation (`check_in_logs`), the door (`time_logs`) and scans of
meals and activities (`activity_logs`). The hours are never stored. `lib/estimate.ts` computes them:

1. An entry or an activity opens a session that is worth nothing yet.
2. An exit within the certainty window, 12 hours by default, confirms all of it. An activity confirms up
   to that moment and starts the window again.
3. If the window passes without either, that part counts zero hours. The records stay for staff to review.

- **Two entries without an exit or an activity between them are a conflict.** The first session counts
  zero. `GET /api/presence/conflicts` lists them to repair.
- **A resolved help request also proves presence** for the helper and for whoever asked (H66). It confirms
  and renews an open session but never opens one, and it does not touch the state of the door. Staff
  cannot edit it here: it follows the request.
- After the event a [worker](./background-workers.md#repeating-jobs) records the exits that are missing.

## Scans (H22-H26)

- They carry `idempotencyGuard`, because phones send again what they could not send before.
- `deviceId` and `clientScanId` identify an activity scan even if another person's session sends it.
- A second scan of the same activity answers `409 scan_repeat_unconfirmed` until someone confirms it.
  `takenOffline` records one that could not be asked, and marks it in the audit trail.
- Without `event_access` in any role, the ticket and the badge are not valid
  ([roles](./identity.md#roles-h8)).

`GET /api/activities/scannable` gives the scans, people and repeats of each activity. Its `summary` counts
each person once in the whole list.

## Schedule (H48, H59)

`GET /api/public/activities` serves everybody, with or without a session, and `GET /api/schedule` is the
full list for staff. What each one receives:

| Caller | Items | Extra fields |
|---|---|---|
| Without a session | Shown, for everyone | |
| Signed in | Also those for a role they hold | |
| Sponsor role | The same | Coordinators and contact note, in the items for that role |
| `schedule:read` or `schedule:manage` | All, drafts and scheduled ones included | Coordinators, contact, notes, visibility |

- **`audiences` are roles** (`role:<id>`), only publicly visible ones. **Empty means everyone**, the
  public site and the screens included. Each person only sees their own tags in the answer.
- No other capability counts as staff. Participants also have capabilities, and with "any of them" they
  would read the drafts.
- A new item is a draft until it is shown. `publishAt` shows it by itself.
- A coordinator (`schedule_owners`) is an account or just a name, never both.
- `liveActivityAudience` turns on [Live Activities](../features/live-activities.md) for its audience.
- `logistics/legacy-audiences.ts` translates for installed apps that only know participant, sponsor and
  mentor. A request without the header `x-hackos-role-audiences` gets the old names.

**Speakers and companies.** `speakerUserIds` and `enterpriseIds` replace the whole list: leaving them out
keeps it, `[]` clears it, and an unknown id saves nothing. Speakers without an account go in
`guestSpeakers`. A speaker's photo only appears if they share it, and hidden companies only for staff.

**CSV.** The browser writes it from the rows on screen, with the event's time zone. It needs no export
permission and leaves no audit entry, because it has nothing that the list did not show.

The hours for companies are in [sponsor planning](../features/sponsor-planning.md), and the categories in
[schedule](../features/schedule.md#categories).
