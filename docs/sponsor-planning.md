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
  (`schedule.sponsor_reference`): it appears in the companies' agenda as a band
  across the day, never claimable and never both slot and reference.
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
- Staff can assign or reassign a slot without consuming or respecting the company cap, optionally placing an existing activity belonging to the selected company. Reassignment releases the previous activity to its owner.
- `sponsor_activity_versions` stores a snapshot after every change (H74).

Transactions lock in the order company, slot, activity.

## Routes

| Route | Who |
|---|---|
| `GET /api/enterprises/:id/slots` | the company or `sponsors:manage` |
| `POST /api/enterprises/:id/slots/:scheduleId/claim` (optional `activityId`) | same |
| `PUT /api/enterprises/:id/slots/:scheduleId/activity` | same |
| `POST /api/enterprises/:id/slots/:scheduleId/release` | same |
| `GET`, `POST /api/enterprises/:id/activities` | same |
| `PATCH`, `DELETE /api/enterprises/:id/activities/:activityId` | same (no delete while placed) |
| `GET`, `PUT /api/schedule/slot-settings` | `schedule:manage` |
| `GET /api/schedule/slot-settings/enterprises`, `PUT …/enterprises/:id` (per-company cap, `null` clears) | `schedule:manage` |
| `GET /api/schedule/:id/assignment-options`, `PUT /api/schedule/:id/assignment` | `schedule:manage` |
| `POST /api/schedule/:id/release` | `schedule:manage` |

Company routes never accept time, place, publication, audiences, owners,
notes or scanning. The slot list also carries the company's representatives,
so the speaker picker works before the company is public. Speakers with an account must be the company's
representatives; others are listed by name (`guestSpeakers`).

## Web

`/schedule` shows `schedule:read` the programme as a sheet (or the [calendar](./schedule-calendar.md), H70). Each row marks, under its title, a free slot, the holding company, "No activity" (a held slot with nothing placed, from `sponsorActivityId` in the staff feed) and a meal reference; the sponsorship filter narrows to any of them. Rows also say how many activities run at once. Day headers count their activities and fold. The header row stays while the sheet scrolls, and start, end and title stay on the left while they are the first three columns. Duration, accreditation, Live Activity and notes columns start hidden. The item editor's Sponsorship section picks one mode (normal item, slot or reference) and, on an already saved slot, the company holding it and the activity placed there. Choosing a company or activity shows at once in the form what the item will say (title, description, type, speakers) and lists the company; Save writes the assignment first and then the item, so later edits reach the activity now placed. taking a slot from a company asks first. The mode cannot change while the slot is held.

A sponsor representative without that capability gets their own page on the
same route. Its content is `SponsorScheduleTab` (`sponsor-slots-view.tsx`), with
no page chrome so another page can host it. It covers only the company's part:
slots, claims and activities. It is not the event programme; the reference items
in the agenda are the only other thing shown from it. Activities are written and
edited in a side panel on the same page, limited to title, description,
category and speakers.

- **Your slots**: each held slot with its time, place and activity; write a new
  activity (it takes the slot's category and is placed on save), choose or
  change one, or release.
- **All slots**: a day agenda, time running down. Slots that overlap sit in
  separate columns (concurrent slots never share a place, so the place does not
  have to be decided yet; it is written in the block when known). A block's
  height is its duration. Free slots are dashed outlines, the company's own are
  filled, other companies' are grey with the holder's name. Reference items
  appear as hatched bands across all columns. A counter and an "only free"
  switch narrow it down to what can still be claimed. Selecting a free slot
  shows its details and the claim button; at the claim limit it says so instead.
- **Activities without a slot**: create, edit and delete. A placed activity is
  edited from its slot.

Machine translations of an activity are written only where the text they were
made from still is, so a release or swap during translation never overwrites
the organisation's text.
