# Campaigns (#1420)

A campaign groups the communication work for one goal of an edition: posts,
videos, screens and email. The epic is #1420; it has no story of its own. The
audit follows H53 and account removal follows H54.

Module: `apps/api/src/modules/campaigns/`. Shared types and limits:
`packages/shared/src/campaigns.ts`. Tests: `apps/api/test/campaigns/`. Web:
`apps/web/src/app/(app)/campaigns/`.

## Shared model

| Concept | What it is | State |
|---|---|---|
| **Campaign** | Name, objective and status, in one edition. Channels are optional and independent: a campaign can be email only, posts only or any mix | **Exists** |
| **Piece** | Editable, versioned content for one template, with a variant per language. The format is chosen when it is rendered | **Exists** |
| **Asset** | An image or video, uploaded or generated from a piece, with its origin, size, duration and status. An uploaded one never needs a render | **Exists** |
| **Render** | A file asked for from one version of a piece, in one language, format and output, and the background job that makes it | **Exists** |
| **Delivery** | An explicit choice of exact files, and the versions they were made from, for one destination. It is approved before it can go out | **Exists**, with the channel and the text of a post. Emails cannot be sent yet |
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
| `sha256` | Of the stored bytes, which never change |
| `mayCarryLocation` | Only when an uploaded file may say where it was taken: see [metadata](#metadata-h54) |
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
`unknown`, `too_long`, `not_allowed`, `not_found`, `not_image`, `not_uploaded` (a rendered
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
  others by one render each. A person can have 72 pending, two pieces in everything.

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
| `revision` | Starts at 1 and grows with every change of the name, the files, the post or the status |
| `approval` | Who approved it, when, and `unpublishedResult`: they confirmed it goes out with a result that was not public (H60). Null unless it is approved |
| `items` | Up to 20 files in order, without repeats. In a social delivery each one can have an `altText` |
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
- **The database refuses** any change to the name, the items or the post of an approved delivery, and
  any way back from canceled, even with SQL. Only the author and the approver can be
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
| `empty` | It has no files and, in a post, no text either |
| `file_archived`, `piece_archived` | The file, or the piece it was rendered from, is archived |
| `source_unknown` | A rendered file without the render that made it from the pinned version |
| `may_carry_location` | An uploaded file that may say where it was taken: see [metadata](#metadata-h54) |
| `name_not_public` | It shows a name its owner does not share now (H18): see [results and names](#results-and-names-h60-h18) |
| `result_not_public` | It tells a result that is not public now, and the approval does not say that it can (H60) |

A post has [more reasons](#what-a-network-refuses).

With any of them, approving answers 409 `campaign_delivery_not_ready` with the list. A
`result_not_public` alone answers 409 `campaign_result_not_public` instead, and approving with
`confirmUnpublishedResult` accepts it: a post can be approved and scheduled for the moment the
result is announced. That decision belongs to that approval. An edit asks for it again, and a
result that is hidden after a normal approval stops the delivery. The
approval is not enough later: **`lockDeliveryToSend(client, deliveryId, channels)`** in
`deliveries.ts` checks everything again and is the only way for a delivery to go out. It
refuses an archived campaign, a closed edition, a delivery that is not approved and any
problem of the table, and returns the delivery with its files. Rules for its callers:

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

### What later parts add

`status` is only about the approval. A scheduled, sent or failed delivery is still
`approved`, and its schedule and sends are rows of other tables that point at it, each with
its own states. So none of these needs to change what is here:

| Part | Where it hooks in |
|---|---|
| Email content | A table with one row per delivery and language. Whatever changes it goes through `changeDelivery` and `writeDelivery`, so it raises the revision and drops the approval. Its own checks go in `deliveryProblems`, and an email without images stops being `empty` |
| Email audience and send | The send is a row with the delivery and its `revision`, written after `lockDeliveryToSend` in the same transaction |
| Scheduled email | A row with the delivery, the `revision` that was approved and the time, as `deliverySchedule` in `schemas.ts` reads it. When it is due, another revision or a refusal of `lockDeliveryToSend` means that it does not go out |

Once something is scheduled or sent, `assertNotGoingOut` in `delivery-errors.ts` refuses to edit or
cancel the delivery. `changeDelivery` calls it, and is the one place that every change goes through.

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
| `POST /api/campaigns/:id/pieces/:pieceId/versions/:number/renders` | `campaigns:render` | 202 with a render per language, format and output |
| `GET /api/campaigns/:id/renders` | `campaigns:read` | One page of renders, newest first, with `total`. Also filters by `pieceId` and `status` |
| `GET /api/campaigns/:id/renders/:renderId` | `campaigns:read` | One render |
| `POST /api/campaigns/:id/renders/:renderId/cancel` | `campaigns:render` | The canceled render |
| `GET /api/campaigns/:id/deliveries` | `campaigns:read` | One page of deliveries, newest first, with `total` and no files. Filters by `status` and `kind` |
| `POST /api/campaigns/:id/deliveries` | `campaigns:write` | 201 with the draft |
| `GET /api/campaigns/:id/deliveries/:deliveryId` | `campaigns:read` | The delivery with its files and problems |
| `PATCH /api/campaigns/:id/deliveries/:deliveryId` | `campaigns:write` | The delivery, back in draft if anything changed |
| `POST /api/campaigns/:id/deliveries/:deliveryId/approve` | `campaigns:approve` | The approved delivery |
| `POST /api/campaigns/:id/deliveries/:deliveryId/withdraw-approval` | `campaigns:approve` | The draft |
| `POST /api/campaigns/:id/deliveries/:deliveryId/cancel` | `campaigns:write` | The canceled delivery |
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
| `campaign_piece_archived` | 409 | Saving a version of an archived piece |
| `campaign_piece_changed` | 409 | `basedOn` is not the latest version; `latestVersion` says which one is |
| `campaign_asset_not_found` | 404 | The campaign has no such asset |
| `campaign_asset_unsupported` | 400 | The bytes are not a PNG, JPEG, WebP or MP4 that can be read |
| `file_too_large` | 413 | Over the limit of its type; `maxMb` says which one applied |
| `campaign_asset_in_use` | 409 | Deleting an asset that a version of a piece, or a delivery that is not canceled, uses |
| `campaign_render_not_configured` | 503 | There is no render worker; `missing` names the variables |
| `campaign_render_invalid` | 400 | The version cannot be drawn; `problems` says why |
| `campaign_template_unknown` | 400 | The piece's template does not exist |
| `campaign_template_changed` | 409 | The template has another version since the piece was saved; `currentVersion` |
| `campaign_render_limit` | 409 | The person already has 72 renders pending |
| `campaign_render_not_found` | 404 | The campaign has no such render |
| `campaign_render_finished` | 409 | Canceling a render that succeeded or failed |
| `campaign_name_not_public` | 409 | Downloading a file that shows a name its owner does not share now |
| `campaign_result_not_public` | 409 | Approving a delivery that tells a result not public yet without `confirmUnpublishedResult` |
| `campaign_delivery_not_found` | 404 | The campaign has no such delivery |
| `campaign_delivery_changed` | 409 | Editing or approving a revision that is not the current one; `revision` says which one is |
| `campaign_delivery_canceled` | 409 | Editing, approving or withdrawing the approval of a canceled delivery |
| `campaign_delivery_not_ready` | 409 | Approving or sending a delivery with `problems` |
| `campaign_delivery_not_approved` | 409 | Publishing a delivery that is not approved |
| `campaign_delivery_not_social` | 400 | Saving a post or an alternative text in an email |
| `campaign_channel_unknown` | 400 | Choosing a channel that the provider does not have, or that the caller cannot see |
| `campaign_delivery_scheduled` | 409 | Changing or publishing a delivery that has a schedule |
| `campaign_delivery_sent` | 409 | The same once it started to go out |
| `campaign_schedule_past` | 400 | A schedule for a time that has passed |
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
organization says in public. It includes neither reading nor writing.

`campaigns:send` publishes, schedules, reschedules, cancels the schedule and says how a post in
doubt ended. It is also only the Event Director's by default: a post reaches everyone and cannot
be taken back. It does not include approving.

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

Deliveries take it as well, so approving, editing, archiving a file and sending happen one
after another. The lock orders them and the `revision` tells the one that comes second that
it was looking at something older.

## Audit (H53)

Entity `campaign`, actions `created`, `updated`, `archived` and `restored`, in
the same transaction as the change. An entry keeps the status and the names of
the changed fields, never the name or objective text: a campaign can announce
something that is not public yet. An edit that changes nothing writes nothing.

Entity `campaign_piece`, actions `created`, `version_saved`, `archived` and
`restored`. An entry keeps the campaign, the status and the version numbers, never
the name or the content, which the version history already has.

Entity `campaign_asset`, actions `uploaded`, `archived`, `restored` and `deleted`. An
entry keeps the campaign, the status, the kind and the size, never the file name. A
rendered one is `generated`, without an actor.

Entity `campaign_render`, actions `requested` and `canceled`. An entry keeps the campaign,
the piece, the version, the language, the format and the output.

Entity `campaign_delivery`, actions `created`, `updated`, `approved`,
`approval_withdrawn` and `canceled`. An entry keeps the campaign, the kind, the status, the
revision, the ids of the files and, in a post, the id of the channel, the network, the placement and
the language, never the name or any text. An edit names what it changed (`post.text`). The files and
the channel are there because a later edit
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

## Account removal and review accounts (H54)

A campaign belongs to the organization, not to its author. Removing the author
clears `created_by` in every edition, closed ones included, and keeps the
campaign. The versions they saved and the files they uploaded also stay, with a
null author, and so do the renders they asked for: a pending one is still made.
The deliveries they created or approved keep their status, without the name, but a post they
scheduled does not go out.

Review accounts see and change only campaigns created by review accounts, and
nobody else sees those. Removing a review account deletes its campaigns, with
their pieces, versions, assets, renders and deliveries, because without an author they would look like real
ones. The campaign's whole storage prefix is emptied in the same step, with the
campaign locked; if storage fails, the removal waits and is retried.
