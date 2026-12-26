# Campaigns (#1420)

A campaign groups the communication work for one goal of an edition: posts,
videos, screens and email. The epic is #1420; it has no story of its own. The
audit follows H53 and account removal follows H54.

Module: `apps/api/src/modules/campaigns/`. Shared types and limits:
`packages/shared/src/campaigns.ts`. Tests: `apps/api/test/campaigns/`.

## Shared model

| Concept | What it is | State |
|---|---|---|
| **Campaign** | Name, objective and status, in one edition. Channels are optional and independent: a campaign can be email only, posts only or any mix | **Exists** |
| **Piece** | Editable, versioned content with language and format variants | Planned, not in the database |
| **Asset** | An image or video, generated from a piece or uploaded, with its origin, size, duration, version and state. An uploaded one never needs a render | Planned, not in the database |
| **Delivery** | An explicit choice of one content version and its assets for one destination (a social channel, a screen or an email audience) | Planned, not in the database |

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

Table `campaigns` (migration `1050_campaigns.sql`).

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

## Routes

Request and response shapes are in `/documentation`.

| Route | Capability | Result |
|---|---|---|
| `GET /api/campaigns` | `campaigns:read` | One page, newest first, with `total`. `status`, `limit` (1..200, 50 by default) and `offset` |
| `POST /api/campaigns` | `campaigns:write` | 201 with the new active campaign |
| `GET /api/campaigns/channels` | `campaigns:read` | The connected social accounts, see [Social channels](#social-channels) |
| `GET /api/campaigns/:id` | `campaigns:read` | The campaign, archived or not |
| `PATCH /api/campaigns/:id` | `campaigns:write` | Changes the given fields only |
| `POST /api/campaigns/:id/archive` | `campaigns:write` | The archived campaign |
| `POST /api/campaigns/:id/restore` | `campaigns:write` | The active campaign |

| Reason (`details.code`) | Status | When |
|---|---|---|
| `campaign_not_found` | 404 | The id does not exist, or belongs to another edition or to the other side of the review-account boundary |
| `campaign_archived` | 409 | Editing an archived campaign |
| `social_provider_not_configured` | 503 | `details.variable` is not set |
| `social_provider_refused` | 503 | The provider refuses `details.variable`, or it belongs to another environment |
| `social_provider_unavailable` | 503 | The provider is down, asks to wait (`Retry-After`) or gave an answer nobody can use |

## Social channels

The Instagram, LinkedIn and X accounts of the organization, connected at the
provider and not in hackOS. They are the same in every edition. Each one has an
`id`, a `network`, a `name` and a `status`: `connected`, or
`needs_reconnection` when someone has to connect it again at the provider.

The answer, or the failure, is kept for a minute for everyone. Review accounts
get an empty list. Without `ZERNIO_API_KEY` and `ZERNIO_PROFILE_ID` it answers
503 and the rest of campaigns works the same. Nothing publishes yet; the
provider, its contract and how each environment stays apart are in
[Social provider](./campaigns/social-provider.md).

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
Reopening makes them editable again.

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, because
without an author they would look like real ones.
