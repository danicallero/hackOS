# Campaigns (#1420)

A campaign groups the communication work for one goal of an edition: posts,
videos, screens and email. The epic is #1420; it has no story of its own. The
audit follows H53 and account removal follows H54.

Module: `apps/api/src/modules/campaigns/`. Shared types and limits:
`packages/shared/src/campaigns.ts` and, for audiences, `campaign-audience.ts`. Tests: `apps/api/test/campaigns/`.

## Shared model

| Concept | What it is | State |
|---|---|---|
| **Campaign** | Name, objective and status, in one edition. Channels are optional and independent: a campaign can be email only, posts only or any mix | **Exists** |
| **Piece** | Editable, versioned content with language and format variants | Planned, not in the database |
| **Asset** | An image or video, generated from a piece or uploaded, with its origin, size, duration, version and state. An uploaded one never needs a render | Planned, not in the database |
| **Delivery** | An explicit choice of one content version and its assets for one destination (a social channel, a screen or an [email audience](#email-audience)) | Planned, not in the database. Audiences can already be counted |

Rules the planned parts follow:

- Generating, approving, scheduling and sending are different states of
  different records. None of them is a campaign status.
- A delivery pins exact versions. Rendering a piece again never changes a
  delivery that was already approved or scheduled.
- An email audience belongs to its delivery and is private; it is never treated
  like a public channel or screen.
- Every record belongs to a campaign, takes its edition from it and cannot be
  reached from another edition.

The rest of this page describes what exists today.

## Campaign

Table `campaigns` (migration `1030_campaigns.sql`).

| Field | Rule |
|---|---|
| `name` | Required, up to 120 characters, one line. Not unique: the id tells two campaigns apart |
| `objective` | Optional, up to 2000 characters. Blank is stored as null |
| `status` | `active` or `archived` |
| `event_key` | The edition viewed when it was created; it never changes |
| `created_by` | Who created it. Internal: responses do not include it |

```text
active --archive--> archived
active <--restore-- archived
```

Archiving hides nothing and deletes nothing: the campaign stays readable and
listed (`status=active` leaves it out), and becomes read-only until someone
restores it. There is no delete.

## Email audience

Who a campaign email is for: a small JSON value (`campaignAudienceSchema`,
`version: 1`) that names groups of people, never people or SQL. Today it can be
built and counted. Nothing stores it yet: it belongs to the email delivery, and
the send freezes the exact list.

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
| `attendance` | `participant`, `mentor`, `sponsor` or `staff`. A person has one kind: someone who takes part and also mentors is a participant | View `event_attendance_kinds` |
| `application` | People whose answer to one of `applicationIds` is in one of `statuses` | `application_responses`, with the states the applicant sees |
| `role` | People who hold one of `roleIds` in the edition. Only publicly visible roles | `listAudienceRoles`, as in the schedule |
| `sponsor_company` | Everyone linked to a company, whatever their attendance kind | `sponsors` |
| `checked_in` | People accredited at the event | `check_in_logs` |

- A decision that was not sent yet counts as `review` (H14), so neither an email
  nor a count reveals it.
- Health, dietary, age and any other form answer are not offered.
- A form of another edition, or a role that is hidden or deleted, is refused with
  `campaign_audience_group_unavailable`, also when the audience is resolved
  later. It is never skipped: skipping an excluded group would email its people.
- Everything is read in the campaign's edition.

Each person appears once, and each address once (lower case, trimmed). An
address is left out when any of its accounts is excluded. People in the audience
who get no email are counted under the first reason that applies:

| Reason | Who |
|---|---|
| `review_account` | Review accounts, in an organizer's campaign. A review account's campaign reaches only review accounts and never reports real people |
| `account_closed` | Accounts closed or being removed. `attendance` groups already leave them out, so they do not appear here |
| `no_verified_address` | The address was never verified |
| `duplicate_address` | Another account in the audience has the same address |

### Consent is not applied yet

Consent for promotional email (H51) is not part of the audience yet. Every count
says so with `promotionalConsentApplied: false`: people without consent still
count as recipients. It has one place, `LEFT_OUT_SQL` in `audience.ts`, which the
count and the recipients share.

### What a count tells (H54)

`POST /api/campaigns/:id/audience/count` stores nothing and gives no names or
addresses. So that it says nothing about one person:

- Every number is a range of five, such as 120 to 124. Zero and four look the
  same: 0 to 4.
- A single choice (one kind, one role, one state of one form) with fewer than
  five people is ignored in every number, included or excluded, and reported only
  as `smallGroups`. Otherwise, excluding the role of one known person and
  comparing two counts would tell whether they were rejected.
- It is limited to 30 requests per minute and person.

The recipients of a send are exact and do take small groups into account.

### Recipients for a send

`campaignAudienceRecipients(client, campaignId, audience, batchSize)` in
`audience.ts` runs inside the caller's transaction and yields batches of
`{ userId, email, language }` ordered by account id. They come from one cursor,
so every batch sees the same moment. It works without a request: the edition and
the review-account side come from the campaign.

With 8,000 accounts and two editions, a count takes about 60 to 90 ms and
reading all the recipients about the same, so no index was added.

## Routes

Request and response shapes are in `/documentation`.

| Route | Capability | Result |
|---|---|---|
| `GET /api/campaigns` | `campaigns:read` | One page, newest first, with `total`. `status`, `limit` (1..200, 50 by default) and `offset` |
| `POST /api/campaigns` | `campaigns:write` | 201 with the new active campaign |
| `GET /api/campaigns/:id` | `campaigns:read` | The campaign, archived or not |
| `PATCH /api/campaigns/:id` | `campaigns:write` | Changes the given fields only |
| `POST /api/campaigns/:id/archive` | `campaigns:write` | The archived campaign |
| `POST /api/campaigns/:id/restore` | `campaigns:write` | The active campaign |
| `GET /api/campaigns/:id/audience/options` | `campaigns:read` | The forms and roles an audience can use, by id and name |
| `POST /api/campaigns/:id/audience/count` | `campaigns:read` | Ranges of recipients and of people left out, by reason. Writes nothing |

| Reason (`details.code`) | Status | When |
|---|---|---|
| `campaign_not_found` | 404 | The id does not exist, or belongs to another edition or to the other side of the review-account boundary |
| `campaign_archived` | 409 | Editing an archived campaign |
| `campaign_audience_group_unavailable` | 400 | An audience uses a form or role that cannot be used; `details` lists `applicationIds` and `roleIds` |

## Permissions (H8)

`campaigns:write` does not include `campaigns:read`; a role that edits
campaigns needs both. The seeded Event Director and Hacker Experience roles have
both. Neither capability approves or sends anything.

## Concurrency and retries

Every change locks the campaign row, so two people editing different fields
both keep their change, and a simultaneous archive happens and is audited once.
All mutations accept an `Idempotency-Key`; a retried create returns the same
campaign.

## Audit (H53)

Entity `campaign`, actions `created`, `updated`, `archived` and `restored`, in
the same transaction as the change. An entry keeps the status and the names of
the changed fields, never the name or objective text: a campaign can announce
something that is not public yet. An edit that changes nothing writes nothing.

## Closed editions

Closing an edition does not change its campaigns: they keep their status and
stay readable with `campaigns:read`. `campaigns:write` is dropped, and the
shared guard and the table trigger refuse every write with `edition_closed`.
Reopening makes them editable again. Counting an audience is refused too, because
nothing can be sent for a closed edition.

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, because
without an author they would look like real ones.
