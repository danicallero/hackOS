# Sponsor planning: hours and talks (H68, H69)

Companies book the hours that the organization offers and fill them with their own talks.
This document covers the rules and the screens where hours and talks are managed. Who
represents a company and what companies see of each other is in [sponsors](./sponsors.md).

Code: `apps/api/src/modules/sponsors/sponsor-slots.ts` and
`apps/web/src/app/(app)/schedule/`. The code says slot and activity; the companies' screens
say *hour* and *talk*.

## Model

| Thing | Where | Whose |
|---|---|---|
| Slot: time and place | A `schedule` item with `sponsor_slot` | The organization's |
| Claim | `schedule.claimed_enterprise_id`, one winner | One company's |
| Activity: title, description, category, speakers | `sponsor_activities` | The company's |
| Placement | `sponsor_activities.schedule_id`, unique | The company that holds the slot |

### Slots

- Only the claim lets a company edit. Being listed on an item (`schedule_enterprises`) is not
  enough (403).
- A slot can be claimed without an activity. It then keeps the organization's text.
- Meals cannot be slots or activity categories. Staff can mark an item that everyone sees (a
  meal, the opening) as a *reference* (`schedule.sponsor_reference`): companies see it among
  their hours and cannot claim it.
- A claimed slot must be released before it stops being a slot.
- Releasing brings back the text the item had before the company's activity, kept meanwhile
  in `schedule.slot_template`, with its current time, place and publication. The activity
  stays with the company.

### Activities

- While placed, the activity and the schedule item say the same, translations included.
  Every write to the schedule ends in `copySlotToActivity`.
- Without a slot an activity is a draft: only its company and the organization read it. It
  becomes visible when it is placed and stops being so when its slot is released. A draft
  uses no claim.
- A placed activity cannot be deleted. Deleting the schedule item keeps the activity.
- Speakers with an account must be representatives of the company. Others are written by name
  (`guestSpeakers`).
- Creating or editing an activity can carry its slot (`scheduleId`), in one transaction. An
  edit swaps the slots, so it uses no extra claim. If the new one is taken nothing changes,
  and the company keeps the old one.

### Limits

- A company can claim `sponsor_slot_settings.claim_limit` slots per edition (1 by default),
  or its own `enterprises.slot_claim_limit` if staff set one.
- Slots that staff assign do not count towards the limit and ignore it.
- A company can have as many activities, drafts included, as slots it can hold: its limit
  plus the ones staff gave it. One more answers 409 `sponsor_activity_limit`, for staff too;
  they can raise the limit or assign a slot in the same request.
- Lowering a limit or taking a slot away deletes nothing.

### Concurrency and audit

Transactions lock the company, then the slots by ascending id, then the activity. If the
company holding a slot changes while staff assign it, the assignment starts again.

Everything is audited (H53): changes to an activity under `sponsor_activity`, and placing and
releasing under the schedule item. There is no version history to restore from.

## Who can do what

| Holds | Talks | Hours |
|---|---|---|
| Representative | Write their company's | Claim and release within the limit |
| `sponsors:manage` | Write every company's | Within each company's limit, from the talk |
| `schedule:manage` | Read | Assign any, outside the limit |
| `sponsors:manage` and `schedule:manage` | Write every company's | Assign any, outside the limit |

The companies' routes are under `/api/enterprises/:id/slots` and `/activities`, and never
accept time, place, publication, audiences, companies, notes or scanning. The staff ones are
under `/api/schedule/`: `sponsor-slots`, `slot-settings` and `:id/assignment`.

In the companies' list, `claimsLeft` is the limit minus their own claims and `talksLeft` is
how many more activities they can create.

## Screens

- **Schedule editor** (`/schedule`). Its Sponsorship section makes an item a normal one, a
  slot or a reference and, on a saved slot, picks the company and its activity. Saving writes
  the assignment first and then the item, so later edits reach the activity already placed.
  Taking a slot from a company asks first.
- **Talks for a company** (`/sponsor-logistics?tab=schedule`). First its talks, with what is
  half done (an hour without a talk, a talk without an hour), and then the hours by day. A
  free hour opens a panel to book it with a draft, with a new talk, or empty to fill in later.
  If another company books it first, the panel keeps what was typed.
- **Talks for the organization**. The same view with every company, including empty hours and
  talks without one. A talk without an hour can only be reached from here, because
  `/schedule` lists hours.

The organization reviews the talks' translations on the [Translations](./translations.md)
page.
