# Email audience (#1420)

Who a campaign email is for: a small JSON value (`campaignAudienceSchema`,
`version: 1`) that names groups of people, and people chosen one by one by account id, never
addresses or SQL. Today it can be
built, counted and saved in an email delivery (table `campaign_delivery_audiences`,
migration `1057_campaign_sends.sql`): `audience` in the same `PATCH` as the rest, or
null to take it away. Changing it drops the approval, and the database refuses a change
while the email is approved. The send freezes the exact list.

```json
{
  "version": 1,
  "include": [
    { "type": "attendance", "kinds": ["participant", "mentor"] },
    { "type": "sponsor_company" }
  ],
  "exclude": [{ "type": "checked_in" }],
  "languages": ["es", "gl"]
}
```

How it combines, in one sentence: **everyone in at least one `include` group,
minus everyone in any `exclude` group, and only those who use one of the
`languages` when there are any.** Exclude always wins. `include` needs at least
one group and every list in a group at least one value, so an empty audience is
an error and never means everyone.

| Group | Who | Definition it reuses |
|---|---|---|
| `access` | Everyone a role lets into the event | Same rule as the view `user_event_access`, in the campaign's edition |
| `place` | People with a place thanks to an application, `accepted` or `confirmed` | `hasPlaceSql` in `place-link.ts` |
| `attendance` | `participant`, `mentor`, `sponsor` or `staff`. A person has one kind: someone who takes part and also mentors is a participant | View `event_attendance_kinds` |
| `application` | People whose answer to one of `applicationIds` is in one of `statuses` | `application_responses`, with the states the applicant sees |
| `applied` | People who sent an application to the campaign's edition, whatever became of it. A draft does not count | `application_responses` |
| `role` | People who hold one of `roleIds` in the edition. Only publicly visible roles | `listAudienceRoles`, as in the schedule |
| `sponsor_company` | Everyone linked to a company, whatever their attendance kind | `sponsors` |
| `checked_in` | People accredited at the event | `check_in_logs` |
| `people` | The accounts in `userIds`, up to 100, whatever they are in the edition | `users` |

- A decision that was not sent yet counts as `review` (H14), so neither an email
  nor a count reveals it.
- Health, dietary, age and any other form answer are not offered.
- A form of another edition, or a role that is hidden or deleted, is refused with
  `campaign_audience_group_unavailable`, also when the audience is resolved
  later. It is never skipped: skipping an excluded group would email its people.
- Everything is read in the campaign's edition, except in the groups that name others.
- **Past editions (#2139).** `attendance` and `checked_in` take `editions`, up to 20 keys: the
  campaign's edition, past ones or both. Without it they read only the campaign's. A past edition is
  one that is not a draft and is closed or started before the campaign's. Any other is refused
  with `campaign_audience_group_unavailable`, in `editions`. Somebody who was in several gets one
  email. The kind is the one the person had in that edition; the account, the address and the
  consent are always today's, so a past edition brings back nobody who closed the account or never said
  yes. It only reads, so a closed edition stays as it was. To write only to those who have not
  applied again, exclude `applied`.
- Including or excluding a past edition needs [`campaigns:past-editions`](../campaigns.md#permissions-h8) in the
  campaign's edition: 403 `campaign_audience_editions_forbidden`. It is asked when the audience is
  counted or saved, when somebody reads who would receive the email, and when it is sent, scheduled or
  moved. A schedule asks again when its time comes.
- **People chosen by hand** follow every rule of the others: without consent they get nothing, and
  exclude wins. `GET …/audience/people` finds them by name or address and needs `campaigns:send`,
  because it shows who somebody is. Adding one to `include` or `exclude` needs it too: 403
  `campaign_audience_people_forbidden`. Whoever can only edit sees how many there are and can remove
  them all. Saving refuses an account that is closed or on the other side of the review accounts,
  with their ids in `userIds`; one that is closed later gets nothing. A copy of the email leaves
  those people out and says how many they were.

Each person appears once, and each address once (lower case, trimmed). An
address is left out when any of its accounts is excluded. People in the audience
who get no email are counted under the first reason that applies:

| Reason | Who |
|---|---|
| `review_account` | Review accounts, in an organizer's campaign. A review account's campaign reaches only review accounts and never reports real people |
| `account_closed` | Accounts closed or being removed. `attendance` groups already leave them out, so they do not appear here |
| `no_verified_address` | The address was never verified |
| `address_bounced` | A campaign email to that address [bounced for good](../campaigns.md#what-the-mail-service-reports) |
| `no_consent` | They have not agreed to promotional email, or took it back (H51). Never in an email [about the event](#consent-h51) |
| `duplicate_address` | Another account in the audience has the same address |

## Consent (H51)

A campaign email is promotional unless its audience says `purpose: "event"`.

| | Promotional | About the event |
|---|---|---|
| Who gets it | Only people who turned [promotional email](../notifications.md#promotional-email-needs-consent-h51-1420) on | Everyone in the audience, whatever they chose |
| Link and headers to unsubscribe | Yes | No: there is nothing to unsubscribe from |
| Past editions in `include` | Yes, with `campaigns:past-editions` | Refused (400): those people are not in this event |
| Link to give a place back | No | Only for [whoever has a place](#giving-a-place-back-h15) |

An email about the event is information that its people need, never promotion. The purpose is part of
the audience, so it is approved with it and changing it takes the approval back. The other reasons to
leave somebody out are the same. The audit entry of the send says `withoutConsent`. The rule is one expression, `leftOutSql` in `audience.ts`,
which the count, the recipients and the last check before each message share.

## Giving a place back (H15)

In an email about the event, whoever has a place thanks to an application gets a short text and a
button under the body, in the language of the email. Nobody else sees them, not even that others do.

- A place is an answer `accepted` or `confirmed` in the campaign's edition. An acceptance that was not
  sent yet does not count, so the email reveals no decision (H14).
- The button opens that application, or the list when the person has several places. It asks to sign
  in and releases nothing by itself.
- It is asked when each message leaves. Once the event starts, nobody gets it.
- When the text already links to `/my-applications`, it is not added again.
- The preview and the tests show it, because they are nobody's copy, unless the audience excludes `place`.

`POST /api/campaigns/:id/deliveries` with `startFrom: "place_reminder"` creates an email that asks
people to give their place back: written in the three languages, for the group `place` and about the
event. It is a draft like any other. It needs `applications:review`, as that group does.

## What a count tells (H54)

`POST /api/campaigns/:id/audience/count` stores nothing and gives no names or
addresses. So that it says nothing about one person:

- Choosing or excluding people by the state of their application, because they applied or because they have a place, also needs
  `applications:review`; without it the count answers 403
  `campaign_audience_application_forbidden`. Two counts of overlapping groups can
  differ in one person, so no range or minimum hides a decision from someone who
  compares them.
- Every number is a range of five, such as 120 to 124. Zero and four look the
  same: 0 to 4.
- A single choice (one kind of one edition, one role, one state of one form) with fewer than
  five people is ignored in every number, included or excluded, and reported only
  as `smallGroups`. Otherwise, excluding the role of one known person and
  comparing two counts would tell whether they were rejected.
- People chosen by hand are never in the numbers, even when they are more than five: four who
  agreed to promotional email and a fifth would tell whether the fifth did.
- It is limited to 30 requests per minute and person.

The recipients of a send are exact and do take small groups into account. So exact
numbers, which can tell what one person chose, need `campaigns:send`. The clearest case is an
audience of one person chosen by hand: the review shows them, or shows nobody and `no_consent`, so
whoever can send learns whether they agreed to promotional email. It is accepted because hiding it
would mean confirming a send without knowing who gets it, and every page opened is audited.

## Recipients for a send

`campaignAudienceRecipients(client, campaignId, audience, batchSize)` in
`audience.ts` runs inside the caller's transaction and yields batches of
`{ userId, email, language }` ordered by account id. They come from one cursor,
so every batch sees the same moment. It works without a request: the edition and
the review-account side come from the campaign.

With 8,000 accounts and two editions, a count takes about 60 to 90 ms and
reading all the recipients about the same, so no index was added.
