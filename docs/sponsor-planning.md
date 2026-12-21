# Sponsor planning (H68, H69)

Companies place their own talks and activities in slots the organisation
defines. Code: `apps/api/src/modules/logistics/sponsor-*.ts`, web
`apps/web/src/app/(app)/schedule/`.

## Model

| Thing | Where | Owned by |
|---|---|---|
| Slot: time and place | a `schedule` item with `sponsor_slot` | organisation |
| Claim | `schedule.claimed_enterprise_id` (one winner) | one company |
| Activity: title, description, category, speakers | `sponsor_activities` | the company |
| Placement | `sponsor_activities.schedule_id` (unique) | the claiming company |

- Only the claim grants edit rights. A company listed on an item
  (`schedule_enterprises`) without holding it gets 403.
- A slot can be claimed without an activity; it then keeps what the
  organisation wrote.
- Meals cannot be slots or activity categories. Staff can instead mark any
  public, audience-free item (a meal, the opening ceremony) as a *reference*
  (`schedule.sponsor_reference`): it appears among the companies' hours as
  context, never claimable and never both slot and reference.
- `schedule.slot_template` exists while the slot is claimed: whether the
  company was already listed, and the item's content from before the first
  activity was placed. Release restores it, keeps the current time, place and
  publication, and leaves the activity with the company.
- While placed, activity and schedule item say the same, translations
  included. Every schedule write ends in `copySlotToActivity`; company edits of
  a placed activity go through the same schedule update as staff edits.
- Releasing is required before a claimed slot stops being a slot. Deleting the
  item keeps the activity.
- Each company may claim `sponsor_slot_settings.claim_limit` slots per edition
  (default 1), unless staff gave it its own cap in `enterprises.slot_claim_limit`,
  which replaces the edition limit for that company; null goes back to it. Lowering it keeps existing claims.
  Staff edit both in one side panel from the programme's ⋯ menu, saved together.
- Staff can assign or reassign a slot without consuming or respecting the company cap, optionally placing an existing activity belonging to the selected company. Reassignment releases the previous activity to its owner.
- `sponsor_activity_versions` stores a snapshot after every change (H74).

- An activity can carry its slot: `scheduleId` on create claims and places in
  one transaction, and on edit swaps the slot it had for the new one. A swap
  leaves the number of claims unchanged, so the cap does not apply to it, and a
  slot staff gave stays outside the cap. If the new slot is taken nothing
  changes, the old slot included.
- `claimsLeft` in the slot list is the cap minus the company's own claims;
  slots staff gave do not count.

Transactions lock in the order company, slots by ascending id, activity.

## Routes

| Route | Who |
|---|---|
| `GET /api/enterprises/:id/slots` | the company or `sponsors:manage` |
| `POST /api/enterprises/:id/slots/:scheduleId/claim` (optional `activityId`) | same |
| `PUT /api/enterprises/:id/slots/:scheduleId/activity` | same |
| `POST /api/enterprises/:id/slots/:scheduleId/release` | same |
| `GET`, `POST /api/enterprises/:id/activities` (optional `scheduleId`) | same |
| `PATCH` (optional `scheduleId`), `DELETE /api/enterprises/:id/activities/:activityId` | same (no delete while placed) |
| `GET /api/schedule/sponsor-slots` (every company's slots and activities) | `schedule:manage` or `sponsors:manage` |
| `GET`, `PUT /api/schedule/slot-settings` | `schedule:manage` |
| `GET /api/schedule/slot-settings/enterprises`, `PUT …/enterprises/:id` (per-company cap, `null` clears) | `schedule:manage` |
| `GET /api/schedule/:id/assignment-options`, `PUT /api/schedule/:id/assignment` | `schedule:manage` |
| `POST /api/schedule/:id/release` | `schedule:manage` |

Company routes never accept time, place, publication, audiences, owners,
notes or scanning. The slot list also carries the company's representatives,
so the speaker picker works before the company is public. Speakers with an account must be the company's
representatives; others are listed by name (`guestSpeakers`).

## Web

`/schedule` shows `schedule:read` the programme as a sheet (or the [calendar](./schedule-calendar.md), H70). Each row marks, under its title, a free slot, the holding company, "No activity" (a held slot with nothing placed, from `sponsorActivityId` in the staff feed) and a meal reference; the sponsorship filter narrows to any of them. Day headers count their activities and fold. The header row stays while the sheet scrolls, and start, end and title stay on the left while they are the first three columns. Duration, accreditation, Live Activity and notes columns start hidden. The item editor's Sponsorship section picks one mode (normal item, slot or reference) and, on an already saved slot, the company holding it and the activity placed there. Choosing a company or activity shows at once in the form what the item will say (title, description, type, speakers) and lists the company; Save writes the assignment first and then the item, so later edits reach the activity now placed. taking a slot from a company asks first. The mode cannot change while the slot is held.

A sponsor representative without that capability books from the Talks view of
Logistics (`/sponsor-logistics?tab=schedule`); `/schedule` takes them there. Its
content is `SponsorScheduleTab` (`sponsor-slots-view.tsx`), with no page chrome;
its `company` prop names the company planned for, which Logistics picks.
It covers only the company's part: slots, claims and activities. It is not the
event programme; the reference items are the only other thing shown from it.

For the organisation the same view is `SponsorProgramme`
(`sponsor-programme.tsx`), with every company: the same hours and talks, each
naming its company, including hours without a talk and talks without an hour.
With `schedule:manage`, pressing an hour opens the item editor's own assignment
fields. Taking the hour from a company names the consequence inline and the save
button becomes **Release** or **Reassign**, in that dialog and in the item editor;
`sponsors:manage` alone reads. Everything else about an item is edited in
`/schedule`, linked from the header.

The representative's screen never says "slot" or "activity": a company books an *hour* for its
*talk*. There is one flow, hour first because hours are scarce and go to whoever
books first: pick an hour, describe the talk, book. Both are one save.

- **Your talk** (`sponsor-talks.tsx`), only once there is one: title, day, time,
  place and speakers, with edit and cancel. It also holds what is half done, an
  hour booked without a talk and a talk left without an hour, each with the
  button that completes it.
- **Hours** (`sponsor-hours.tsx`): one section per day with hours
  running down (`calendar-day.tsx`). Hours at
  the same time sit side by side, a lone one takes the whole width and height is
  duration. A free block says Book and what the hour is for (talk, workshop…)
  and opens the panel; once the company has no bookings left free blocks are
  plain and inert, and the section says no bookings are left.
  The company's own opens its talk; taken ones name the company (and its talk,
  while talks are shared) and references have no action. An hour without a
  place says so.
- **One panel** (`sponsor-talk-panel.tsx`) books, completes and edits, under the
  name of the company it books for. The hour
  is a field of the talk, so moving it is an edit and never risks losing the
  current one. "Book and fill in later" claims the hour alone. If another
  company books it first, the panel keeps what was typed and asks for another
  hour. Fields are limited to title, description, category and speakers; texts
  are translated by machine because the company routes accept no translations.

Machine translations of an activity are written only where the text they were
made from still is, so a release or swap during translation never overwrites
the organisation's text.
