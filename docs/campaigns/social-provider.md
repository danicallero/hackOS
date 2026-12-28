# Social provider: evaluation and contract (#1420)

Question: which service should publish campaign pieces on social networks, and what does hackOS need from it, whichever it is?

The connector and the publisher exist and are off: nobody has accepted the provider yet, and nothing publishes without its variables. [What is built](#what-is-built) says how. #1420 names one candidate, Zernio, and two networks, Instagram and X. LinkedIn is added because sponsors are there. Every fact comes from the official page linked next to it or in [Sources](#sources), read on 2026-12-23. No account was created and no API was called: this is what the documentation says, not what was tested. Prices exclude VAT.

## Recommendation

**Zernio, through its API v2, with hackOS doing the scheduling. Fallback: Buffer. If neither is accepted, people keep downloading the files and publish by hand.**

1. It's the only option that covers the three networks and documents all of this: an idempotency key, a search by our own id, signed webhooks and the final URL. That is what "no duplicated posts" needs.
2. Nobody has to pass a developer review. LinkedIn is the reason: its API for company pages is only for registered legal organizations with [commercial use cases](https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review), and a student non-profit may be refused.
3. It costs $6 a month with the three accounts, plus X usage. With only Instagram and LinkedIn it's free.
4. It takes the file itself. Our storage isn't public, and Instagram's own API downloads images from a public URL.

What weighs against it: it can [close an account without notice](https://zernio.com/terms), offers the service "as is", and holds the permission to post as the organization. The contract below keeps it replaceable.

Buffer is the fallback and not the choice because [its API has no idempotency key for posts and no webhooks](https://developers.buffer.com/guides/efficient-api-usage.md).

## Options

| | Verdict | Why |
|---|---|---|
| **Zernio** (paid aggregator) | Recommended | See above |
| **Buffer** (paid aggregator) | Fallback | Free for 3 channels, but an unknown outcome can only be resolved by searching |
| **Direct APIs** (Meta, LinkedIn, X) | No, for now | Three integrations, three token lifecycles, and LinkedIn's review. X or Instagram alone would be reasonable |
| **Postiz** (self-hosted) | No | Still needs our own app on each network, plus [Postgres, Redis and Temporal](https://docs.postiz.com/self-host/installation/system-requirements.md): 2 GB of RAM at least, 8 GB recommended. No idempotency key documented |
| **Mixpost** (self-hosted) | No | The free edition [has no Instagram or LinkedIn](https://github.com/inovector/mixpost). Pro is a [$299 license](https://mixpost.app/pricing/self-hosted) and still needs our own apps |
| **Ayrshare** (paid aggregator) | No | Has idempotency and webhooks, but [starts at $149 a month](https://www.ayrshare.com/pricing/) |

### Aggregators

| | Zernio | Buffer |
|---|---|---|
| Connect an account | OAuth in its dashboard or from a link. Instagram must be Business or Creator; for LinkedIn, a page administrator picks the page | OAuth in its dashboard. Instagram must be Business or Creator to publish by itself |
| Approval | None for us: it uses its own apps | None for us |
| Token renewal | Theirs. `account.disconnected` when a refresh fails | Theirs. The channel asks to be refreshed |
| Our credential | API key, which can be limited to one profile and expire | API key [without limits per organization](https://developers.buffer.com/guides/authentication.md): it opens everything its owner can see |
| Media | Upload up to 5 GB, or a public URL | Upload (images 40 MB, video 1 GB), or a public URL |
| Stories | Yes, `contentType: "story"` | Yes, `type: story`. Links, music or text stickers turn it into a [reminder to publish by hand](https://support.buffer.com/en-us/articles/scheduling-instagram-posts-reels-stories-and-notifications-3XA98S9Q5p) |
| Schedule on their side | Yes, with time zone | Yes. Free plan: 10 waiting posts per channel |
| Idempotency | [`Idempotency-Key`, 24 hours](https://docs.zernio.com/v2/posts/create-post.md). The same content on the same account within 24 hours is refused with 409 | None for posts |
| Timeout with unknown outcome | Repeat with the same key and body, or search by `externalId` | Search the channel by creation time and compare the text |
| Result | [Signed webhooks](https://docs.zernio.com/webhooks.md), up to 7 attempts in about 51 hours, or polling | Polling only |
| Find a published post | `GET /posts?externalId=`, with `platformPostId` and `platformPostUrl` | `posts` by channel and date, with `externalLink` |
| Rate limits | 60 requests a minute up to 2 accounts, 600 from the third. 25 posts an hour per account | Free: 150 requests in 15 minutes, 1,000 a month per channel |
| Price | 2 accounts free, then [$6 a month each](https://docs.zernio.com/pricing/social.md), billed by the day. X at X's prices | [Free with 3 channels](https://buffer.com/pricing), then $5 a month per channel. No X surcharge found |
| Non-profit discount | None published | [50%](https://buffer.com/nonprofits) |
| Data | Spanish company, [GDPR processor terms](https://zernio.com/dpa) included. [Database in London, media in Western Europe](https://zernio.com/subprocessors), logs in the US. Can be set to [keep no content](https://docs.zernio.com/security/zero-content-retention.md) | US company. Data may be stored in the US. Posts and media deleted after two years |
| Terms on automation | None found against it | [API terms](https://buffer.com/legal) forbid to "cause or permit automated queries on the API", although its guides describe automations. Ask before using it |
| Test without publishing | No sandbox for posts found. `POST /posts/validations` checks a post, and webhooks can send samples | No sandbox found. Drafts |
| Account disconnected | Broken token: the account waits for a reconnection and keeps its id. Removed on purpose: after 1 hour it's deleted and its scheduled posts are canceled | Posts fail and [aren't retried](https://support.buffer.com/article/573-refreshing-a-channel-in-buffer) after refreshing |

Use Zernio's v2 only: [v1 stops getting updates on March 7, 2027](https://docs.zernio.com/llms.txt). Its v2 webhooks have other headers and payloads than the v1 ones that most of its guides show.

### Direct APIs

| | Instagram (Meta) | LinkedIn page | X |
|---|---|---|---|
| Who approves | [No App Review](https://developers.facebook.com/docs/instagram-platform/app-review) if the app only serves a business we own or manage. Otherwise review and business verification | LinkedIn, in two steps: Development and then Standard, with a [screen recording](https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review) | Developer account with prepaid credit |
| Waiting time | [Usually under a week](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction) when a review is needed | Not published. Mixpost, which does this for its clients, says ["weeks per network"](https://docs.mixpost.app/cloud/vs-self-hosted) | Not published |
| Token | [60 days](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login), renewable after 24 hours. Once expired it can't be renewed | [60 days](https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens), with a refresh token for approved partners. Someone has to sign in again every year | [2 hours](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code), renewable with `offline.access` |
| Stories | Yes | No such format in its Posts API | No such format in its Posts API |
| Schedule on their side | Not documented | No: `PUBLISHED` is the only state accepted | Not documented |
| Idempotency | Not documented | Not documented | [`Idempotency-Key`, 24 hours](https://docs.x.com/x-api/posts/create-post), "best-effort": the header is ignored if the app doesn't have it enabled |
| Timeout with unknown outcome | Read the container: `PUBLISHED`, `FINISHED`, `ERROR`, `EXPIRED` | [List the page's posts](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api) and compare | Repeat with the same key, then list the account's posts and compare |
| Result | Poll the container, once a minute for 5 minutes. No publishing webhook found | In the response, `x-restli-id` | In the response |
| Limits | 100 posts in 24 hours. The same page says 50 for carousels | Development: 500 calls a day per app, 100 per person | 100 posts in 15 minutes per user |
| Price | No charge mentioned in the pages read | No charge mentioned in the pages read | [$0.015 a post, $0.20 with a link](https://docs.x.com/x-api/getting-started/pricing) |
| Terms | Professional account | The [API terms](https://www.linkedin.com/legal/l/api-terms-of-use) forbid using the APIs "to automate posting". The [Marketing API terms](https://www.linkedin.com/legal/l/marketing-api-terms) prevail if they conflict. Ask LinkedIn before scheduling | No [similar content on several accounts](https://docs.x.com/developer-terms/policy) |
| Test accounts | People with a role in the app | Up to five test profiles, and the Development tier | None found |

With a direct API our tokens stay in our database and content goes only to the network. If the account is disconnected, calls fail until someone signs in again.

## Our formats

| Preset | Instagram | LinkedIn | X |
|---|---|---|---|
| 1080×1350 | Feed | Yes | Yes |
| 1080×1080 | Feed | Yes | Yes |
| 1080×1920, story/reel | Image: story. MP4: reel or story | Yes, but tall | Yes, but tall |
| 1600×900 | Feed, scaled to 1440 wide | Yes | Yes, its natural format |
| 1920×1080 and 1080×1920, screens | Not for social networks | Not for social networks | Not for social networks |

| Limit | Instagram | LinkedIn | X |
|---|---|---|---|
| Image | [8 MB, JPEG only](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media). Zernio also takes PNG | [JPEG, PNG, GIF](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/images-api). Zernio: 8 MB | [5 MB, JPEG, PNG, WebP, GIF](https://docs.x.com/x-api/media/introduction) |
| MP4 | Reel: 3 s to 15 min, 300 MB. Story: 3 to 60 s, 100 MB | [3 s to 30 min, 500 MB](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api) | 0.5 s to 20 min, 512 MB |
| Carousel | [20 with Zernio](https://docs.zernio.com/platforms/instagram/media.md), all cropped to the first one's shape | 20 images with Zernio, never mixed with video | 20 images or one video |
| Text | 2,200, none in stories | 3,000 | 280 without Premium |

What this means for hackOS:

- Our 100 MB video limit fits everywhere. Instagram wants H.264 with the header at the start of the file (`faststart`).
- A single video on Instagram is always a reel, so a 1080×1350 or 1600×900 MP4 is a poor choice there.
- Uploaded WebP images are valid only for X. A delivery refuses them for the other two.
- X's pages disagree on 1080p video: [one](https://docs.x.com/x-api/media/quickstart/best-practices) gives 1280×1024 as the maximum and 1080p playback only to subscribers. Test one before relying on it.
- Uploaded images are stored [without their metadata](../campaigns.md#metadata-h54).
- A video inside an Instagram carousel can last [about 90 seconds](https://docs.zernio.com/platforms/instagram/media.md), and an image in its feed has to be between 4:5 and 1.91:1.
- The limits that hackOS applies, each with its source, are in `packages/shared/src/campaign-networks.ts`.

## What the owner does by hand

| Step | Who | Waiting time |
|---|---|---|
| Accept Zernio as a data processor, and the cost | Whoever answers for the organization's data | Ours |
| Turn the Instagram account into Business or Creator | Its owner | Not documented |
| Create the Zernio account with an organization address and two-step verification | Owner | None documented |
| Create one profile for production and another for staging. Name each one exactly like its web address, without `https://` (`os.example.com`) | Owner | None |
| Create one API key and one v2 webhook per profile, both limited to it. An unlimited key opens every profile. The webhook goes to `https://<API_DOMAIN>/api/campaigns/channels/webhook`, with the `post.*` events | Owner | None |
| Connect Instagram and LinkedIn. For LinkedIn, someone who administers the page | Page administrators | None documented |
| Only for X: add a card and at least [$5](https://docs.zernio.com/pricing/balance.md), and turn off automatic top-ups. New accounts have no X spending limit | Owner | None documented |
| Put the key, the profile's id and the webhook secret in each environment: `ZERNIO_API_KEY`, `ZERNIO_PROFILE_ID`, `ZERNIO_WEBHOOK_SECRET` | Whoever deploys | Ours |

Staging needs test accounts of its own, never the real ones. Each one counts for the price while it's connected.

## Contract

One post is one piece of content on one channel. A delivery to three channels makes three posts, three calls and three results, so none is "partly published".

**hackOS schedules, the provider publishes now.** A worker calls the provider when the time comes. Rescheduling and canceling never leave our database, `winners` can be checked again right before publishing (H60), nothing is on a third party's servers before its time, and the 24 hours of the key start when they're needed. The cost: if the worker is down, the post is late.

### Operations

| Operation | Gives back |
|---|---|
| `listChannels()` | Provider's id, network, name, and `connected` or `needs_reconnection`. A forum also has its tags and whether one is required, and a channel of Discord the roles it can notify and whether it can notify everyone |
| `uploadMedia({ type, size, open })` | A reference for `publish`. It streams the bytes: our storage has no public URL |
| `publish({ key, channelId, placement, text, thread?, mentions?, media, inDoubt })` | `accepted` or `published`, with the provider's id. `placement` is `feed`, `story` or `reel`; `thread` is the title and the tags, only in a forum; `mentions` is who to notify, only in Discord, and `text` already names them; each file carries its own `altText`, and its `bytes` for a provider whose files travel with the post (`filesTravelWithPost`). `inDoubt` says an earlier call with this key may have published |
| `findPost({ key, providerPostId?, sent? })` | The post with its state and URL, `not_found`, or `inconclusive` when the provider can't tell. `sent` is what the last call said and when, for one that cannot search by key |
| `correct({ providerPostId, channelId, text, title?, mentions? })` | `corrected`, or `gone` if somebody deleted the post. Asking twice ends the same, so after `outcome_unknown` it can be asked again. Only for a provider whose network allows it: Discord |
| `readWebhook(rawBody, headers)` | The verified event: its id and which post it is about, or no post. Throws if it is not valid. Only for a provider that has webhooks (`SocialWebhookReader`) |

There are two: Zernio for Instagram, LinkedIn and X, and [our own bot](./discord.md) for Discord. `PUBLISHER_OF` in `social/index.ts` gives each network exactly one, so a post never goes out through two, and adding a provider is adding its networks there. Each is asked and cached on its own:

| A provider | Effect |
|---|---|
| Fails | Only its networks are missing from `GET /api/campaigns/channels`, which names them in `unavailable`. Nobody is told that one of its channels is gone |
| Is not set up | It is not a failure while another one is. Publishing on its networks answers 503 naming the variable |
| All fail, or none is set up | 503, with the reason of the first one that has its variables set or, if none has, of the first |

Left out on purpose: scheduling or deleting at the provider, statistics, comments. The connector is off without its variables and answers 503 naming the missing one. Each call has a 15 s timeout, and 5 minutes to send a file. Its tests use a local fake.

### States

```text
scheduled ──► publishing ──► accepted ──► published
    │              │  │          └──────► failed
    ▼              │  └─► failed
 canceled          └────► unknown ──► accepted, published or failed
```

| State | Meaning | Can a person act? |
|---|---|---|
| `scheduled` | Approved, waiting for its time | Reschedule, cancel |
| `publishing` | A worker has claimed it and may have called | No |
| `accepted` | The provider has it. **Not published yet** | No |
| `published` | On the network, with its URL | No |
| `failed` | Certainly not published | Fix and publish again |
| `unknown` | It may be published | Look at the network and say which |
| `canceled` | Canceled before `publishing` | No |

`published` can still turn into `failed`: Zernio may [correct a result later](https://docs.zernio.com/webhooks/social/post-platform-published.md).

### Errors

| Code | When | What happens |
|---|---|---|
| `provider_not_configured` | A variable is missing, refused, or belongs to another environment, or the edition has no Discord server | 503. The post stays `scheduled` |
| `channel_disconnected` | Token revoked, account removed | `failed`. Someone reconnects |
| `content_rejected` | Format, length, policy, duplicated content | `failed`, with the provider's reason |
| `payment_required` | No balance (X) | `failed` |
| `rate_limited` | 429 | Retry after the time it gives, same key |
| `provider_unavailable` | The connection never opened | Retry with growing waits, same key |
| `outcome_unknown` | Timeout, cut connection, 5xx, an answer nobody documented, or the worker died after claiming | `unknown`. Reconcile |
| `webhook_rejected` | Wrong signature, or a delivery more than 5 minutes old | Refuse it with a 4xx |

Only an answer that proves nothing was published leads to `failed`. Any doubt is `unknown`. Any refusal of a retry is a doubt too: a duplicate may be our own first attempt, and a disconnected account says nothing about the call before. With `inDoubt`, `publish` answers every error as `outcome_unknown`, so search first.

A post the provider accepted can still end `failed`, with `channel_disconnected`, `content_rejected` or `rate_limited` and the provider's reason. `rate_limited` there is the network's own limit: a person publishes it again later.

### Idempotency rule

1. Save the key and the exact request (text, versions, files with their `sha256`) and commit, **before** the first call. Never call while holding a row lock.
2. Every retry sends the same key and the same body. Zernio answers 422 to the same key with another body, so the uploaded media references are saved too.
3. The key is a random UUID for one attempt. Only a person publishing again after `failed` creates a new one. Neither a timer nor a worker ever does.
4. The key also travels in the provider's field for our own reference (`externalId` in Zernio): it forgets keys after 24 hours, but not references. Being one per attempt, `findPost` never confuses a failed attempt with the next one.

### Reconciliation rule

For `unknown`, and for `publishing` whose lease has ended:

1. `findPost`. If it's there, take its state, id and URL.
2. `not_found`, no provider's id saved, and the first call was less than 23 hours ago: `publish` again with the same key and body.
3. `not_found` after that, or `inconclusive`: keep it `unknown` and ask a person. **Never publish it again automatically.**

With a provider without keys (Buffer), step 2 doesn't exist: go straight to 3.

For `accepted`: a webhook or a poll after 1, 5 and 15 minutes and then every hour. After 24 hours without a result it becomes `unknown` and goes to a person: the provider already has it, so step 2 doesn't apply.

Zernio holds a post whose account lost its connection, and publishes it if someone reconnects within 7 days. That is why an `accepted` post is never sent again.

Webhooks only save time. Verify the signature on the raw body, save the event id in a unique column, answer 2xx within 5 seconds, and then read the post with `findPost`: events can arrive twice or out of order, and Zernio turns off an endpoint that fails for 3 days. Everything must also work without them.

### What is built

`apps/api/src/modules/campaigns/social/` has the interface (`provider.ts`), which provider publishes on each network (`index.ts`), Zernio behind the interface (`zernio.ts`) and `GET /api/campaigns/channels`. The schedule, the worker and the webhook are in [Publication](./social-posts.md#publication). Decisions that are not in the contract:

- **Step 2 of the reconciliation has less time.** It repeats the call only within 15 minutes of the post's time, not 23 hours, and after every check passes again.
- **The files are read before the attempt is marked as sent**, for a provider whose files travel with the post. Reading them has 30 s, and storage that fails or stalls leaves a post that did not go out, which is tried again. The lease of the call, 180 s, is longer than Discord's slowest one, so no other worker sends the post meanwhile.
- **Webhook events are not saved.** An event only makes the next look come sooner, so its id is kept in Valkey for 15 minutes, longer than its signature is valid. If Valkey is down, a copy costs one more read.
- **A person who publishes again accepts the risk by name.** With `held_by_provider` the post is still at Zernio.

- **Another environment's values are refused.** The connector asks Zernio for the account and its profile before every `publish`, and publishes only if the profile is `ZERNIO_PROFILE_ID` and is named like the host of `WEB_URL`. Copying production's three values to staging doesn't change staging's address, so the names differ and nothing is sent. Listing the channels does the same check.
- **Only documented refusals mean "not published".** They're a list of status and code pairs in `zernio-answers.ts`. Everything else is `outcome_unknown`, also a network's refusal that Zernio relays (`platform_api_error`), because the page doesn't say at which point it happened.
- **A failed post is `failed` only when the network refused it.** If Zernio reports a network's 5xx, its own fault or an unknown one, the state is `unknown`. `cancelled` too: it also means published and removed later.
- **`findPost` with the provider's id never says `not_found`.** Zernio did have the post, so a 404 is `inconclusive`.
- **The format has to fit the placement.** Zernio picks it from the files, and a lone video in an Instagram feed would become a reel without a word. `publish` refuses it.
- **Zernio never learns our file names**, and the provider's text and our key never reach a log.

### Who uses what

| Next step of #1420 | Takes from here |
|---|---|
| Connector | Operations, errors, channels, webhook, fake provider |
| Channel selection | Built: [Social post](./social-posts.md#social-post) |
| Scheduled posts | Built: [Publication](./social-posts.md#publication) |

## Not confirmed

- What Zernio does when a **network** times out on it. It says it retries network 5xx up to 3 times, not how it avoids a duplicate there.
- The connector has only been run against a local fake written from Zernio's OpenAPI. Try each operation with a test account before trusting it.
- That Zernio's search by `externalId` finds a post right after creating it. Until tested, wait a minute before trusting `not_found`.
- Whether a video without an audio track is accepted. Ours may have none, and no page read mentions it.
- Whether LinkedIn would accept a student non-profit, how long it takes, and whether scheduled posts count as "automated posting".
- How Buffer's API terms fit its own automation guides.
- X's automation rules (`help.x.com`) refused the automated reading. Only the developer policy that links to them was read.
- Postiz: webhook signature and notice of failed posts. Its page only describes a call when a post publishes.

## Sources

All read on 2026-12-23. Besides the links above:

| | Pages |
|---|---|
| Zernio | [OpenAPI of the API v2](https://zernio.com/openapi-v2.json), [error codes](https://docs.zernio.com/v2/errors.md), [API v2 limits](https://docs.zernio.com/guides/v2-limits.md), [v2 webhook signature](https://docs.zernio.com/webhooks.md#v2-webhooks), [start an upload](https://docs.zernio.com/v2/media/create-media-upload.md), [list accounts](https://docs.zernio.com/v2/accounts/list-accounts.md), [idempotency](https://docs.zernio.com/guides/idempotency.md), [post lifecycle](https://docs.zernio.com/guides/post-lifecycle.md), [list posts](https://docs.zernio.com/v2/posts/list-posts.md), [validate a post](https://docs.zernio.com/v2/posts/validate-post.md), [jobs](https://docs.zernio.com/v2/jobs/get-job.md), [create a webhook](https://docs.zernio.com/v2/webhooks/create-webhook.md), [rate limits](https://docs.zernio.com/guides/rate-limits.md), [uploads](https://docs.zernio.com/guides/media-uploads.md), [scoped keys](https://docs.zernio.com/multi-tenant.md), [disconnect](https://docs.zernio.com/v2/accounts/delete-account.md), [account.disconnected](https://docs.zernio.com/webhooks/accounts/account-disconnected.md), [Instagram](https://docs.zernio.com/platforms/instagram.md), [LinkedIn](https://docs.zernio.com/platforms/linkedin.md) and its [media](https://docs.zernio.com/platforms/linkedin/media.md), [X](https://docs.zernio.com/platforms/twitter.md) |
| Buffer | [posts](https://developers.buffer.com/guides/posts-and-scheduling.md), [media](https://developers.buffer.com/guides/hosting-media.md), [limits](https://developers.buffer.com/guides/api-limits.md), [reference](https://developers.buffer.com/reference.md), [privacy](https://buffer.com/privacy) |
| Meta | [publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/), [access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels/), [video upload without a public URL](https://developers.facebook.com/docs/instagram-platform/content-publishing/resumable-uploads/), [webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks) |
| LinkedIn | [tiers and limits](https://learn.microsoft.com/en-us/linkedin/marketing/increasing-access), [Community Management](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview) |
| X | [rate limits](https://docs.x.com/x-api/fundamentals/rate-limits), [guidelines](https://docs.x.com/developer-guidelines) |
| Others | [Postiz API](https://docs.postiz.com/public-api/introduction.md), [Postiz webhooks](https://docs.postiz.com/general/automations/webhooks.md), [Mixpost API](https://docs.mixpost.app/api/reference/create-post), [Mixpost and LinkedIn](https://docs.mixpost.app/services/social/linked-in/community-management-api), [Ayrshare idempotency](https://www.ayrshare.com/docs/apis/post/overview.md) |
