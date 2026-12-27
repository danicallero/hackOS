# Campaigns (#1420)

A campaign groups the communication work for one goal of an edition: posts,
videos, screens and email. The epic is #1420; it has no story of its own. The
audit follows H53 and account removal follows H54.

Module: `apps/api/src/modules/campaigns/`. Shared types and limits:
`packages/shared/src/campaigns.ts` and, for audiences, `campaign-audience.ts`.
Tests: `apps/api/test/campaigns/`. Web:
`apps/web/src/app/(app)/campaigns/`.

## Shared model

| Concept | What it is | State |
|---|---|---|
| **Campaign** | Name, objective and status, in one edition. Channels are optional and independent: a campaign can be email only, posts only or any mix | **Exists** |
| **Piece** | Editable, versioned content for one template, with a variant per language. The format is chosen when it is rendered | **Exists**, not rendered yet |
| **Asset** | An image or video, uploaded or generated from a piece, with its origin, size, duration and status. An uploaded one never needs a render | **Exists** for uploads; generated ones are planned |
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

## Piece

Tables `campaign_pieces` and `campaign_piece_versions` (migration
`1051_campaign_pieces.sql`). A piece has a name, a template, a status and the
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
- that each image id is an asset of the same campaign, and an image. The id is
  only a number here: never read an asset by it without that check.

### Missing languages

No language falls back to another. A version read from the API includes `missing`:
each language without a variant, or without a field or image that another language
has. It informs and does not block, because a field can be meant for one language
only. A language without a variant cannot be rendered or sent. Using another
language's text instead is an edit: someone copies it and saves a version.
`missingCampaignPieceContent` in `packages/shared/src/campaigns.ts` computes it for
the API and the web.

## Asset

Table `campaign_assets` (migration `1052_campaign_assets.sql`). An image or video
that belongs to one campaign. `origin` is `uploaded` for a file made outside
hackOS; `generated` is reserved for rendered pieces, which nothing creates yet.

| Field | Rule |
|---|---|
| `kind`, `mimeType` | `image` (PNG, JPEG or WebP) or `video` (MP4), taken from the bytes |
| `sizeBytes` | Up to 5 MB for an image, the limit of every other upload, and up to 100 MB for a video (`CAMPAIGN_VIDEO_MAX_MB`) |
| `width`, `height` | In pixels, as the file is seen: a turned photo or phone video has them already swapped |
| `durationMs` | Videos only |
| `sha256` | Of the stored bytes, which are never changed or compressed |
| `fileName` | The original name without folders or special characters, with the extension of the real type. Internal, like the content: the audit does not keep it |
| `status` | `active` or `archived`. Archiving takes the file out of the active ones and nothing else |

### Uploading

`POST /api/campaigns/:id/assets` takes one multipart file. The bytes go through the
API, like every other upload: the bucket is never reachable from the browser.

1. The campaign is checked before reading the file, and locked only at the end, so
   a slow upload does not block anyone else's changes.
2. The first bytes decide the type and its limit. The file name and the type the
   browser declares are ignored. SVG, HTML, GIF, QuickTime and HEIC are refused.
3. The file goes to storage in parts of 8 MB (S3 multipart upload), so a video is
   never whole in memory. An image is, up to its 5 MB. Until the last step the
   object does not exist and nothing can read it.
4. The image header, or the MP4's description of its tracks
   (`apps/api/src/lib/mp4.ts`), gives the size and duration. An MP4 that is cut
   short, or has no video track, size or duration, is refused. The frames are not
   decoded, so a file with damaged frames is accepted.
5. With the campaign locked, the row and the audit entry are written, the object is
   completed and the transaction commits.

If the upload fails or is cut at any point, the parts are discarded and the same
`Idempotency-Key` can be used again. If completing or committing fails, the object
is deleted unless its row was saved. A process that dies halfway leaves unfinished
parts, which MinIO deletes after a day. If it dies between completing the object
and the commit, the object stays without a row, private, until the campaign is
deleted. Each attempt has its own address in storage, under a folder shared by the
request and its retries, so a retry never touches what the first one stored.

Any proxy in front of the API must accept a body slightly over 100 MB. The Caddy
service in `deploy/docker-compose.yml` sets no limit.

### Reading

`GET /api/campaigns/:id/assets/:assetId/file` checks `campaigns:read`, the edition
and the campaign on every request; there is no public or signed address. Objects
live under `campaigns/<campaign id>/`, a private prefix of the bucket. The answer
has the stored type with `nosniff`, a `sandbox` policy and
`Content-Disposition: attachment`: `<img>` and `<video>` show it, and opening its
address downloads it, so a file never runs as a page of the API's origin. One
`Range` is supported, for moving through a video.

### Archiving and deleting

A file that any version of a piece of its campaign uses, even an old one, cannot be
deleted: 409 `campaign_asset_in_use`. The version must render the same later, and
deliveries can point at it. Archiving is always possible and changes no version. A
file that no version uses is deleted for good, row and object, so a wrong or private
file can be taken back. If storage fails, the row stays and deleting can be retried.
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

- Choosing or excluding people by the state of their application also needs
  `applications:review`; without it the count answers 403
  `campaign_audience_application_forbidden`. Two counts of overlapping groups can
  differ in one person, so no range or minimum hides a decision from someone who
  compares them.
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
| `GET /api/campaigns/:id/audience/options` | `campaigns:read` | The forms and roles an audience can use, by id and name, and whether the person may choose by application (`canUseApplications`) |
| `POST /api/campaigns/:id/audience/count` | `campaigns:read`, and `applications:review` for a group by application | Ranges of recipients and of people left out, by reason. Writes nothing |
| `GET /api/campaigns/:id/pieces` | `campaigns:read` | One page of pieces, newest first, with `total` and no content. Same query as campaigns |
| `POST /api/campaigns/:id/pieces` | `campaigns:write` | 201 with the piece and its version 1 |
| `GET /api/campaigns/:id/pieces/:pieceId` | `campaigns:read` | The piece with its latest version |
| `GET /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:read` | One page of versions, newest first, with `total` and no content |
| `GET /api/campaigns/:id/pieces/:pieceId/versions/:number` | `campaigns:read` | One version with its content |
| `POST /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:write` | 201 with the piece and its new version, or 200 when nothing changed |
| `POST /api/campaigns/:id/pieces/:pieceId/archive` | `campaigns:write` | The archived piece |
| `POST /api/campaigns/:id/pieces/:pieceId/restore` | `campaigns:write` | The active piece |
| `GET /api/campaigns/:id/assets` | `campaigns:read` | One page of images and videos, newest first, with `total`. Same query as campaigns |
| `POST /api/campaigns/:id/assets` | `campaigns:write` | 201 with the uploaded asset |
| `GET /api/campaigns/:id/assets/:assetId` | `campaigns:read` | The asset's details |
| `GET /api/campaigns/:id/assets/:assetId/file` | `campaigns:read` | The file, or 206 with a range of it |
| `POST /api/campaigns/:id/assets/:assetId/archive` | `campaigns:write` | The archived asset |
| `POST /api/campaigns/:id/assets/:assetId/restore` | `campaigns:write` | The active asset |
| `DELETE /api/campaigns/:id/assets/:assetId` | `campaigns:write` | 204; the file is gone |

| Reason (`details.code`) | Status | When |
|---|---|---|
| `campaign_not_found` | 404 | The id does not exist, or belongs to another edition or to the other side of the review-account boundary |
| `campaign_archived` | 409 | Editing an archived campaign, or anything inside it |
| `campaign_piece_not_found` | 404 | The campaign has no such piece |
| `campaign_piece_version_not_found` | 404 | The piece has no version with that number |
| `campaign_piece_archived` | 409 | Saving a version of an archived piece |
| `campaign_piece_changed` | 409 | `basedOn` is not the latest version; `latestVersion` says which one is |
| `campaign_asset_not_found` | 404 | The campaign has no such asset |
| `campaign_asset_unsupported` | 400 | The bytes are not a PNG, JPEG, WebP or MP4 that can be read |
| `file_too_large` | 413 | Over the limit of its type; `maxMb` says which one applied |
| `campaign_asset_in_use` | 409 | Deleting an asset that a version of a piece uses |
| `campaign_audience_application_forbidden` | 403 | An audience has a group by application state and the person cannot read applications |
| `campaign_audience_group_unavailable` | 400 | An audience uses a form or role that cannot be used; `details` lists `applicationIds` and `roleIds` |

## Permissions (H8)

`campaigns:write` does not include `campaigns:read`; a role that edits
campaigns needs both. The seeded Event Director and Hacker Experience roles have
both. Neither capability approves or sends anything.

## Web

Programme → Campaigns (`/campaigns`) opens with `campaigns:read` and lists 50
campaigns a page, newest first, in two views: Active and Archived
(`?view=archived`). `/campaigns/:id` is the campaign's page: name and dates in
the side panel, the objective in the main column. Pieces, files and deliveries
go in that column, as sections under the objective or as views of the record.

`campaigns:write` adds New campaign, the edits in place, Archive and Restore.
Archiving runs at once with Undo. An archived campaign and a closed edition only
read. If someone archives a campaign while another person edits it, the save is
refused, the text stays in the editor and Restore appears so it can be saved.

There is no search: the API does not have one, and the web would only search the
page on screen. Changes made in another browser appear when the page is opened
again; campaigns send no realtime event.

## Concurrency and retries

Every change locks the campaign row, so two people editing different fields
both keep their change, and a simultaneous archive happens and is audited once.
All mutations accept an `Idempotency-Key`; a retried create returns the same
campaign.

Every change to a piece takes the same lock (`lockActiveCampaign`), so an archive
of the campaign and a save cannot cross, and one of two simultaneous saves wins.
Uploads, archives and deletions of assets take it too: a file cannot be deleted
while a version that uses it is being saved. An upload is stored once even if a
retry with the same key runs beside the first request.

## Audit (H53)

Entity `campaign`, actions `created`, `updated`, `archived` and `restored`, in
the same transaction as the change. An entry keeps the status and the names of
the changed fields, never the name or objective text: a campaign can announce
something that is not public yet. An edit that changes nothing writes nothing.

Entity `campaign_piece`, actions `created`, `version_saved`, `archived` and
`restored`. An entry keeps the campaign, the status and the version numbers, never
the name or the content, which the version history already has.

Entity `campaign_asset`, actions `uploaded`, `archived`, `restored` and `deleted`. An
entry keeps the campaign, the status, the kind and the size, never the file name.

## Closed editions

Closing an edition does not change its campaigns, pieces or assets: they keep their status and
stay readable with `campaigns:read`. `campaigns:write` is dropped, and the
shared guard and the table trigger refuse every write with `edition_closed`.
Reopening makes them editable again. Counting an audience is refused too, because
nothing can be sent for a closed edition.

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign. The versions they saved and the files they uploaded also stay, with a
null author.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, with
their pieces, versions and assets, because without an author they would look like real
ones. The campaign's whole storage prefix is emptied in the same step, with the
campaign locked; if storage fails, the removal waits and is retried.
