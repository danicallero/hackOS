# Scheduling an email (#1420)

The send itself is in [Campaigns](../campaigns.md#sending-an-email).

Migration `1058_campaign_scheduled_sends.sql`. `campaign_scheduled_sends` has one row per schedule,
with the approved `revision`, and at most one of a delivery is waiting or started. The last row is
the delivery's `scheduledSend`; the older ones are its history.

```text
POST …/scheduled-sends                    { revision, recipients, schedule: { at, timeZone } }
POST …/scheduled-sends/:id/reschedule     { recipients, schedule }
POST …/scheduled-sends/:id/cancel
GET  …/deliveries?scheduled=true          what waits in a campaign, the next one first
```

| `status` | Meaning |
|---|---|
| `scheduled` | It waits for its time. The delivery cannot be edited, withdrawn, canceled, sent by hand or scheduled again: 409 `campaign_delivery_scheduled`. Cancel the schedule first |
| `started` | Its [send](../campaigns.md#sending-an-email) started. How that goes is in `send`, and stopping it is the only thing left |
| `failed` | It did not start, and `error` says why. The delivery is free again |
| `canceled` | Somebody canceled it, or archived the campaign (`error` is `campaign_archived`). Restoring does not bring it back |

## The time

`at` is an instant with its offset (`2027-03-28T10:00:00+02:00`) and is returned in UTC.
`timeZone` is the IANA zone whose clock the person was looking at, and is only used to show the time
again. A local time without an offset is refused, because on the days the clocks change it can happen
twice or never. Whoever shows the clock turns it into an instant with `wallClockToInstant`
(`@hackos/shared/event-time`):

- On the day an hour repeats, the two 02:30 are two different instants, and both can be scheduled.
- On the day an hour is skipped, 02:30 becomes 03:30. The answer has it, so the person sees it.
- If a country changes its time zone afterwards, the instant stays, and the clock shows another hour.

It has to be in the future (400 `campaign_schedule_past`) and at most 90 days away (400
`campaign_schedule_too_far`), counted in days of 24 hours.

## When its time comes

The queue `campaign-scheduled-sends` looks every 5 seconds, in all the editions. For each one
that is due it checks everything again and calls `startSend`:

1. The edition is open, and whoever scheduled it still has an active account with
   `campaigns:send`. Otherwise `edition_closed` or `campaign_schedule_unauthorized`.
2. It is at most 15 minutes late. After that nobody knows whether it still makes sense, so it
   fails with `campaign_schedule_missed` and a person decides.
3. `startSend` checks what it checks by hand: campaign, approval, revision and problems, and, if the
   audience reads a past edition, that whoever scheduled it still has `campaigns:past-editions`.
4. The audience is **the one of that moment**, not the one of when it was scheduled: people join and
   leave, and the consent of each one, if the email is promotional, is what counts. The confirmed number is only there to notice
   a surprise. It fails with `campaign_send_recipients_changed` if there is nobody, or if the number
   differs from the confirmed one by more than half of it **and** by more than 5 people. With 100
   confirmed, it goes out to anything from 50 to 150; with 4, to anything from 1 to 9.

A schedule does not wait for its time to fail when the edition closes or the account behind it is
removed: it ends within seconds, so reopening the edition does not send anything by surprise.

**A failure is final.** It is not tried again: the person who scheduled it gets a notice (category
`campaigns`, template `campaign.scheduleFailed`) that says the reason, or everyone with `campaigns:send` if that person
cannot send any more. Only an unexpected error, such as a lost database connection, is tried
again on the next tick, until the 15 minutes end.

## One start

Starting only writes to the database, so one transaction holds all of it: `started`, the send, its
recipients and their messages. A worker that dies before the commit leaves nothing, and another one
repeats it. After the commit it is started, and nobody finds it due. There is no lease.

The worker locks the account of whoever scheduled it, the campaign and the schedule, in that order, and
looks again at whether it is due. Canceling and rescheduling lock the campaign too, so one of
them comes first:

| First | Then |
|---|---|
| Cancel or reschedule | The worker finds nothing due |
| The worker | 409 `campaign_send_not_scheduled`, with the `status` it has now |

## Who answers for it

Scheduling and rescheduling need `campaigns:send`, the current number of `recipients` and a delivery
that could go out right now. Whoever reschedules it answers for it from then on. Anyone with
`campaigns:send` can cancel it.
