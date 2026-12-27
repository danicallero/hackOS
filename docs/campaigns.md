# Campaigns (#1420)

A campaign groups the communication work for one goal of an edition: posts,
videos, screens and email. The epic is #1420; it has no story of its own. The
audit follows H53 and account removal follows H54.

Module: `apps/api/src/modules/campaigns/`. Shared types and limits:
`packages/shared/src/campaigns.ts` and, for audiences, `campaign-audience.ts`. Tests:
`apps/api/test/campaigns/`. Web: `apps/web/src/app/(app)/campaigns/`.

## Shared model

| Concept | What it is | State |
|---|---|---|
| **Campaign** | Name, objective and status, in one edition. Channels are optional and independent: a campaign can be email only, posts only or any mix | **Exists** |
| **Piece** | Editable, versioned content for one template, with a variant per language. The format is chosen when it is rendered | **Exists** |
| **Asset** | An image or video, uploaded or generated from a piece, with its origin, size, duration and status. An uploaded one never needs a render | **Exists** |
| **Render** | A file asked for from one version of a piece, in one language, format and output, and the background job that makes it | **Exists** |
| **Delivery** | An explicit choice of exact files, and the versions they were made from, for one destination. It is approved before it can go out | **Exists**. An email also has its content, its audience, one [send](#sending-an-email) and a [schedule](#scheduling-an-email). A post has its [channel and its text](#social-post) |
| **Publication** | One attempt to publish a social delivery, now or at a time | **Exists** |

Rules every part follows:

- Generating, approving, scheduling and sending are different states of
  different records. None of them is a campaign status.
- A delivery pins exact versions and files. Rendering a piece again never changes
  a delivery, approved or not.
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
| `name` | Same rule as a campaign's name. It labels the piece for the team and is in no version, so renaming it saves none |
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
out. **Two things are not checked on save, but when a render is asked for:**

- that the names, lengths and template version are the ones the template takes;
- that each image id is an uploaded image of the same campaign. The id is only a
  number here: never read an asset by it without that check.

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
hackOS and `generated` for a [rendered piece](#render).

| Field | Rule |
|---|---|
| `kind`, `mimeType` | `image` (PNG, JPEG or WebP) or `video` (MP4), taken from the bytes |
| `sizeBytes` | Up to 5 MB for an image, the limit of every other upload, and up to 100 MB for a video (`CAMPAIGN_VIDEO_MAX_MB`) |
| `width`, `height` | In pixels, as the file is seen: a turned photo or phone video has them already swapped |
| `durationMs` | Videos only |
| `sha256` | Of the stored bytes, which never change. An image with [metadata](#metadata-h54) is cleaned before it is stored |
| `mayCarryLocation` | Only when an uploaded file may say where it was taken: see [metadata](#metadata-h54) |
| `fileName` | The original name without folders or special characters, with the extension of the real type. Internal, like the content: the audit does not keep it |
| `status` | `active` or `archived`. Archiving takes the file out of the active ones and nothing else |
| `madeFrom` | For a generated file, the piece, version, language and format of its render. It is read from the render, not stored, and is null for an uploaded one |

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
5. An image loses its [metadata](#metadata-h54) before it is stored.
6. With the campaign locked, the row and the audit entry are written, the object is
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

### Metadata (H54)

A photo can say where and when it was taken, and with which device. `withoutMetadata` in
`image-metadata.ts` removes EXIF, XMP, IPTC and comments once, when the image is uploaded. So the
stored file, the one a delivery pins, the one someone approves and the one an email shows are the
same bytes with the same `sha256`.

- An image without metadata is stored byte for byte.
- One with metadata is encoded again: a PNG without loss, a JPEG or WebP at quality 90. The turn
  of a phone photo becomes part of the pixels, and the color profile stays. Over 50 megapixels it
  is refused as unreadable.
- Images uploaded before this existed keep what they had. Videos are not changed, and an email
  cannot have one.

### Reading

`GET /api/campaigns/:id/assets/:assetId/file` checks `campaigns:read`, the edition
and the campaign on every request. The only public address is that of an
[image inside an approved email](#images). Objects
live under `campaigns/<campaign id>/`, a private prefix of the bucket. The answer
has the stored type with `nosniff`, a `sandbox` policy and
`Content-Disposition: attachment`: `<img>` and `<video>` show it, and opening its
address downloads it, so a file never runs as a page of the API's origin. One
`Range` is supported, for moving through a video.

Those elements cannot send `X-Edition`, so this route, and only this one, also takes the
edition as `?edition=`, with the same checks (`takesEditionInQuery` in
`apps/api/src/lib/edition.ts`).

### Downloading several

`GET /api/campaigns/:id/assets/files.zip?ids=7,9` sends up to 50 files and 500 MB in one ZIP
(`CAMPAIGN_DOWNLOAD_MAX_FILES`, `CAMPAIGN_DOWNLOAD_MAX_MB`; `asset-zip.ts`).

- **All or nothing.** The limits, the campaign, whether each file is still public and whether
  its object is stored are checked before the first byte. A refusal says which files are at
  fault in `details.assetIds`; none is ever left out in silence.
- **Little memory.** Files are read from storage one at a time and stored without
  compressing, because PNG, JPEG, WebP and MP4 already are.
- **Leaving stops it.** When the person cancels, storage is not read any more. If storage
  fails halfway the connection is cut, so the browser reports a failed download instead of
  saving half a ZIP.
- **Names.** Every file sits at the top of the ZIP under its own name; a repeated one gets a
  number, ignoring case because Windows and macOS do.

### Archiving and deleting

A file that any version of a piece of its campaign uses, even an old one, cannot be
deleted: 409 `campaign_asset_in_use`. The version must render the same later. A file
in a [delivery](#delivery) that is not canceled cannot be deleted either, uploaded or
rendered, and answers the same. Archiving is always possible and changes no version. Any
other file is deleted for good, row and object, so a wrong or private
file can be taken back. If storage fails, the row stays and deleting can be retried.

## Render

Table `campaign_renders` (migration `1053_campaign_renders.sql`). A row is one file asked
for from one version of a piece, in one language, format and output, and also the job that
makes it. `POST …/versions/:number/renders` writes the rows and answers 202; the `worker`
process makes them in the background (`render-worker.ts`) by calling the
[render worker](./campaign-render.md#render-worker), and the web follows them.

```text
queued --accepted by the render worker--> running --> succeeded, with its asset
   ^-- waits, or a try broke --------------/  \--> failed, with a reason
queued or running --cancel, archive, closed edition--> canceled
```

### Before it is queued

Every language, format and output of the request is checked together, and nothing is
queued unless all of it can be made. `campaign_render_invalid` lists each problem with its
language, its part (`language`, `field` or `image`), its name and its reason: `missing`,
`unknown`, `too_long`, `not_allowed`, `not_number`, `not_found`, `not_image`, `not_uploaded` (a rendered
file cannot be the image of another piece), `too_many_pixels` or `not_public`.

What each template takes comes from `packages/shared/src/campaign-templates.ts`, which the
renderer uses too, so the API needs neither Chrome nor the templates. A version saved for
another version of its template is refused with `campaign_template_changed`: drawing it
would silently give another image. Someone opens the piece, looks at it and saves it.

### Asking twice

Asking for a file that is queued or running returns the same render, whoever asks. So does
asking for one that is already made while its asset is active: the version never changes
and the template version is the same, so a new file would show the same thing and take
minutes of the only render worker. To make it again, for instance after new brand art,
archive or delete its asset first. A failed or canceled render is made again by asking.

### The worker

- **One worker per render.** It leases the row for 60 s with a token and renews it every
  2 s. Whatever it writes needs that token, so a cancel, a lost lease or a deleted campaign
  leave it without effect, and it hangs up, which kills the render on the other side.
- **Restarts.** A worker that stops hands its render back at once. One that dies loses it
  when the lease ends: if the render had started, that counts as a try.
- **What does not count as a try:** the render worker being busy, not ready, stopping or
  out of reach, or having another secret; something else answering at `RENDER_WORKER_URL` (a
  404, a redirect, a web page); and the file storage being out of reach. The render waits what
  `Retry-After` says, up to 5 minutes, or 30 s.
- **What does:** a cut connection, 30 s of silence, a 500 or a file whose size or SHA-256
  is not the announced one. After 30 s and 60 s it tries again; the third one fails it.
- **What fails it at once:** the render worker refusing the piece, a timeout, an image that is
  no longer stored, and a template with another version in the render worker, which happens
  while only one of the two images is deployed.
- **The file** goes to storage in parts and appears together with its row, as uploads do.
  Each try has its own key in the folder of its render. A worker that dies in between can leave
  one there without a row, so whoever takes the lost render empties the folder first. If the
  render was canceled in that same minute, the file goes when the campaign is deleted. The asset has `origin` `generated` and keeps the author.
  `made_with` keeps the brand files with their hashes and the engine version.
- **Turns.** The next render is of whoever was served longest ago, so a long list delays the
  others by one render each. A person can have 84 pending, two pieces in everything.

`error` holds a reason with its copy in the three languages: why it failed or was canceled,
or what a queued one is waiting for.

### Results and names (H60, H18)

A piece that tells a result, or who is in a team, is checked against what an anonymous
visitor can see (`public-results.ts`): when it is asked for, when its turn comes and each
time its file is downloaded.

- **Names always block.** `members` can only hold the names that people of the project with that
  name show in their public profile. Otherwise nothing is queued (`not_public`), and a file made
  before someone hid their name answers 409 `campaign_name_not_public` until it shows again.
- **A result does not.** The piece of a winner can be made and downloaded before the result is
  public, so it is ready for the moment it is. The render keeps `notPublicYet` with the file
  instead of `confirmedPublic`, looked up by the API: the request cannot say either.

A result counts as public when the project is a published winner, with that position if the
piece gives one and a prize that is part of the challenge's title. The answer is the same for a
winner nobody has announced and for a project that won nothing.

**Before a file leaves hackOS**, whoever sends or publishes it must call `unpublishedFactsOf`:
`member-names` stops it, and `winners` needs the person's explicit confirmation. If the file's
render or its template no longer exist it returns every fact, because nobody can tell what it
shows. Free text stays outside this check: see
[what a piece reveals](./campaign-render.md#what-a-piece-reveals).

### Progress

The `campaigns` scope of `/api/realtime/stream` sends `campaign.render.changed` with the
campaign and, for each render, its id, piece, status, progress, error and asset: never the
name or the text. Progress is sent at most every 2 s. `GET …/renders` has the same state for
a page that opens later or missed something.

### Turning it on

Off unless `RENDER_WORKER_URL` and `RENDER_SECRET` are set: asking answers 503
`campaign_render_not_configured` with the missing names, and what is queued waits. See
[`deploy/README.md`](../deploy/README.md#render-worker-optional-1420). On your computer, run
`pnpm --filter @hackos/render worker` and give the API its address and secret.

### Metadata (H54)

A photo can say where and when it was taken, and with which device. `withoutMetadata` in
`image-metadata.ts` removes EXIF, XMP, IPTC and comments once, when the image is uploaded. So the
stored file, the one a delivery pins, the one someone approves and the one a network or an email
gets are the same bytes with the same `sha256`, and nobody has to remember to clean it on the way
out.

- An image without metadata is stored byte for byte.
- One with metadata is encoded again: a PNG without loss, a JPEG or WebP at quality 90. The turn
  of a phone photo becomes part of the pixels, and the color profile stays. Over 50 megapixels it
  is refused as unreadable.
- A video is not changed. If its description has a place in one of the ways phones write it, the
  file is marked.

`mayCarryLocation` marks those videos and the images uploaded before this existed. A marked file
cannot go out in any delivery (`may_carry_location`): upload the photo again, or export the
video without its location. Another way of hiding a place in a video is not detected.

## Delivery

Tables `campaign_deliveries` and `campaign_delivery_items` (migration
`1054_campaign_deliveries.sql`). A delivery is what goes out to one destination: the same
post on two channels is two deliveries.

| Field | Rule |
|---|---|
| `kind` | `email` or `social`. It never changes |
| `name` | Same rule as a campaign's name. Internal: nobody outside sees it |
| `status` | `draft`, `approved` or `canceled` |
| `revision` | Starts at 1 and grows with every change of the name, the files, the email content, the audience, the post or the status |
| `approval` | Who approved it, when, and `unpublishedResult`: they confirmed it goes out with a result that was not public (H60). Null unless it is approved |
| `items` | Up to 20 files in order, without repeats. In a social delivery each one can have an `altText` |
| `email` | Only in an email: [what it says](#email-content) in each language |
| `audience` | Only in an email: [who it is for](#email-audience), or null while nobody chose |
| `send` | Null until its [send](#sending-an-email) starts, then its status and when it started |
| `scheduledSend` | The last time somebody [scheduled it](#scheduling-an-email) and what came of it, or null. Also in the list |
| `post` | Only in a social delivery: [what it says and where](#social-post) |

An item is a file of the campaign (`asset_id`) and, when it was rendered, the version of the
piece it was made from (`version_id`). The version comes from the file's render: a caller
chooses only the file, so nobody can say it was made from another one. A version is never
edited, the bytes of a file never change and a pinned file cannot be deleted. A new version
or a new render of the piece is another row, so the delivery stays as it was until someone
changes it.

```text
draft --approve--> approved
draft <--edit, withdraw the approval-- approved
draft or approved --cancel--> canceled
```

- **Editing** sends `basedOn`, the revision the edit started from. If it is not the current
  one, 409 `campaign_delivery_changed` and nothing is saved. A change to an approved
  delivery takes it back to draft and drops the approval in the same step. Sending what it
  already has changes nothing and keeps the approval.
- **Approving** sends the `revision` the approver has seen, with the same 409. An edit that
  arrives first is never approved unseen, and an edit that arrives later has to be made
  again over the approved one. So the approval always belongs to one exact content.
- **Canceling** is final. To use the files again, create another delivery.
- **The database refuses** any change to the name, the items, the email, the audience or the post of
  an approved delivery, and any way back from canceled, even with SQL. Only the author and the approver can be
  cleared (H54).

### Who approves

`campaigns:approve`, which by default only the Event Director has. Withdrawing an approval
needs it too. Editing or canceling needs `campaigns:write`: both can stop an approved
delivery, and neither can let one out.

Whoever created or edited a delivery can approve it. Small teams often have one person for
both, and the audit names everyone involved. Requiring someone else would be one more check
in `approveDelivery`, without changing the tables.

### What can go out

`problems` in the answer of one delivery lists what stops it now, whatever its status:

| Reason | When |
|---|---|
| `empty` | It has no files and, in a post, no text either. An email, no language |
| `file_archived`, `piece_archived` | The file, or the piece it was rendered from, is archived |
| `source_unknown` | A rendered file without the render that made it from the pinned version |
| `may_carry_location` | An uploaded file that may say where it was taken: see [metadata](#metadata-h54) |
| `name_not_public` | It shows a name its owner does not share now (H18): see [results and names](#results-and-names-h60-h18) |
| `result_not_public` | It tells a result that is not public now, and the approval does not say that it can (H60) |
| `unsupported_in_email` | An email has a video or a WebP image, which some mail clients do not show |
| `subject_missing`, `body_missing` | A language of the email was started and not finished; `language` says which one |
| `body_invalid` | The body has nothing to send, or is too long or complex. The preview says which |
| `image_not_attached` | The body shows an image that is not one of the files of the delivery |
| `image_without_alt` | The body has an image without a description: somebody who does not load images could not know what it says |
| `audience_missing` | An email that does not say who it is for |
| `audience_unavailable` | Its audience names a form or role that is gone |

A post has [more reasons](#what-a-network-refuses).

With any of them, approving answers 409 `campaign_delivery_not_ready` with the list. A
`result_not_public` alone answers 409 `campaign_result_not_public` instead, and approving with
`confirmUnpublishedResult` accepts it: a post can be approved and scheduled for the moment the
result is announced. That decision belongs to that approval. An edit asks for it again, and a
result that is hidden after a normal approval stops the delivery. The
approval is not enough later: **`lockDeliveryToSend(client, deliveryId, channels)`** in
`deliveries.ts` checks everything again and is the only way for a delivery to go out. It
refuses an archived campaign, a closed edition, a delivery that is not approved, was already
sent or waits for its [schedule](#scheduling-an-email) and any problem of the table, and returns the delivery with its files. Rules for its callers:

- Call it right before sending, in the transaction that records the send. It keeps the
  campaign locked, so until that transaction ends nobody can edit, withdraw, cancel or
  archive. Commit before calling a provider.
- A worker calls it in the delivery's edition (`runWithRequestContext`), like the render
  worker: another edition's delivery is not found.
- For a post, `channels` is what `channelsNow()` (`social/channels.ts`) answered before the
  transaction. An email leaves it out.
- It does not say who may send. A route checks its capability and `lockActiveCampaign`
  first, and a worker leaves out campaigns of review accounts.

What nobody can check is what an uploaded file shows, or free text: that is what the person
who approves looks at.

### Email content

Table `campaign_delivery_emails` (migration `1055_campaign_delivery_emails.sql`), one row per
language. It is saved with the rest of the delivery, in the same `PATCH`: `email` has the
languages to change, each with its whole content, or null to remove it. So an image and the
text that shows it are saved together, in one revision.

| Field | Rule |
|---|---|
| `subject` | One line of up to 150 characters. Also the title inside the email |
| `preheader` | One line of up to 200, or null for the start of the text |
| `format`, `body` | `markdown` (20,000 characters) or `html` (100,000), stored as written. See [Markdown and HTML for campaign mail](./notifications.md#markdown-and-html-for-campaign-mail-h52-1420) |

The API and the database refuse line breaks in the subject and the preheader: the subject is a
header of the message, and a line break could add another one. A draft can be saved half
written; `problems` says what is missing.

**Languages.** One whole language is enough to approve, as in an announcement (H50), and a
language that was started has to be finished. A person gets the whole email, footer included,
in their language if it exists, or else in the first one of English, Spanish and Galician.
Nobody is left out, and no email mixes languages. `campaignEmailLanguage` in
`packages/shared/src/campaigns.ts` decides it for the API and the web. A piece does not fall
back like this: each of its files is chosen one by one.

**Preview.** `POST …/deliveries/:deliveryId/email-preview` returns the subject, the page, the
plain text and the warnings, from what is saved or from `content` and `items` not saved yet. It
is made by `emailFor`, which is also what the sender uses. The page has no scripts, forms or
frames, but show it only in a sandboxed frame. Reading a hostile body can take a second, so a
person can ask for 30 a minute, and save content 30 times a minute. In a closed edition it
answers `edition_closed`, like every other `POST`.

#### Images

A body names an image as `asset:<id>`: `![Poster](asset:12)` or `<img src="asset:12" alt="Poster">`.
It has to be one of the delivery's files, so it is pinned and cannot be deleted. Any other
address is left out with a warning and stops the approval, and so does an image without a
description. An email never loads anything that somebody else controls and never loses an image
without notice.

Campaign files are private and a mail client has no session, so in the email each reference
becomes `/api/public/campaign-images/<delivery>.<file>.<signature>`. The signature only names the
image. On every request the API also checks that:

- the delivery is an email, is approved and has that file now;
- everything a rendered file shows is public now (H18, H60), except a result whose approval
  says that it can go out before.

Anything else answers the same 404, so the address never tells whether a hidden result exists.
The answer is never cached and does not carry the file's name. The address is the same for all
recipients, so it cannot say who opened the email.

People open an email long after it was sent. Archiving the file or the campaign, or closing the
edition, does not take its images away. Withdrawing the approval, editing or canceling does. An
image that a mail service has already copied, as Gmail does, cannot be taken back. Changing
`BETTER_AUTH_SECRET` breaks the images of the emails already sent.

The files have no metadata of the camera: see [metadata](#metadata-h54).

#### For whoever sends it

`emailFor(delivery, language, person)` in `email-render.ts` returns `{ language, subject, html, text }`
ready to send. The text already has the footer: do not add it again.

- `delivery` is what `lockDeliveryToSend` returned. `emailFor` does not check that it may go out.
- `person` is all that changes between two people: `greeting`, a line such as "Hi Noa,", and
  `unsubscribeUrl`, only for promotional email (H51). Both are optional.

#### Test send

`POST …/deliveries/:deliveryId/email-test` with `{ to, languages }` queues the saved email for
a few people of the team, to see it in a real inbox. It is not a send: it writes nothing in
the delivery, so its status, revision and approval stay as they were, and it works in a draft.
It needs `campaigns:write`.

**Who receives it.** `to` has one to five addresses. Each one has to be the verified address
of an active account that can read or edit campaigns in this edition, the caller's own
included: people who can already see the draft in hackOS. So a test neither shows it to
anyone new nor mails strangers in the organization's name. If one address does not qualify,
nothing is queued, and `details.refused` gives the positions in `to` with the same reason for
all, whether the account exists or not. Positions, because the answer is stored for its
`Idempotency-Key`. `findTestReaders` in `email-test-readers.ts` has the rule.

**What it has.** One message per person and language, made by `emailFor`, with three
differences from the real one:

- The subject starts with a mark, such as "[Test]", in the language of the email.
- The images go inside the message (`cid:`), only the ones that language shows and up to 10 MB
  together. The public address of a draft's images still answers 404.
- It has no greeting and no unsubscribe link: a link that works would change the real
  preference of whoever tests it.

`languages` has to be written in the email: nothing falls back to another one.

**What stops it.** Only having nothing to send, or showing what nobody may see now. In the
languages that were asked for: `empty`, `body_missing` and `body_invalid`, and `name_not_public`
and `source_unknown` in an image they show (H18). The rest of `problems` does not, a result that
is not public yet included: seeing them is what a test is for, and only the team gets it. A canceled delivery, an archived campaign and a closed edition
stop it too.

**How it leaves.** Each message is a row of the outbox, `campaign.test`, with the delivery and
the language but no text and no address. The dispatcher reads the delivery when the row leaves and
checks everything again, the recipient included. So a save made in between is what arrives, and a
name hidden in between does not: that row ends as `superseded`. A failure of the relay or of
storage is tried again like any other mail. These rows have a queue of their own,
`notifications-email-tests`: with their images inside, a few of them can hold the relay for
minutes, and account and queue messages do not wait behind them.

**Limits.** 10 requests an hour per person, where refused ones count, and 30 an hour per
campaign. Like every limit of the API, they let requests through while Valkey is down.

### Social post

Table `campaign_delivery_posts` (migration `1060_campaign_delivery_posts.sql`), one row per
delivery. A delivery goes to one channel, so a post on two networks is two deliveries: one can be
out while the other failed, and each one is approved, scheduled and retried alone.

| Field | Rule |
|---|---|
| `channel` | The provider's id, chosen from `GET /api/campaigns/channels`, with its network and its name as they were then |
| `placement` | `feed`, `story` or `reel` |
| `language` | Of the text and the alternative texts. A post has one: another language is another delivery |
| `text` | Up to 3,000 characters. Can be blank |

The files are the delivery's `items`, all of them and in their order. `altText` is part of the
item: up to 1,000 characters, which is what the strictest network takes. It is not required.

It is saved in the same `PATCH` as the rest: `post` has the whole post, with `channelId`, and
`items` the whole list with its `altText`. Any change raises the revision and drops the approval.
An email answers 400 `campaign_delivery_not_social`.

**The channel.** Choosing one asks the provider: 400 `campaign_channel_unknown` if it is not there,
503 if the provider does not answer. After that the text can be changed without the provider.
Reading, editing and approving look at the list of channels, which is kept for a minute and always
asked for before the transaction. If the provider does not answer, or is no longer set up, the
channel is not checked and the approval goes ahead: the approval is about the content, and
`publish` asks for the account again right before each post.

#### What a network refuses

`packages/shared/src/campaign-networks.ts` has every limit, with its source next to it, and
`campaignPostProblems`, which the API and the web share. The reasons, in `problems`:

| Reason | When |
|---|---|
| `channel_not_chosen` | It has no post yet |
| `channel_missing`, `channel_disconnected` | The provider no longer has the channel / someone has to connect it again |
| `placement_not_supported` | A story or a reel outside Instagram |
| `text_too_long`, `text_not_shown` | Over the limit of the network / text in a story, which shows none |
| `file_missing`, `too_many_files` | Instagram without files / more than 20, or more than one in a story or a reel |
| `video_not_alone`, `video_needs_reel`, `reel_needs_video` | A video with other files on LinkedIn or X / a lone video in an Instagram feed / an image as a reel |
| `type_not_supported` | WebP on Instagram or LinkedIn. It is refused and not converted: what goes out is the file that was approved |
| `file_too_heavy`, `dimensions_not_supported`, `proportions_not_supported`, `duration_not_supported` | The size in bytes or pixels, the shape or the length of a file |
| `alt_text_not_supported` | On a video, or in a story, where nobody would get it |

X counts in its own way: a link is 23, an emoji 2 and most of the rest 1. `campaignTextLength`
does the same, and never says less than X. An account with X Premium could write more; the limit
here is always 280. Hashtags, mentions and links are not checked.

Review accounts see no channels, so they cannot choose one. A post in one of their campaigns, however
it got there, has `channel_missing` and never goes out (H54).

### What happens to it

| Event | Effect |
|---|---|
| The piece gets a version or a render | None |
| The piece or the file is archived | It keeps its status and shows the problem; it cannot be approved or go out until the piece or file is restored, or the delivery edited |
| Someone deletes a pinned file | 409 `campaign_asset_in_use`. A canceled delivery does not hold its files, so that a wrong or private one can be taken back: it loses that item |
| The campaign is archived | It keeps its status, is read-only and cannot go out until the campaign is restored |
| The edition closes | The same, with `edition_closed`. Not even a superadmin can approve or send there |
| The author or the approver removes their account | It keeps its status and the date of the approval, without the name. Their audit entries go too, so nobody can tell who approved it (H54) |
| A review account is removed | It is deleted with the campaign |

### Publication

Table `campaign_publications` (migration `1061_campaign_publications.sql`), one row per attempt. The
states, the errors and the rules against duplicates are the
[contract of the social provider](./campaigns/social-provider.md#contract); this is how hackOS
applies them. Whoever has `campaigns:send` publishes an approved social delivery at once or at a
time. Either way the API only saves a row, and a worker publishes it: `publication-worker.ts`.

| Field | Rule |
|---|---|
| `revision` | The approved one the person has seen |
| `schedule` | `at`, an instant with its offset, and `timeZone`, an IANA name. Null to publish at once. Both come back, so the time can be shown on the clock the person chose. A local time without an offset is refused, because it can happen twice or never when the clocks change; `wallClockToInstant` in `event-time.ts` is what turns one into an instant |
| `status` | `scheduled`, `publishing`, `accepted`, `published`, `failed`, `unknown` or `canceled` |
| `error`, `providerReason` | Why it failed or was canceled, or what a scheduled one waits for / the provider's words, which never reach the logs or the audit |
| `content` | Exactly what was sent: channel, placement, language, text, and each file with its alternative text and `sha256` |
| `providerPostId`, `url` | The external references |
| `risk` | Only in `unknown`: what publishing it again may cause |

**At most one post per delivery.** A unique index allows one publication per delivery that is not
`failed` or `canceled`. Asking for it, rescheduling, canceling and starting lock the campaign, so one
wins and the others see the result. Each attempt has a random key and its exact content saved
before the first call; every retry repeats both, and triggers refuse to change them or to send again
what the provider already has. Only a person, after a `failed` one, creates another key.

**While it is alive, the delivery is fixed.** Editing it, withdrawing the approval and canceling it
answer 409 `campaign_delivery_scheduled` until the schedule is canceled, and
`campaign_delivery_sent` from the moment it starts. Its files cannot be deleted either. After
`failed` the delivery can change again. After `published` it never can, unless the provider
corrects the result to a failure, which it can do.

**Checked twice more.** Before uploading the files, and again right before the call, the worker runs
`lockDeliveryToSend` with the channels of that moment and compares the revision. A refusal ends it as
`failed` with its reason, and nothing is sent.

**Whoever chose the time still answers for it.** Both checks also need the person who asked for the
publication, or the last one who rescheduled it, to have `campaigns:send`. If they lost it or closed
their account, it ends as `failed` with `campaign_publication_unauthorized`.

**Somebody hears about it.** Everyone who can publish is told, in category `campaigns`:

| Notice | When |
|---|---|
| `campaign.postNotPublished` | It ends as `failed`, whatever the reason, which the notice says. Also if the provider corrects a published one |
| `campaign.postInDoubt` | It is still `unknown` 5 minutes after it was sent, once. The first looks settle most doubts |

Any of them can publish it again.

**Late posts.** A post that has not been sent 15 minutes after its time
(`CAMPAIGN_PUBLICATION_WINDOW_MINUTES`), because the worker, the provider or the configuration were
down, ends as `failed` with `campaign_publication_missed`. An announcement hours late can be worse than
none ("starts in 10 minutes"), and 15 minutes cover a deploy or a short outage. The same window limits the
automatic retries of a post in doubt.

**In doubt.** After a timeout, or if the worker died after calling, the worker searches for the post.
It repeats the same request only if a minute has passed, the search says that it is not there, the
window is open and every check still passes; the provider answers a repeated key with the post it
has. Otherwise it stays `unknown`. A person looks at the network and says `published`, or
`not_published` repeating the `risk` in `acceptedRisk`:

| `risk` | What can happen if it is published again |
|---|---|
| `may_be_published` | Nobody knows if it got there: it may be out already |
| `held_by_provider` | The provider has it and can still publish it by itself, for example when the account is connected again. Remove it there first |

hackOS looks after 1, 5 and 15 minutes and then every hour: for 24 hours at a published post,
because the provider can correct it, and for 8 days at one without a result. From then on it
only waits for a person.

**Webhook.** `POST /api/campaigns/channels/webhook` only makes the next look come sooner. The signature
is checked over the raw body, an event is used once, and nothing in it is believed or saved. It never reopens what a person said it is `published`. Without
it, everything reaches the same state later.

| Around it | Effect |
|---|---|
| The campaign is archived | What is `scheduled` is canceled with `campaign_archived`, and restoring the campaign does not bring it back. What was sent goes on |
| The edition closes | The same, with `edition_closed`. The result of what was already sent is still saved, but nothing is sent again |
| The channel is disconnected at its time | `failed`: someone connects it and publishes it again |
| Whoever scheduled it removes the account, or loses the permission | `failed` with `campaign_publication_unauthorized` at its time, and whoever can publish is told. The name is cleared (H54) |
| Review accounts | They have no channels, so nothing in their campaigns goes out. The worker checks it again |

### Once it goes out

`status` is only about the approval. A sent delivery is still `approved`, and its
[send](#sending-an-email), its [schedule](#scheduling-an-email) and its
[publications](#publication) are rows of other tables that point at it, with states of their own.
`assertNotGoingOut` in `delivery-errors.ts` refuses to edit or cancel what is scheduled or went out.
`changeDelivery` calls it, and is the one place that every change goes through.

## Email audience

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
| `attendance` | `participant`, `mentor`, `sponsor` or `staff`. A person has one kind: someone who takes part and also mentors is a participant | View `event_attendance_kinds` |
| `application` | People whose answer to one of `applicationIds` is in one of `statuses` | `application_responses`, with the states the applicant sees |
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
- Everything is read in the campaign's edition.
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
| `address_bounced` | A campaign email to that address [bounced for good](#what-the-mail-service-reports) |
| `no_consent` | They have not agreed to promotional email, or took it back (H51) |
| `duplicate_address` | Another account in the audience has the same address |

### Consent (H51)

Every campaign email counts as promotional, so it reaches only people who turned
[promotional email](./notifications.md#promotional-email-needs-consent-h51-1420) on.
There is no switch to call one "informative" and skip it: what everybody has to know
is an announcement (H50). The rule is one expression, `leftOutSql` in `audience.ts`,
which the count, the recipients and the last check before each message share.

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
- People chosen by hand are never in the numbers, even when they are more than five: four who
  agreed to promotional email and a fifth would tell whether the fifth did.
- It is limited to 30 requests per minute and person.

The recipients of a send are exact and do take small groups into account. So exact
numbers, which can tell what one person chose, need `campaigns:send`. The clearest case is an
audience of one person chosen by hand: the review shows them, or shows nobody and `no_consent`, so
whoever can send learns whether they agreed to promotional email. It is accepted because hiding it
would mean confirming a send without knowing who gets it, and every page opened is audited.

### Recipients for a send

`campaignAudienceRecipients(client, campaignId, audience, batchSize)` in
`audience.ts` runs inside the caller's transaction and yields batches of
`{ userId, email, language }` ordered by account id. They come from one cursor,
so every batch sees the same moment. It works without a request: the edition and
the review-account side come from the campaign.

With 8,000 accounts and two editions, a count takes about 60 to 90 ms and
reading all the recipients about the same, so no index was added.

## Sending an email

Migration `1057_campaign_sends.sql`. A delivery is sent once at most: `campaign_sends` has one
row per delivery, with the `revision` that goes out, and `campaign_send_recipients` one per
person. To send the same thing again, create another delivery.

```text
GET  …/recipients   who would receive it now, and the exact number
POST …/send         { revision, recipients }   freezes them and queues one message each
GET  …/send         how it is going
POST …/send/stop    nobody who still waits gets it
```

### Starting

1. **Look.** `GET …/recipients` gives the names and languages in pages, the exact `total` and how
   many people are left out and why. Never an address, and never who has not given consent.
   Every page somebody opens is audited.
2. **Confirm.** `POST …/send` brings the `revision` and the number of `recipients` the person
   saw. If either is not the current one nothing starts: 409 `campaign_delivery_changed`, or
   409 `campaign_send_recipients_changed` with the number of now.
3. **Freeze.** `startSend` in `sends.ts` calls `lockDeliveryToSend` and, in the same
   transaction, writes the send, its recipients and one outbox row for each, in batches of 500.
   All of it is saved or none, so no send is ever half started. Somebody who joins the audience
   later does not receive it.

Two people who press at once, a double click or a retry end in one send: the campaign's lock
puts them in line, the second one gets 409 `campaign_delivery_sent`, and the unique `delivery_id`
is the last guard. With 8,000 recipients the whole step takes about 2.5 seconds, and that is how long
the campaign stays locked.

### Each message

The outbox row (`campaign.email`, category `promotional`) has the id of the send: no text and no
address. `send-sender.ts` does the rest when its turn comes:

1. It stops the whole send if the edition closed or a file shows something that is not public any
   more (H18, H60), except a result whose approval says that it can go out.
2. With the account and the recipient locked, it asks again what the audience asked: active account,
   verified address, consent, the right side of the review-account boundary. If not, the
   person becomes `left_out` with the reason.
3. It marks the person as `sending`, commits and only then contacts the relay.

It uses the address and the language the account has at that moment, and adds the unsubscribe link
and the [one-click headers](./notifications.md#promotional-email-needs-consent-h51-1420). There is no
greeting.

**At most once.** The rest of the outbox prefers to repeat a message over losing it. Here it is the
other way round. If the relay took the message and never answered, or the worker died while it was
sending, nobody can know whether it left: the person becomes `unconfirmed` and is not tried again.
Only the attempt that marked the person as `sending` can take that mark back: one that breaks before
its turn leaves it, and the next one closes it as `unconfirmed`.
A clear refusal, or a relay that cannot be reached, is tried for about a day, each time further apart
up to every 30 minutes. Other mail gives up after an hour.

**Pace.** Campaign rows have their own queue (`notifications-promotional`) and leave at
`CAMPAIGN_EMAIL_PER_MINUTE`, 300 by default for all the workers together. The queue of account and
event mail does not read them, so a verification never waits behind a campaign.
At that pace, 8,000 messages take about 27 minutes. If Valkey is down there is no pace, but no
worker runs without it either.

### Stopping

Stopping turns everyone who waits into `left_out`, `stopped`. A message the relay already has, or
that is leaving at that moment, cannot be taken back, but if it fails it is not tried again. A stopped send does not go on or start again.

| `stopReason` | Who stops it |
|---|---|
| `requested` | Someone with `campaigns:send` |
| `campaign_archived` | Archiving the campaign. Restoring it does not bring the send back |
| `edition_closed` | hackOS, when the next message would leave |
| `not_public` | hackOS, for the same reason: a name was hidden, or a result nobody confirmed when approving |

Taking away the consent, the role or the form of somebody frozen does not stop anything: consent
is asked again for each person, and the groups are not.

### What the numbers mean

| Count | Meaning |
|---|---|
| `waiting` | Their message has not left |
| `accepted` | The mail service took it. It does not say that it arrived: that is in [`results`](#what-the-mail-service-reports) |
| `unconfirmed` | The mail service may have it. It is not sent again. A report about it proves that it had it and moves the person to `accepted` |
| `failed` | It was refused, or every attempt failed |
| `leftOut` | People of the audience who receive nothing, by reason: from the start (only the number is kept) and on the way |

`status` is `sending`, `stopped` or `finished`, which means that nobody waits. The delivery shows only
the status and the date to whoever has `campaigns:read`.

### What the mail service reports

Migration `1059_campaign_delivery_results.sql`. With Amazon SES and
[its events turned on](./email-ses.md#9-resultados-de-las-campañas), `results` in `GET …/send` says what
happened to the accepted messages:

| Count | Meaning |
|---|---|
| `delivered` | The recipient's mail server took it. It can still be in the spam folder |
| `bouncedTemporary` | SES stopped trying: a full mailbox, a server that does not answer |
| `bouncedPermanent` | The address does not work, or SES has it in its suppression list |
| `rejected` | SES took it and then refused to deliver it, because it found a virus |
| `complained` | The person marked it as spam |
| `unreported` | SES will report on it and has not said anything yet |

- **`null` is not zero.** It means that there is no evidence: another mail service, or events that were off
  when the message left. Turning them on later does not change it.
- **Each person counts once**, with the most serious thing, in the order of the table. Whoever got the email and then
  complained is only in `complained`. A result never goes back, however the reports are repeated or
  ordered.
- **A complaint** takes back the person's [consent](./notifications.md#promotional-email-needs-consent-h51-1420).
  **A permanent bounce** stops campaign email to that address, in any account, until the person changes it. If
  they changed it before the bounce arrived, nothing happens to the new one.
- **Only counts.** Who bounced or complained is not shown: the send does not need it, and it is theirs to know.
- **No opens or clicks.** Knowing them means following what each person does with an email.

`POST /api/campaigns/email-events` receives the events, with no session: `sns-message.ts` checks the topic and the
signature, and only downloads a certificate from the address of SNS in the region of the topic. `mail-report.ts`
reads the event and `delivery-results.ts` applies it. A message is recognized by the id SES gave it
(`provider_message_id`), or by a random key that travels with it (`message_key`) while that id is not saved. So
an event that arrives first, or one about somebody `unconfirmed`, is not lost. SES sends the events of every
email there; the ones that are not of a campaign are ignored.

The events can arrive days later. They count in a closed edition too, because they change no content, and in
the campaigns of review accounts, which only reach review accounts.

### Who else can start it

`startSend(client, deliveryId, { actorId, revision, accepts, source })` is the only way to start a
send, by hand or by a schedule. It needs the caller's transaction and the delivery's edition
(`runWithRequestContext`). `accepts` gets the number of people it would reach and says whether that
is fine. It throws the errors of the route, and throwing undoes everything.

### What is kept about each person

Only the account id, what happened with their message and its id in the mail service; never the name, the
address, the event or what they read. The rows live as long as the campaign, because without them nobody can answer "did you write to
me?". When the account is removed the ids are cleared, in closed editions too, and the row stays only
as a number: a report that arrives later is ignored. The outbox rows of that person are deleted.

## Scheduling an email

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
| `started` | Its [send](#sending-an-email) started. How that goes is in `send`, and stopping it is the only thing left |
| `failed` | It did not start, and `error` says why. The delivery is free again |
| `canceled` | Somebody canceled it, or archived the campaign (`error` is `campaign_archived`). Restoring does not bring it back |

### The time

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

### When its time comes

The queue `campaign-scheduled-sends` looks every 5 seconds, in all the editions. For each one
that is due it checks everything again and calls `startSend`:

1. The edition is open, and whoever scheduled it still has an active account with
   `campaigns:send`. Otherwise `edition_closed` or `campaign_schedule_unauthorized`.
2. It is at most 15 minutes late. After that nobody knows whether it still makes sense, so it
   fails with `campaign_schedule_missed` and a person decides.
3. `startSend` checks what it checks by hand: campaign, approval, revision and problems.
4. The audience is **the one of that moment**, not the one of when it was scheduled: people join and
   leave, and the consent of each one is what counts. The confirmed number is only there to notice
   a surprise. It fails with `campaign_send_recipients_changed` if there is nobody, or if the number
   differs from the confirmed one by more than half of it **and** by more than 5 people. With 100
   confirmed, it goes out to anything from 50 to 150; with 4, to anything from 1 to 9.

A schedule does not wait for its time to fail when the edition closes or the account behind it is
removed: it ends within seconds, so reopening the edition does not send anything by surprise.

**A failure is final.** It is not tried again: the person who scheduled it gets a notice (category
`campaigns`, template `campaign.scheduleFailed`) that says the reason, or everyone with `campaigns:send` if that person
cannot send any more. Only an unexpected error, such as a lost database connection, is tried
again on the next tick, until the 15 minutes end.

### One start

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

### Who answers for it

Scheduling and rescheduling need `campaigns:send`, the current number of `recipients` and a delivery
that could go out right now. Whoever reschedules it answers for it from then on. Anyone with
`campaigns:send` can cancel it.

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
| `GET /api/campaigns/:id/pieces` | `campaigns:read` | One page of pieces, newest first, with `total` and no content. Same query as campaigns |
| `POST /api/campaigns/:id/pieces` | `campaigns:write` | 201 with the piece and its version 1 |
| `GET /api/campaigns/:id/pieces/:pieceId` | `campaigns:read` | The piece with its latest version |
| `PATCH /api/campaigns/:id/pieces/:pieceId` | `campaigns:write` | The renamed piece, with the same versions |
| `GET /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:read` | One page of versions, newest first, with `total` and no content |
| `GET /api/campaigns/:id/pieces/:pieceId/versions/:number` | `campaigns:read` | One version with its content |
| `POST /api/campaigns/:id/pieces/:pieceId/versions` | `campaigns:write` | 201 with the piece and its new version, or 200 when nothing changed |
| `POST /api/campaigns/:id/pieces/:pieceId/archive` | `campaigns:write` | The archived piece |
| `POST /api/campaigns/:id/pieces/:pieceId/restore` | `campaigns:write` | The active piece |
| `GET /api/campaigns/:id/assets` | `campaigns:read` | One page of images and videos, newest first, with `total`. Same query as campaigns, plus `origin`, `kind` and `q`, which looks in the file name and the piece name |
| `POST /api/campaigns/:id/assets` | `campaigns:write` | 201 with the uploaded asset |
| `GET /api/campaigns/:id/assets/:assetId` | `campaigns:read` | The asset's details |
| `GET /api/campaigns/:id/assets/:assetId/file` | `campaigns:read` | The file, or 206 with a range of it. `edition` replaces the `X-Edition` header |
| `GET /api/campaigns/:id/assets/files.zip` | `campaigns:read` | A ZIP with the files in `ids` |
| `POST /api/campaigns/:id/assets/:assetId/archive` | `campaigns:write` | The archived asset |
| `POST /api/campaigns/:id/assets/:assetId/restore` | `campaigns:write` | The active asset |
| `DELETE /api/campaigns/:id/assets/:assetId` | `campaigns:write` | 204; the file is gone |
| `POST /api/campaigns/:id/pieces/:pieceId/versions/:number/renders` | `campaigns:render` | 202 with a render per language, format and output |
| `GET /api/campaigns/:id/renders` | `campaigns:read` | One page of renders, newest first, with `total`. Also filters by `pieceId` and `status` |
| `GET /api/campaigns/:id/renders/:renderId` | `campaigns:read` | One render |
| `POST /api/campaigns/:id/renders/:renderId/cancel` | `campaigns:render` | The canceled render |
| `GET /api/campaigns/:id/deliveries` | `campaigns:read` | One page of deliveries, newest first, with `total` and no files. Filters by `status`, `kind` and `scheduled` |
| `POST /api/campaigns/:id/deliveries` | `campaigns:write` | 201 with the draft |
| `GET /api/campaigns/:id/deliveries/:deliveryId` | `campaigns:read` | The delivery with its files and problems |
| `PATCH /api/campaigns/:id/deliveries/:deliveryId` | `campaigns:write` | The delivery, back in draft if anything changed |
| `POST /api/campaigns/:id/deliveries/:deliveryId/approve` | `campaigns:approve` | The approved delivery |
| `POST /api/campaigns/:id/deliveries/:deliveryId/withdraw-approval` | `campaigns:approve` | The draft |
| `POST /api/campaigns/:id/deliveries/:deliveryId/cancel` | `campaigns:write` | The canceled delivery |
| `POST /api/campaigns/:id/deliveries/:deliveryId/email-preview` | `campaigns:read` | What a person who reads `language` would receive. Saves nothing |
| `POST /api/campaigns/:id/deliveries/:deliveryId/email-test` | `campaigns:write` | 202 with how many messages were queued |
| `GET /api/campaigns/:id/deliveries/:deliveryId/recipients` | `campaigns:send` | One page of who would receive the email, the exact `total` and who is left out, by reason |
| `POST /api/campaigns/:id/deliveries/:deliveryId/send` | `campaigns:send` | 202 with the send |
| `GET /api/campaigns/:id/deliveries/:deliveryId/send` | `campaigns:send` | The send with its counts |
| `POST /api/campaigns/:id/deliveries/:deliveryId/send/stop` | `campaigns:send` | The stopped send |
| `POST /api/campaigns/:id/deliveries/:deliveryId/scheduled-sends` | `campaigns:send` | 201 with the scheduled send |
| `POST /api/campaigns/:id/deliveries/:deliveryId/scheduled-sends/:scheduledSendId/reschedule` | `campaigns:send` | The scheduled send with its new time |
| `POST /api/campaigns/:id/deliveries/:deliveryId/scheduled-sends/:scheduledSendId/cancel` | `campaigns:send` | The canceled one |
| `POST /api/campaigns/email-events` | None, the signature of Amazon SNS | 202, whether or not the event was of a campaign |
| `GET /api/public/campaign-images/:token` | None, a signed address | An image of an approved email |
| `GET /api/campaigns/:id/audience/options` | `campaigns:read` | The forms and roles an audience can use, by id and name, and whether the person may choose by application (`canUseApplications`) |
| `POST /api/campaigns/:id/audience/count` | `campaigns:read`, and `applications:review` for a group by application | Ranges of recipients and of people left out, by reason. Writes nothing |
| `POST /api/campaigns/:id/deliveries/:deliveryId/publications` | `campaigns:send` | 202 with the publication, `scheduled`. `revision` and an optional `schedule` |
| `GET /api/campaigns/:id/deliveries/:deliveryId/publications` | `campaigns:read` | One page of attempts, newest first, with `total`. The last one also comes with the delivery |
| `POST …/publications/:publicationId/reschedule` | `campaigns:send` | The publication with another `schedule`, or null for now. `author` becomes whoever moved it |
| `POST …/publications/:publicationId/cancel` | `campaigns:send` | The canceled publication |
| `POST …/publications/:publicationId/resolve` | `campaigns:send` | The publication in doubt, `published` or `failed` |
| `POST /api/campaigns/channels/webhook` | The provider's signature | 202 |

| Reason (`details.code`) | Status | When |
|---|---|---|
| `campaign_not_found` | 404 | The id does not exist, or belongs to another edition or to the other side of the review-account boundary |
| `campaign_archived` | 409 | Editing an archived campaign, or anything inside it |
| `campaign_piece_not_found` | 404 | The campaign has no such piece |
| `campaign_piece_version_not_found` | 404 | The piece has no version with that number |
| `campaign_piece_archived` | 409 | Renaming an archived piece or saving a version of it |
| `campaign_piece_changed` | 409 | `basedOn` is not the latest version; `latestVersion` says which one is |
| `campaign_asset_not_found` | 404 | The campaign has no such asset, or the address of an email image does not work now |
| `campaign_asset_unsupported` | 400 | The bytes are not a PNG, JPEG, WebP or MP4 that can be read |
| `file_too_large` | 413 | Over the limit of its type; `maxMb` says which one applied |
| `campaign_asset_in_use` | 409 | Deleting an asset that a version of a piece, or a delivery that is not canceled, uses |
| `campaign_download_limit` | 400 | A ZIP of more than 50 files or 500 MB; `maxFiles` and `maxMb` |
| `campaign_render_not_configured` | 503 | There is no render worker; `missing` names the variables |
| `campaign_render_invalid` | 400 | The version cannot be drawn; `problems` says why |
| `campaign_template_unknown` | 400 | The piece's template does not exist |
| `campaign_template_changed` | 409 | The template has another version since the piece was saved; `currentVersion` |
| `campaign_render_limit` | 409 | The person already has 84 renders pending |
| `campaign_render_not_found` | 404 | The campaign has no such render |
| `campaign_render_finished` | 409 | Canceling a render that succeeded or failed |
| `campaign_name_not_public` | 409 | Downloading a file that shows a name its owner does not share now |
| `campaign_result_not_public` | 409 | Approving a delivery that tells a result not public yet without `confirmUnpublishedResult` |
| `campaign_delivery_not_found` | 404 | The campaign has no such delivery |
| `campaign_delivery_changed` | 409 | Editing or approving a revision that is not the current one; `revision` says which one is |
| `campaign_delivery_canceled` | 409 | Editing, approving or withdrawing the approval of a canceled delivery |
| `campaign_delivery_not_ready` | 409 | Approving or sending a delivery with `problems` |
| `campaign_delivery_not_social` | 400 | Saving a post or an alternative text in an email |
| `campaign_channel_unknown` | 400 | Choosing a channel that the provider does not have, or that the caller cannot see |
| `campaign_delivery_not_email` | 400 | Saving, previewing, testing or sending an email, or its audience, in a social delivery |
| `campaign_email_test_recipient_refused` | 400 | An address of a test does not belong to someone who can see campaigns; `refused` has their positions |
| `campaign_email_test_too_heavy` | 409 | The images of one language of a test are over `maxMb` together |
| `email_content_empty`, `email_content_too_long`, `email_content_too_complex` | 400 | Previewing a body that cannot be read |
| `campaign_delivery_not_approved` | 409 | Sending or publishing a delivery that is not approved |
| `campaign_delivery_sent` | 409 | Changing, approving, canceling, sending or publishing a delivery that started to go out, or listing who would receive it |
| `campaign_send_recipients_changed` | 409, or in `error` | The send would not reach the confirmed number of people; `recipients` has the current one. In a scheduled send, only [a surprise](#when-its-time-comes) |
| `campaign_send_not_found` | 404 | Reading or stopping the send of a delivery that was never sent |
| `campaign_audience_application_forbidden` | 403 | Counting or saving an audience with a group by application state, by someone who cannot read applications |
| `campaign_audience_people_forbidden` | 403 | Adding people by hand to an audience, by someone who cannot send campaigns |
| `campaign_delivery_scheduled` | 409 | Changing, approving, canceling, sending, publishing or scheduling a delivery that is scheduled |
| `campaign_schedule_past`, `campaign_schedule_too_far` | 400 | The time is not in the future, or is more than `maxDays` away |
| `campaign_scheduled_send_not_found` | 404 | The delivery has no such scheduled send |
| `campaign_send_not_scheduled` | 409 | Canceling or rescheduling one that started, failed or, to reschedule, was canceled; `status` says which |
| `campaign_schedule_missed`, `campaign_schedule_unauthorized` | In `error` | It could not start within 15 minutes of its time, or whoever scheduled it cannot send any more |
| `campaign_audience_group_unavailable` | 400 | An audience uses a form or role that cannot be used; `details` lists `applicationIds` and `roleIds` |
| `campaign_publication_not_found` | 404 | The delivery has no such publication |
| `campaign_publication_not_scheduled` | 409 | Rescheduling or canceling one that started or ended; `status` says how it is |
| `campaign_publication_not_in_doubt` | 409 | Saying how one ended that is not `unknown`; `status` |
| `campaign_publication_risk` | 409 | Saying that it was not published without accepting the current `risk` |
| `campaign_publication_missed`, `campaign_publication_unauthorized`, `campaign_publication_declared_failed`, `social_channel_disconnected`, `social_content_rejected`, `social_payment_required`, `social_rate_limited` | In `error` of a publication | It was too late / whoever chose its time cannot publish now / a person said that it was not published / what the provider or the network answered |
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
503, nothing is scheduled or published, and the rest of campaigns works the same. The
provider, its contract and how each environment stays apart are in
[Social provider](./campaigns/social-provider.md).

## Permissions (H8)

`campaigns:write` does not include `campaigns:read`; a role that edits
campaigns needs both. The seeded Event Director and Hacker Experience roles have
both, and also `campaigns:render`, which asks for renders and cancels anyone's. It is
its own capability because a render takes the only render worker for minutes.

`campaigns:approve` is only the Event Director's by default: it decides what the
organization says in public. It includes neither reading nor writing. A [test](#test-send) is part
of writing, because it only reaches people who can already see the draft.

`campaigns:send` starts, schedules and stops the send of an email, and reads who receives it and its
exact numbers. It also publishes and schedules a post, and says how one in doubt ended. It is only
the Event Director's by default too: it reaches real people and cannot be taken back. It includes no
other capability, and approving does not include it, so an organization can ask two people for the
two steps.

## Web

Programme → Campaigns (`/campaigns`) opens with `campaigns:read` and lists 50
campaigns a page, newest first, in two views: Active and Archived
(`?view=archived`). `/campaigns/:id` is the campaign's page, with two views.
Overview has the name and dates in the side panel, and the objective, the pieces and the
deliveries in the main column. Files (`?view=files`) is the campaign's library.

`campaigns:write` adds New campaign, the edits in place, Archive and Restore.
Archiving runs at once with Undo. An archived campaign and a closed edition only
read. If someone archives a campaign while another person edits it, the save is
refused, the text stays in the editor and Restore appears so it can be saved.

The list of campaigns has no search: the API does not have one, and the web would only
search the page on screen. Changes made in another browser appear when the page is
opened again; only a render that finishes refreshes the open library.

### Files

24 files a page, newest first, active ones unless the filter says otherwise. Search and
filters (status, type, origin) run in the API. A file opens in a panel with a larger
preview and its details: for a generated one, the piece, version, language and format.

- **Previews are the files themselves**, because there are no thumbnails. In the grid an
  image loads when it is about to be seen and a video reads only its start and its index,
  a few MB at most. The panel plays the video by ranges. Making small versions on upload
  is the next step if campaigns grow to hundreds of large images.
- **A preview that fails says why.** `<img>` and `<video>` hide the answer, so the web asks
  again and shows the reason, for example `campaign_name_not_public`. A temporary failure
  offers Retry.
- **Uploads** go one at a time, with progress and cancel (`use-transfers.ts`). Type and size
  are checked before sending. Canceling one reads the list again, because it can be stored already.
- **Transfers belong to the campaign's page**, uploads and downloads alike: they continue while
  the person changes view and stop, after a warning, when they leave the campaign.
- **Selection** lasts across pages. One file is downloaded as it is, several as
  a ZIP. The browser keeps the ZIP until it is complete, so it can be canceled and a
  refusal can name the files at fault.
- **Deleting** asks first. If a piece uses the file, the answer offers to archive it.

### Editor of a piece

`/campaigns/:id/pieces/:pieceId` has a form per language and, below it, the files of the
piece. The form comes from `packages/shared/src/campaign-templates.ts`: a new template needs
no page. It needs its names in the three languages (`campaignTemplate_`, `campaignField_`,
`campaignImage_` and `campaignValue_` in `web.json`), and typecheck fails in
`campaign-template-copy.ts` until they exist. The form follows the order the template declares,
with the required ones first; a field named after another one, as `item1Detail` after `item1`,
comes right after it.

- **Saving is not rendering.** A text over its limit, or a required one that is missing, can
  be saved. When a render is refused, each problem appears in its language, beside its field.
- **What was written is never lost.** The page only takes a newer version by itself when
  nothing was changed. After a `campaign_piece_changed` it offers to save one's own version
  on top, to read the other one, or to discard one's own. After an archive it offers Restore, and
  after a `campaign_template_changed`, to save with the new template version.
- **Removing a language** happens at once, with Undo. The Undo goes away when the language is
  added again or the form starts from another version.
- **History** only reads. Starting from an old version loads it in the form, unsaved.
- **Images** are the campaign's active, uploaded ones, or one uploaded there. They are read
  through the API and shown from memory, because `<img>` cannot send the viewed edition.
  An upload is canceled when another image is chosen, its language is removed or the form
  starts from another version, so it never replaces a later choice.
- **Files** follow `campaign.render.changed` and are read again after a reconnection. They
  are made from the saved version, so unsaved changes have to be saved first. Asking and
  canceling need `campaigns:render`; downloading only needs `campaigns:read`.

### Editor of an email

`/campaigns/:id/deliveries/:deliveryId` has a form per language, the images that all of them
share and the preview. A social delivery only shows its files there. Under it goes who
receives it. Saves send only the languages the person changed, and the audience if they changed
it, so saving over someone else's edit keeps what only the other person wrote. Of the images, it
only adds and removes the ones that person did (`rebaseDraft`), and one that a language still
shows stays.

- **What was written is never lost**, as in a piece. A `campaign_delivery_changed` where only the
  approval or the name changed just asks to save again. A canceled email cannot be saved, so
  its text goes to a new one.
- **An approved email is locked** until Edit, which first says that saving removes the approval.
  Approve sends the `revision` on screen and waits until everything is saved.
- **Images** are the campaign's active PNG and JPEG, uploaded or generated. Inserting one asks for
  its description, writes the `asset:<id>` and attaches the file. One that a language shows cannot be
  removed.
- **Removing a language**, here and in a piece, can be undone from its toast, until the text starts
  again or the editor is left.
- **Problems** appear in their language, beside their field, until that field is written again.
  `result_not_public` does not stop the approval: the API answers `campaign_result_not_public` and
  the editor asks before approving it anyway (H60).
- **The preview is the API's own HTML**, in a frame with an empty `sandbox`: no scripts, no
  session and links that go nowhere. It follows the text after a 2.5 second pause, under the
  API's 30 a minute. The frame cannot read the images of a draft nor the event's font, so the
  web reads them and writes them in the page.
- **Dark** shows the email's own dark colors, by replacing its two `color-scheme` rules
  (`campaign-email-page.ts`). It does not imitate mail apps that change the colors by themselves.

### Sending from the web

- **Recipients** are part of the draft of the email. A group without values, or an audience that
  only excludes, stays on screen and cannot be saved. The page shows the ranges of
  `audience/count` two seconds after the last change.
- **Send test** uses what is saved and says so when there is something unsaved. It starts with the
  person's own address, and names the addresses that the API refuses by position.
- **Review and send** appears for `campaigns:send` once the email is approved and nobody is editing
  it. The button says the exact number, and that number is what it sends as `recipients`. If the API
  answers that it changed, the list is read again and the person confirms the new one.
- **After it starts** the email only reads, and its counts are read every 5 seconds until nobody
  waits. Sending the same thing again starts from a copy, which keeps the audience. If the API no
  longer accepts that audience, the copy keeps the text and says that it has no recipients.
- **Schedule** asks for the day and time on the event's clock and confirms the number in the same way.
  Until its time the email only reads, the page and the list say when it goes out, and whoever has
  `campaigns:send` can change the time or cancel the schedule. When the time comes the page reads the
  delivery again. If it did not go out, the list says so and the page says why, until somebody
  approves the email again. A time that a clock change skips or repeats says when it goes out before
  it is confirmed, and one that cannot be read is never sent.
- **Results** show what the mail service reported about the accepted messages. Without reports the
  page says so instead of showing zeros.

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

Deliveries take it as well, so approving, editing, archiving a file, scheduling and sending
happen one after another. The lock orders them and the `revision` tells the one that comes second that
it was looking at something older.

## Audit (H53)

Entity `campaign`, actions `created`, `updated`, `archived` and `restored`, in
the same transaction as the change. An entry keeps the status and the names of
the changed fields, never the name or objective text: a campaign can announce
something that is not public yet. An edit that changes nothing writes nothing.

Entity `campaign_piece`, actions `created`, `updated` (a new name), `version_saved`,
`archived` and `restored`. An entry keeps the campaign, the status and the version numbers, never
the name or the content, which the version history already has.

Entity `campaign_asset`, actions `uploaded`, `archived`, `restored` and `deleted`. An
entry keeps the campaign, the status, the kind and the size, never the file name. A
rendered one is `generated`, without an actor.

Entity `campaign_render`, actions `requested` and `canceled`. An entry keeps the campaign,
the piece, the version, the language, the format and the output.

Entity `campaign_delivery`, actions `created`, `updated`, `approved`,
`approval_withdrawn`, `canceled` and `test_requested`, which keeps the revision and how many
people and messages, never who they were. A send adds `send_started` (revision, recipients, left
out), `send_stopped` (who or hackOS, why and how many messages did not leave) and
`recipients_viewed`, all of them with numbers only. A schedule adds `send_scheduled` and
`send_rescheduled` (time, zone and recipients), `send_schedule_canceled` and
`send_schedule_failed`, by hackOS and with the reason. The `send_started` of a schedule is by hackOS
too, on behalf of whoever scheduled it. An entry keeps the campaign, the kind, the status, the
revision, the ids of the files and, in a post, the id of the channel, the network, the placement and
the language, never the name or any text. An edit names what it changed (`email.es`, `post.text`).
The files and the channel are there because a later edit
replaces them: the entry of an approval is what says what was approved.

Its publications are audited there too: `publication_requested`, `publication_rescheduled`,
`publication_canceled` and `publication_resolved` by a person, and `publication_accepted`,
`publication_published`, `publication_failed` and `publication_unknown` by the system. An entry keeps
the id of the publication, the revision, the schedule and the reason, never the text or the provider's words.

## Closed editions

Closing an edition does not change its campaigns, pieces, assets or deliveries: they keep their status and
stay readable with `campaigns:read`. `campaigns:write` is dropped, and the
shared guard and the table trigger refuse every write with `edition_closed`.
Reopening makes them editable again. Renders that were pending are canceled with
`edition_closed`, and not even a superadmin can ask for one there.
Counting an audience is refused too, because nothing can be sent for a closed
edition. A send in course stops by itself: see [stopping](#stopping). What was scheduled fails with
`edition_closed`. What the mail service reports about the messages that left is still counted.

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign. The versions they saved and the files they uploaded also stay, with a
null author, and so do the renders they asked for: a pending one is still made.
The deliveries they created or approved keep their status, without the name. A send they
started goes on, but what they scheduled does not go out: nobody answers for it, so it fails and the
others who can send are told. A recipient who removes the account gets nothing more, and their row stays
without the id.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, with
their pieces, versions, assets, renders and deliveries, because without an author they would look like real
ones. The campaign's whole storage prefix is emptied in the same step, with the
campaign locked; if storage fails, the removal waits and is retried.
