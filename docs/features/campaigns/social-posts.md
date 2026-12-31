# Social posts (#1420)

What a social delivery publishes and how it goes out. What every delivery shares, approval and files
included, is in [Campaigns](../campaigns.md#delivery), and the contract with the service that publishes
is in [Social provider](./social-provider.md).

## Social post

Table `campaign_delivery_posts` (migration `1060_campaign_delivery_posts.sql`), one row per
delivery. A delivery goes to one channel, so a post on two networks is two deliveries: one can be
out while the other failed, and each one is approved, scheduled and retried alone.

| Field | Rule |
|---|---|
| `channel` | The provider's id, chosen from `GET /api/campaigns/channels`, with its network and its name as they were then |
| `placement` | `feed`, `story` or `reel` |
| `language` | Of the text and the alternative texts. A post has one: another language is another delivery |
| `text` | Up to 3,000 characters. Can be blank |
| `thread` | Only in a [forum of Discord](./discord.md#a-post-in-a-forum), and always there: `title` and `tags` |
| `mentions` | Left out for nobody. In Discord, the [roles and people to notify](./discord.md#who-gets-a-notification); on LinkedIn, the [accounts the text names](#naming-an-account) |

The files are the delivery's `items`, all of them and in their order. `altText` is part of the
item: up to 1,000 characters, which is what the strictest network takes. It is not required.

It is saved in the same `PATCH` as the rest: `post` has the whole post, with `channelId`, and
`items` the whole list with its `altText`. Any change raises the revision and drops the approval.
An email answers 400 `campaign_delivery_not_social`.

**The channel.** Choosing one asks the providers: 400 `campaign_channel_unknown` if none has it, 503
if one that could have it does not answer. After that the text can be changed without the provider. One
that another post of the same campaign already has is accepted in both cases, so a copy keeps its
text when the account is gone or the provider is down.
Reading, editing and approving look at the list of channels, which is kept for a minute and always
asked for before the transaction. If the provider of its network does not answer, or is no longer set up, the
channel is not checked and the approval goes ahead: the approval is about the content, and
`publish` asks for the account again right before each post.

### Naming an account

In every network the text says `@` and the account. What makes it a link is not the same:

| Network | What it needs |
|---|---|
| LinkedIn | Its own id. The text keeps `@` and the name, and `mentions` who it is: `company` or `member`, its URN and its name (migration `1079_campaign_linkedin_mentions.sql`) |
| Instagram, X | The handle, as in `@example`. Nothing else is saved |
| Discord | `mentions`, chosen apart from the text |

In the editor, after an `@`, the link of a profile or a page of the post's network becomes the account
(`post-text.tsx`). On LinkedIn, `GET /api/campaigns/accounts` asks whose it is. A name only finds the accounts that
the posts of the edition already mention, because Zernio cannot search by name. LinkedIn finds a person
only when the connected account administers a page: otherwise 400 `campaign_account_lookup_refused`.

LinkedIn compares the name with its own, capital letters included, and leaves plain text when they differ. So
the name comes from LinkedIn, and changing it in the text takes the link away: the API saves only the
accounts that the text names exactly. `campaignTextParts` decides it for the editor, the API and what goes
out, where each becomes the `@`, name and URN of [Zernio's markup](https://docs.zernio.com/platforms/linkedin.md).
`text` never has that markup, and the length is counted without it.

### What a network refuses

`packages/shared/src/campaign-networks.ts` has every limit, with its source next to it, and
`campaignPostProblems`, which the API and the web share. The reasons, in `problems`:

| Reason | When |
|---|---|
| `channel_not_chosen` | It has no post yet |
| `channel_missing`, `channel_disconnected` | The provider no longer has the channel / someone has to connect it again |
| `placement_not_supported` | A story or a reel outside Instagram |
| `text_too_long`, `text_not_shown` | Over the limit of the network / text in a story, which shows none |
| `file_missing`, `too_many_files` | Instagram without files / more than 20, or more than one in a story or a reel |
| `video_not_alone`, `video_needs_reel`, `reel_needs_video` | A video with other files on LinkedIn or X / a lone video in an Instagram feed / an image as a reel. Discord takes a video both ways |
| `type_not_supported` | WebP on Instagram or LinkedIn. It is refused and not converted: what goes out is the file that was approved |
| `file_too_heavy`, `dimensions_not_supported`, `proportions_not_supported`, `duration_not_supported` | The size in bytes or pixels, the shape or the length of a file |
| `files_too_heavy` | Each file fits, but together they are over what Discord takes in a message |
| `alt_text_not_supported` | On a video, or in a story, where nobody would get it |
| `title_missing`, `too_many_tags` | A post in a forum without a title / with more than 5 tags |
| `tag_missing`, `tag_unavailable` | The forum asks for a tag / no longer has one of the chosen ones. Only the API knows them, from the list of channels |
| `mention_unavailable` | The channel cannot notify one of the chosen roles, or everyone, any more. Also only the API knows it |

One more does not depend on the network: `company_review_pending`, while a company has not
[approved it](#approval-of-the-company-2207).

X counts in its own way: a link is 23, an emoji 2 and most of the rest 1. `campaignTextLength`
does the same, and never says less than X. An account with X Premium could write more; the limit
here is always 280. Hashtags, mentions and links are not checked.

Review accounts see no channels, so they cannot choose one. A post in one of their campaigns, however
it got there, has `channel_missing` and never goes out (H54).

## Approval of the company (#2207)

Table `campaign_company_reviews` (migration `1082_campaign_company_reviews.sql`), one row per post and
company. Asking is optional: a post without rows goes out as always. While one is not `approved`, the post has
the problem `company_review_pending`, so it is neither approved nor published. The approval of the
organization is still needed afterwards.

```text
pending --a representative approves--> approved
pending --a representative says what to change--> changes_requested
approved or changes_requested --the text, the channel or the files change--> pending
```

- **Who asks**: `campaigns:write`, once the post has a channel and content. The company needs a representative
  with an active account. It does not raise the revision, and it can be withdrawn at any time before the post goes out.
- **Who answers**: only the representatives of the company (H44). `sponsors:manage` reads it and does not
  answer. The answer carries the `revision` that was on screen, so nobody approves a text they have not read.
- **What they see**: the post, its files, the planned day and their own answer. Not the campaign, the name of the
  post, its other companies or its problems. A canceled post, or one of an archived campaign, leaves the portal.
- **What they never see**: a file with a name, a result or another company that is not public (H18, H45, H60).
  Asking is refused, and the file is checked again each time it is read. Their own company can be
  hidden, because the post is often its announcement.
- **Notices**: the representatives are told when they are asked, also after a change. Several edits while it is
  `pending` tell them once. Whoever asked is told the answer.

## Publication

Table `campaign_publications` (migration `1061_campaign_publications.sql`), one row per attempt. The
states, the errors and the rules against duplicates are the
[contract of the social provider](./social-provider.md#contract); this is how hackOS
applies them. Whoever has `campaigns:send` publishes an approved social delivery at once or at a
time. Either way the API only saves a row, and a worker publishes it: `publication-worker.ts`.

| Field | Rule |
|---|---|
| `revision` | The approved one the person has seen |
| `schedule` | `at`, an instant with its offset, and `timeZone`, an IANA name. Null to publish at once. Both come back, so the time can be shown on the clock the person chose. A local time without an offset is refused, because it can happen twice or never when the clocks change; `wallClockToInstant` in `event-time.ts` is what turns one into an instant |
| `status` | `scheduled`, `publishing`, `accepted`, `published`, `failed`, `unknown` or `canceled` |
| `error`, `providerReason` | Why it failed or was canceled, or what a scheduled one waits for / the provider's words, which never reach the logs or the audit |
| `content` | Exactly what was sent: channel, placement, language, text, title and tags in a forum, who was notified, and each file with its alternative text and `sha256` |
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
`failed` the delivery can change again. After `published` it never can, apart from its [corrections](#publication), unless the provider
changes the result to a failure, which it can do.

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

**Corrections.** A post that is out can change its text, and its title in a forum, where the network
allows it: only in [Discord](./discord.md#correcting-a-message), and only when `providerPostId` is known. Nobody approves the new text
afterwards, so it needs `campaigns:approve` and `campaigns:send` together. Each one is a row of
`campaign_publication_corrections` (migration `1066_campaign_publication_corrections.sql`), and the
last one comes in `correction` of the publication; `content` keeps what was sent first. The row is
saved and audited before asking the network, and deleted if it refuses. `isConfirmed` is null while the
network is asked. If nobody knows how it ended, it is false and the same text can be sent again, because asking twice ends the same.
`basedOn`, the id of the last correction seen, keeps one person from undoing what another one has just corrected.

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
