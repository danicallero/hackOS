# Catering and activity RSVPs

Per-activity RSVPs generalize the sponsor meal plans (#933): an organizer asks
selected publicly visible roles to answer yes / no / not sure for an activity, and
logistics reads truthful headcounts.
Code: `apps/api/src/modules/rsvps/` (service, settings, summary, routes,
meal-plan summaries in `meal-plans.ts`); the attendee's meal-plan routes are a
facade over it (`account/meal-plan.ts`). Web: `apps/web/src/components/onboarding/catering-rsvp.tsx`
(attendee editor) and `catering-settings.tsx` (organizer panel).

## Data

- `activity_rsvp_settings` — PK `(activity_id, event_key)`: `enabled`,
  `role_ids` (the roles asked), legacy `kinds`, name/description overrides,
  `rsvp_date`, `closes_at`.
- `activity_rsvps` — PK `(user_id, activity_id, event_key)`. `attending` is
  `true` (yes), `false` (no) or `NULL` (**unsure, an explicit answer**); no row
  means unanswered.

The old `options` / `option_key` columns stay in the schema (applied
migrations are immutable) but the product no longer reads or writes them.

Both tables are keyed by the event key, so an earlier edition's configuration
and answers stay as history and never leak into the current edition. Changing
the key starts with nothing offered, nothing answered and nothing counted.

## Who is asked

An activity is offered to a person when its settings are enabled for the current
event key, it is asked to at least one role (`role_ids` non-empty) or legacy kind (`kinds`), its schedule
entry is `shown` (an ended entry is still offered), and the person has a **derived attendance kind**
(`attendanceKind`, participant-first) that is in `kinds` or they hold at least one
of the roles in `role_ids` or the schedule entry’s explicit `role:<id>`
audiences. The same offer query drives the onboarding
on web and mobile. The editor picks `role_ids` from the publicly visible
roles (the same dropdown as the schedule audience; the API refuses others with
`400 rsvp_role_invalid`). Migration 0805 moved existing `kinds` to the seeded roles
they stood for (Participant, Mentor, Sponsor, and the seeded roles with event
access for staff).

- A registered participant is never offered a meal, even sponsors, mentors or
  capability holders who are also registered participants, and even if the
  settings (hand-edited) list `participant`. The settings API refuses it
  (`400 rsvp_participants_excluded`) and a participant's answer for a meal is
  `403 rsvp_participants_excluded`.
- No classification (no event access) means nothing is offered; an answer is
  `400 rsvp_not_offered`.
- Non-meal activities may ask participants.

Summaries use the same rule as the offer (see below), so counts never include
someone who could not have answered.

## Answers

`PUT /api/me/rsvps` takes `{ answers: [{ activityId, answer }] }`.

- Every answer is optional: any open item may be skipped, answered yes/no, or
  answered "not sure". There is no required flag and no incomplete-answer error.
- Closing: `closes_at`, by default `event_config.meal_plan_cutoff_hours` before
  the start. Changing a locked answer is `409 rsvp_locked`; echoing it unchanged
  is accepted. Items hidden or switched off since the list
  loaded are ignored; others not offered are `400 rsvp_not_offered`.
- Submissions are serialized per user (user row `FOR UPDATE`), accept
  `Idempotency-Key`, and broadcast `logistics.rsvp.updated` with the ids whose
  answer changed (plus `logistics.meal_plan.updated` for meals).
- Staff corrections (`PUT /api/users/:id/rsvps`, `meal-plans:manage`) are
  partial and write one `rsvp.updated` audit row with attending ids only.

## On the person record

Attendance on `/users/:id` has an RSVP section with every item offered to that
person, meals or not, in time order. It is hidden when nothing is offered.

- It reads `GET /api/users/:id/rsvps`, open to `users:read` or
  `meal-plans:manage`, for anybody, participants included.
- Correcting needs `meal-plans:manage` (`PUT` on the same path), one answer per
  request. Closed items, and every item without that capability, only read.
- A status of its own, apart from the answer, says whether the person came:
  "Served" for a meal and "Attended" for an activity when there is a pass
  (`activityId` in `GET /api/users/:id/activity`). Repeated servings count once;
  each one is listed in Activity passes.
- "No pass" appears only when `passDue` is true: the activity has ended and
  people are scanned at it (a meal, or `requires_scan`). Otherwise a missing pass
  says nothing, so the row shows none. `passDue` is only in the staff routes.
- Names are in the reader's language.

## Company members

Sponsor logistics › RSVP (`/sponsor-logistics?tab=rsvp`, H43, H55).
`GET /api/enterprises/:id/rsvps` lists the company's active members with the
RSVPs offered to each.

- **Who sees it:** anyone linked to that company, no capability needed. Never
  another company's; `sponsors:manage` without the link is refused
  (`403 not_enterprise_member`).
- **What it shows:** names, the photos the viewer may read, and answers, meals or not, including members who are
  also participants (who are never offered meals). Food intolerances, dietary
  notes and other health or personal data are not part of the response: each
  person sees only their own, where they already do.
- **The organisation** gets the same for every company from
  `GET /api/logistics/rsvps/enterprises` (`logistics:stats`), grouped by company
  with a company filter and a search. The fields are the same, so no dietary
  data here either. Somebody linked to two companies appears under both and
  counts once in the totals.
- **Read-only:** nobody answers for a colleague. The viewer's own row links to
  My profile › RSVP (`/settings/profile?tab=attendance`).
- **Layout:** one sheet, members by activity in time order closed by a
  row with each activity's count per answer; each cell names its state with a glyph and words, and a dash means the person
  is not asked. On narrow screens the name column stays put and the activities
  scroll sideways, so people remain comparable.

## Counts

`GET /api/logistics/rsvps` (`logistics:stats`) and `GET /api/schedule/:id/rsvp`
(`schedule:manage`, field `counts`) return per activity `attending`,
`notAttending`, `unsure`, `unanswered`, `eligible`, `byKind`, `intolerances` and `withNotes`. Counted people are active, non-anonymized,
eligible by the rule above, and on the reader's side of the review-fixture
boundary. The per-person CSV (`/api/logistics/meal-plans/:id/export.csv`,
`meal-plans:export`) lists eligible people attending, with kind, enterprise,
intolerances and dietary notes.

## Meal-plan facade

`GET`/`PUT /api/me/meal-plan` and `/api/users/:id/meal-plan` keep their yes/no
shape over the meal RSVPs. `not_sponsor` became `meal_plan_not_eligible` (403:
participants and unclassified accounts). "Unsure" reads as unanswered in `meals`; the RSVP routes
keep it apart.
`meal_plan_incomplete`, `meal_plan_locked` and `meal_not_offered` are unchanged.
The facade still requires every open meal in a self submission.

## Web integration points

- `CateringRsvpSection` (`{ userId, onDirtyChange?, onSaved?, footer? }`) shows
  an empty state without offered RSVPs. `CateringRsvpForm` is the controlled variant
  (`items`, `save`, `formId`) for a host such as the onboarding flow, where
  `guided` (`{ submitLabel, alternatives }`) requires an answer to every open item
  before moving on and offers to mark the empty ones as "Not sure".
- `CateringSettingsPanel` (`{ scheduleId, onController }`) has no Save of its own:
  it hands the host a controller (`dirty`, `invalid`, `save()`), and the schedule
  editor calls it from its single Save after the entry itself saved (the settings
  use a separate endpoint). The create form sends
  `rsvp: { enabled, kinds, roleIds }` with `POST /api/schedule`, so a new activity can be
  marked as asked without a second request; the same panel edits it later.
- Locale strings live in `packages/shared/locales/{es,gl,en}/web.json` and
  `mobile.json`.

## RSVP and diets page

Logistics › RSVP y dietas (`/logistics/rsvps`, H27, H43, H55) is the
organisation's page, read-only, with two views switched in the toolbar
(`?tab=rsvp|diets`; the earlier `activities` and `dietary` still open them).
Each has its own capability, and whoever holds only one sees no switch.

- **RSVP** (`logistics:stats`): a sheet of people by activity in time order,
  with everyone asked at least one RSVP whatever their role
  (`GET /api/logistics/rsvps/people`). Both views use the shared management table
  (`DataTable`).
  - Filters: role, company, activity, answer and a search. Activity and answer
    read the same cells, so "Saturday lunch" with "No" lists who said no to it.
  - The last row totals each activity by answer, over everyone the filters
    leave rather than the page shown. Without filters it also lists an activity that reaches nobody.
  - The cutlery button beside an activity counts the diets and notes of everyone
    attending it, filters aside. These are the aggregates of
    `GET /api/logistics/rsvps`: they name nobody, so they need no more than the
    sheet does.
- **Dietas** (`meal-plans:export`): every current attendee with intolerances or
  notes, asked an RSVP or not (`GET /api/logistics/dietary`). A tile per diet,
  plus "Con notas", counts the people who match the other filters and filters
  the list when pressed; diets nobody has are named in one line. Filters: diet,
  role, company and a search over names, companies, diets and notes. The
  endpoint also returns totals and everyone considered per kind
  (`peopleByKind`); optional `limit`/`offset` page only `entries` (plus
  `total`). It does not create audit entries. With `users:read`, each person's
  row opens their profile (`/users/:id`).

Search, role and company survive changing view. The role filter offers publicly
visible roles, the ones an RSVP can be asked to; whoever holds none is listed by
attendance kind. It filters data and never grants access (H8).

An activity that asks nobody is marked in Manage Schedule (or while creating it)
and only then appears here.

- Attendees change their answers in the onboarding RSVP step (listed
  while any of them can still be answered or changed) and in My profile › RSVP
  (always available with event access). Mobile Account uses the same
  yes/no/unsure API and shows open activities and closed answers; its
  onboarding asks for the pending ones, also those offered later, when the app comes back to the front.
  Unchanged or unanswered items are never submitted as implicit No answers.

## Self-reminders

Non-participant attendees receive a single digest of their own unanswered offered items when those items close within 24 hours. An explicit unsure answer is an answer; closed, unoffered and previously reminded items are excluded. Each item is reminded at most once per edition, even across overlapping worker ticks. Channel choices follow the schedule notification preferences; the digest links to My profile › RSVP and gives dates and deadlines in the event timezone.
