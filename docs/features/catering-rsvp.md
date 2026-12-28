# Catering and activity RSVPs

Organizers ask some roles whether they will attend an activity, and people answer yes, no
or not sure. Logistics reads the headcounts and the diets behind them (#933).

Code: `apps/api/src/modules/rsvps/`. The attendee's older meal-plan routes
(`account/meal-plan.ts`) are a facade over it.

## Data

| Table | Key | Meaning |
|---|---|---|
| `activity_rsvp_settings` | `(activity_id, event_key)` | Whether the activity asks, the roles asked (`role_ids`, or attendance `kinds` in older settings), its own name, description, date and `closes_at` |
| `activity_rsvps` | `(user_id, activity_id, event_key)` | `attending` is `true`, `false` or `NULL` (not sure, which is an answer). No row means unanswered |

Both belong to an edition, so a new one starts with nothing offered and nothing answered.

## Who is asked

An activity is offered to a person when all of this holds:

- its settings are on for the edition and ask at least one role or kind;
- its schedule entry is `shown`; an entry that has ended is still offered;
- the person has an [attendance kind](./onboarding.md#attendance-kind), and that kind is
  asked, or they hold an asked role, or a role in the entry's own `role:<id>` audiences.

**Registered participants are never offered a meal**, even if they are also sponsors,
mentors or staff. The settings refuse it (`400 rsvp_participants_excluded`) and so does an
answer (`403 rsvp_participants_excluded`). Other activities may ask participants.

Only publicly visible roles can be asked (`400 rsvp_role_invalid`).

## Answers

`PUT /api/me/rsvps` takes `{ answers: [{ activityId, answer }] }`.

- Every answer is optional.
- Answers close at `closes_at`, by default `editions.meal_plan_cutoff_hours` before the
  start (24 if unset). Changing a closed answer is `409 rsvp_locked`; sending it back
  unchanged is accepted.
- Items hidden or switched off since the list was read are ignored. Others that are not
  offered to the person are `400 rsvp_not_offered`.
- Submissions run one at a time per user (`FOR UPDATE` on the user's row), accept
  `Idempotency-Key` and broadcast `logistics.rsvp.updated` with the activities that
  changed, plus `logistics.meal_plan.updated` for meals.
- Staff corrections (`PUT /api/users/:id/rsvps`, `meal-plans:manage`) send only what
  changes, respect the same closing time and write one `rsvp.updated` audit row, with the
  ids of the activities the person attends and nothing else.

Attendees answer in the onboarding step while something is open, and afterwards in My
profile › RSVP or the mobile Account. A client never sends an unanswered item as a "no".

`GET`/`PUT /api/me/meal-plan` and `/api/users/:id/meal-plan` keep the older yes/no shape
over the meals only. There "not sure" reads as unanswered, and a person's own submission
must answer every open meal.

### Unanswered reminder

People who are not participants get one digest of their unanswered items when these close
within 24 hours. The rules are in
[notifications](./notifications.md#rsvp-self-reminders-h7-h52).

## On the person record

Attendance on `/users/:id` lists every item offered to that person, in time order. Reading
needs `users:read` or `meal-plans:manage`; correcting needs `meal-plans:manage`.

Whether the person came is shown apart from the answer: "Served" for a meal and
"Attended" for an activity with a pass. "No pass" appears only when `passDue` is true: the
activity has ended and people are scanned at it. Otherwise a missing pass says nothing.

## Company members

Representatives see their colleagues' answers in the Company portal
(`/sponsor-logistics?tab=rsvp`, H43, H55).

- `GET /api/enterprises/:id/rsvps` is open to anyone linked to that company, and to nobody
  else: `sponsors:manage` without the link gets `403 not_enterprise_member`.
- It returns names, the photos the reader may see and the answers. Diets, notes and other
  health data are never in it.
- Staff read the same for every company with `GET /api/logistics/rsvps/enterprises`
  (`logistics:stats`). Someone in two companies appears under both and counts once in the
  totals.
- It is read-only: nobody answers for a colleague.

## Counts

`GET /api/logistics/rsvps` (`logistics:stats`) and `GET /api/schedule/:id/rsvp`
(`schedule:manage`) count the answers of active people whose kind or role is asked. Diets
and notes are counted over the ones attending. A person offered the activity only through
the audiences of its schedule entry can answer but is not counted.

`GET /api/logistics/meal-plans/:id/export.csv` (`meal-plans:export`) lists who attends a
meal, with kind, company, diets and notes. It is audited.

## RSVP and diets page

Two read-only views of the Schedule page (H27, H43, H55), each with its own capability.
Links to the older `/logistics/rsvps` redirect here.

| View | Needs | Shows |
|---|---|---|
| `/schedule?view=rsvp` | `logistics:stats` | People by activity: everyone asked something, whatever their role |
| `/schedule?view=diets` | `meal-plans:export` | Every attendee with intolerances or notes, asked an RSVP or not |

- **Expected attendance.** The activity and answer filters read the same cells, so "Saturday lunch" with
  "No" lists who said no to it. The last row totals everyone the filters leave, across
  pages. Without filters it also lists the activities that reach nobody. The cutlery
  button beside an activity counts the diets of everyone attending it, filters aside; it
  names nobody, so it needs no more than the sheet.
- **Diets.** One tile per diet, plus notes, counts the people who match the other filters
  and filters the list when pressed. Reading it is not audited; the CSV is.
- Role, company and search survive changing view. The role filter only filters data and
  never gives access (H8).
