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
- Meals cannot be slots or activity categories.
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
  (default 1). Lowering it keeps existing claims.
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
| `POST /api/schedule/:id/release` | `schedule:manage` |

Company routes never accept time, place, publication, audiences, owners,
notes or scanning. The slot list also carries the company's representatives,
so the speaker picker works before the company is public. Speakers with an account must be the company's
representatives; others are listed by name (`guestSpeakers`).

## Web

`/schedule` shows the staff table to `schedule:read`, with the slot switch in
the item editor, holder or "free" on the row, release, and the claim limit.
A sponsor representative without that capability sees the slots (other
companies' only as time, place and holder) and their company's activities.
