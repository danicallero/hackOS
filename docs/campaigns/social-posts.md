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
| `video_not_alone`, `video_needs_reel`, `reel_needs_video` | A video with other files on LinkedIn or X / a lone video in an Instagram feed / an image as a reel |
| `type_not_supported` | WebP on Instagram or LinkedIn. It is refused and not converted: what goes out is the file that was approved |
| `file_too_heavy`, `dimensions_not_supported`, `proportions_not_supported`, `duration_not_supported` | The size in bytes or pixels, the shape or the length of a file |
| `alt_text_not_supported` | On a video, or in a story, where nobody would get it |

X counts in its own way: a link is 23, an emoji 2 and most of the rest 1. `campaignTextLength`
does the same, and never says less than X. An account with X Premium could write more; the limit
here is always 280. Hashtags, mentions and links are not checked.

Review accounts see no channels, so they cannot choose one. A post in one of their campaigns, however
it got there, has `channel_missing` and never goes out (H54).
