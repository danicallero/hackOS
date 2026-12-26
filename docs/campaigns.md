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
| **Piece** | Editable, versioned content for one template, with a variant per language. The format is chosen when it is rendered | **Exists**, not rendered yet |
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

## Piece

Tables `campaign_pieces` and `campaign_piece_versions` (migration
`1031_campaign_pieces.sql`). A piece has a name, a template, a status and the
number of its latest version. Its content lives only in the versions.

| Field | Rule |
|---|---|
| `name` | Same rule as a campaign's name |
| `templateId` | Chosen on creation and never changed: another template takes other fields, so it is another piece |
| `status` | `active` or `archived`, with the same archive and restore as a campaign. An archived piece keeps its versions and refuses new ones |
| `latestVersion` | Starts at 1 and grows by one with each save, without gaps |

### Versions

A version keeps its number, the template and the template version it was written
for, the content, its author and its date. It is never edited: a database trigger
refuses it, and only the author can be cleared (H54). Deliveries and renders can
point at a version and always find the same content.

Saving sends the whole content and `basedOn`, the version the edit started from:

- `basedOn` is the latest version: the content becomes the next version (201).
- Someone saved in between: 409 `campaign_piece_changed` with `latestVersion`.
  Nothing is saved or merged.
- The content and the template version are the latest version's: 200, and nothing
  is saved or audited. The order of the names does not count as a change.

To go back to an old version, read it and save its content as a new one.

### Content

```json
{
  "es": { "fields": { "headline": "Bienvenida" }, "images": { "logo": 7 } },
  "gl": { "fields": { "headline": "Benvida" }, "images": {} }
}
```

Each language is a complete input for the template: text fields and images, both
by name. The format and the output (PNG or MP4) belong to a render, not to the
content.

The API stores this without knowing the templates. It checks only general limits:
at least one language, up to 30 names of each kind per language, names of 64
characters (letters, digits, `-` and `_`) and texts of 2000. A blank field is left
out. **Two things are not checked on save**, and whoever renders or delivers a
version must check them:

- that the names, lengths and template version are the ones the template takes;
- that each image id is an asset of the same campaign. The id is only a number
  here: never read an asset by it without that check.

### Missing languages

No language falls back to another. A version read from the API includes `missing`:
each language without a variant, or without a field or image that another language
has. It informs and does not block, because a field can be meant for one language
only. A language without a variant cannot be rendered or sent. Using another
language's text instead is an edit: someone copies it and saves a version.
`missingCampaignPieceContent` in `packages/shared/src/campaigns.ts` computes it for
the API and the web.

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
| `GET /api/campaigns/:id/pieces` | `campaigns:read` | One page of pieces, newest first, with `total` and no content. Same query as campaigns |
| `POST /api/campaigns/:id/pieces` | `campaigns:write` | 201 with the piece and its version 1 |
| `GET /api/campaigns/:id/pieces/:pieceId` | `campaigns:read` | The piece with its latest version |
| `GET /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:read` | One page of versions, newest first, with `total` and no content |
| `GET /api/campaigns/:id/pieces/:pieceId/versions/:number` | `campaigns:read` | One version with its content |
| `POST /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:write` | 201 with the piece and its new version, or 200 when nothing changed |
| `POST /api/campaigns/:id/pieces/:pieceId/archive` | `campaigns:write` | The archived piece |
| `POST /api/campaigns/:id/pieces/:pieceId/restore` | `campaigns:write` | The active piece |

| Reason (`details.code`) | Status | When |
|---|---|---|
| `campaign_not_found` | 404 | The id does not exist, or belongs to another edition or to the other side of the review-account boundary |
| `campaign_archived` | 409 | Editing an archived campaign, or anything inside it |
| `campaign_piece_not_found` | 404 | The campaign has no such piece |
| `campaign_piece_version_not_found` | 404 | The piece has no version with that number |
| `campaign_piece_archived` | 409 | Saving a version of an archived piece |
| `campaign_piece_changed` | 409 | `basedOn` is not the latest version; `latestVersion` says which one is |

## Permissions (H8)

`campaigns:write` does not include `campaigns:read`; a role that edits
campaigns needs both. The seeded Event Director and Hacker Experience roles have
both. Neither capability approves or sends anything.

## Concurrency and retries

Every change locks the campaign row, so two people editing different fields
both keep their change, and a simultaneous archive happens and is audited once.
All mutations accept an `Idempotency-Key`; a retried create returns the same
campaign.

Every change to a piece takes the same lock (`lockActiveCampaign`), so an archive
of the campaign and a save cannot cross, and one of two simultaneous saves wins.

## Audit (H53)

Entity `campaign`, actions `created`, `updated`, `archived` and `restored`, in
the same transaction as the change. An entry keeps the status and the names of
the changed fields, never the name or objective text: a campaign can announce
something that is not public yet. An edit that changes nothing writes nothing.

Entity `campaign_piece`, actions `created`, `version_saved`, `archived` and
`restored`. An entry keeps the campaign, the status and the version numbers, never
the name or the content, which the version history already has.

## Closed editions

Closing an edition does not change its campaigns or pieces: they keep their status and
stay readable with `campaigns:read`. `campaigns:write` is dropped, and the
shared guard and the table trigger refuse every write with `edition_closed`.
Reopening makes them editable again.

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign. The versions they saved also stay, with a null author.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, with
their pieces and versions, because without an author they would look like real ones.
