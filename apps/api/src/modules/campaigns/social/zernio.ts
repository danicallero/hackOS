import { randomUUID } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { campaignTextParts } from "@hackos/shared/campaign-mentions";
import { campaignFilesProblem } from "@hackos/shared/campaign-networks";
import type { CampaignChannel } from "@hackos/shared/campaigns";
import { z } from "zod";
import { askProvider, NotSentError, type ProviderAnswer, type ProviderRequest } from "./http.js";
import {
  type FindPostResult,
  MEDIA_EXTENSIONS,
  type PublishedPost,
  type PublishInput,
  type SocialMedia,
  type SocialMediaType,
  type SocialProvider,
  SocialProviderError,
  type SocialUpload,
  type SocialWebhookEvent,
  type SocialWebhookReader,
} from "./provider.js";
import { verifyStandardWebhook } from "./standard-webhook.js";
import {
  isConnected,
  LOOKUP_REFUSED,
  networkOf,
  refusalError,
  toChannel,
  toSocialPost,
  UNKNOWN_PROFILE,
  ZERNIO_PLATFORMS,
  type ZernioAccount,
  type ZernioNetwork,
  type ZernioPost,
  zernioAnswers,
  zernioErrorCode,
} from "./zernio-answers.js";

export interface ZernioSettings {
  apiUrl: string;
  apiKey: string;
  profileId: string;
  /** The name the profile must have at Zernio, so another environment's key is refused. */
  profileName: string;
  webhookSecret: string | undefined;
  callTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

const CALL_TIMEOUT_MS = 15_000;
/** 100 MB, the largest video hackOS accepts, at about 3 Mbit/s. */
const UPLOAD_TIMEOUT_MS = 5 * 60_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;

/** The events about our own posts; `post.external.*` are posts made outside Zernio. */
const POST_EVENTS = new Set([
  "post.published",
  "post.failed",
  "post.partial",
  "post.cancelled",
  "post.platform.published",
  "post.platform.failed",
  "post.platform.deleted",
]);

const webhookEvent = z.object({
  id: z.string(),
  type: z.string(),
  test: z.boolean().optional(),
  data: z.object({
    object: z.object({ id: z.string(), externalId: z.string().nullish() }).loose(),
  }),
});

const isVideo = (media: { type: SocialMediaType }) => media.type.startsWith("video/");

/** Zernio picks the format from the media, so a wrong pair would publish something else. */
function fitsPlacement(network: ZernioNetwork, { placement, media }: PublishInput): boolean {
  const kinds = media.map((file) => (isVideo(file) ? "video" : "image"));
  return campaignFilesProblem(network, placement, kinds) === null;
}

/** Its markup, published as written: https://docs.zernio.com/platforms/linkedin.md#mentions */
const withAccounts = ({ text, mentions }: PublishInput) =>
  campaignTextParts(text, mentions)
    .map((part) => (part.mention ? `@[${part.mention.name}](${part.mention.id})` : part.text))
    .join("");

function postBody(network: ZernioNetwork, input: PublishInput) {
  return {
    publishNow: true,
    externalId: input.key,
    ...(input.text === "" ? {} : { content: withAccounts(input) }),
    mediaItems: input.media.map((media) => ({
      type: isVideo(media) ? "video" : "image",
      url: media.reference,
      ...(media.altText ? { altText: media.altText } : {}),
    })),
    platforms: [
      {
        platform: ZERNIO_PLATFORMS[network],
        accountId: input.channelId,
        ...(input.placement === "story" ? { platformOptions: { contentType: "story" } } : {}),
      },
    ],
  };
}

/** Zernio's API v2 behind the contract of docs/features/campaigns/social-provider.md (#1420). */
export function createZernioProvider(
  settings: ZernioSettings,
): SocialProvider & SocialWebhookReader {
  const callTimeoutMs = settings.callTimeoutMs ?? CALL_TIMEOUT_MS;

  async function ask(
    operation: string,
    whenUnanswered: "outcome_unknown" | "provider_unavailable",
    request: Pick<ProviderRequest, "method"> & { path: string; key?: string; json?: unknown },
  ): Promise<ProviderAnswer> {
    try {
      const answer = await askProvider({
        method: request.method,
        url: `${settings.apiUrl}${request.path}`,
        headers: {
          authorization: `Bearer ${settings.apiKey}`,
          accept: "application/json",
          ...(request.key ? { "idempotency-key": request.key } : {}),
          ...(request.json ? { "content-type": "application/json" } : {}),
        },
        body: request.json ? JSON.stringify(request.json) : undefined,
        timeoutMs: callTimeoutMs,
        secret: settings.apiKey,
      });
      if (answer.status >= 200 && answer.status < 300) return answer;
      logFailure(operation, `HTTP ${answer.status} ${loggable(zernioErrorCode(answer))}`);
      return answer;
    } catch (error) {
      logFailure(operation, (error as Error).message);
      const code = error instanceof NotSentError ? "provider_unavailable" : whenUnanswered;
      throw new SocialProviderError(code);
    }
  }

  /** For everything but publishing: an answer nobody can use is only a provider that is down. */
  async function read<T>(
    operation: string,
    schema: z.ZodType<T>,
    request: Parameters<typeof ask>[2],
  ): Promise<T> {
    const answer = await ask(operation, "provider_unavailable", request);
    if (answer.status < 200 || answer.status >= 300) {
      throw refusalError(answer, "provider_unavailable");
    }
    const parsed = schema.safeParse(answer.body);
    if (parsed.success) return parsed.data;
    logFailure(operation, "unexpected answer");
    throw new SocialProviderError("provider_unavailable");
  }

  /** Follows the pages, which may be empty before the last one. `complete` is false past the cap. */
  async function readPages<T>(
    operation: string,
    schema: z.ZodType<{ data: T[]; pagination: { nextCursor: string | null; hasMore: boolean } }>,
    path: string,
    query: Record<string, string>,
  ): Promise<{ items: T[]; complete: boolean }> {
    const items: T[] = [];
    const search = new URLSearchParams({ ...query, limit: String(PAGE_SIZE) });
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = await read(operation, schema, { method: "GET", path: `${path}?${search}` });
      items.push(...answer.data);
      if (!answer.pagination.hasMore) return { items, complete: true };
      if (!answer.pagination.nextCursor) break;
      search.set("cursor", answer.pagination.nextCursor);
    }
    return { items, complete: false };
  }

  function assertOwnProfile(account: ZernioAccount): void {
    const { profile } = account;
    if (profile?.id === settings.profileId && profile.name === settings.profileName) return;
    throw new SocialProviderError("provider_not_configured", {
      configuration: { variable: "ZERNIO_PROFILE_ID", problem: "other_environment" },
    });
  }

  async function publishableNetwork(input: PublishInput): Promise<ZernioNetwork> {
    const account = await read("check channel", zernioAnswers.account, {
      method: "GET",
      path: `/accounts/${encodeURIComponent(input.channelId)}?include=profile`,
    });
    assertOwnProfile(account);
    if (!isConnected(account)) throw new SocialProviderError("channel_disconnected");
    const network = networkOf(account.platform);
    if (!network || !fitsPlacement(network, input)) {
      throw new SocialProviderError("content_rejected");
    }
    return network;
  }

  async function sendPost(input: PublishInput): Promise<ProviderAnswer> {
    try {
      const network = await publishableNetwork(input);
      const answer = await ask("publish", "outcome_unknown", {
        method: "POST",
        path: "/posts",
        key: input.key,
        json: postBody(network, input),
      });
      if (answer.status >= 200 && answer.status < 300) return answer;
      throw refusalError(answer, "outcome_unknown");
    } catch (error) {
      if (!input.inDoubt || !(error instanceof SocialProviderError)) throw error;
      const { retryAfterSeconds } = error.details;
      throw new SocialProviderError("outcome_unknown", { retryAfterSeconds });
    }
  }

  function publishedPost(answer: ProviderAnswer, input: PublishInput): PublishedPost {
    const found = zernioAnswers.post.safeParse(answer.body).data;
    if (!found || !isAttempt(found, input.key)) {
      logFailure("publish", "unexpected answer");
      throw new SocialProviderError("outcome_unknown");
    }
    const post = toSocialPost(found);
    const { providerPostId, state, failure } = post;
    if (state === "accepted" || state === "published") return { ...post, state };
    throw new SocialProviderError(failure?.code ?? "outcome_unknown", {
      providerPostId,
      reason: failure?.reason,
    });
  }

  async function findById(key: string, providerPostId: string): Promise<FindPostResult> {
    const answer = await ask("find post", "provider_unavailable", {
      method: "GET",
      path: `/posts/${encodeURIComponent(providerPostId)}`,
    });
    // Zernio did have it, so a 404 is a post removed there: it does not say it was not published.
    if (answer.status === 404) return { outcome: "inconclusive" };
    if (answer.status !== 200) throw refusalError(answer, "provider_unavailable");
    const found = zernioAnswers.post.safeParse(answer.body).data;
    return found && isAttempt(found, key)
      ? { outcome: "found", post: toSocialPost(found) }
      : { outcome: "inconclusive" };
  }

  async function findByKey(key: string): Promise<FindPostResult> {
    const { items, complete } = await readPages("find post", zernioAnswers.posts, "/posts", {
      externalId: key,
      includeHidden: "true",
    });
    const [first, ...others] = items;
    if (first && others.length === 0 && isAttempt(first, key)) {
      return { outcome: "found", post: toSocialPost(first) };
    }
    return { outcome: !first && complete ? "not_found" : "inconclusive" };
  }

  return {
    async listChannels(): Promise<CampaignChannel[]> {
      const { items, complete } = await readPages(
        "list channels",
        zernioAnswers.accounts,
        "/accounts",
        {
          profileId: settings.profileId,
          platforms: Object.values(ZERNIO_PLATFORMS).join(","),
          excludeHidden: "true",
          include: "profile",
        },
      );
      if (!complete) throw new SocialProviderError("provider_unavailable");
      items.forEach(assertOwnProfile);
      return items.map(toChannel).filter((channel) => channel !== null);
    },

    async uploadMedia(file: SocialUpload): Promise<SocialMedia> {
      // Zernio gets a neutral name: ours may say what is about to be announced.
      const upload = await read("start upload", zernioAnswers.upload, {
        method: "POST",
        path: "/media/uploads",
        key: randomUUID(),
        json: {
          filename: `media.${MEDIA_EXTENSIONS[file.type]}`,
          contentType: file.type,
          size: file.size,
        },
      });
      if (new URL(upload.uploadUrl).protocol !== new URL(settings.apiUrl).protocol) {
        throw new SocialProviderError("provider_unavailable");
      }
      const body = await file.open();
      try {
        // The address is already signed: the key must not travel to the storage behind it.
        const { status } = await askProvider({
          method: "PUT",
          url: upload.uploadUrl,
          headers: { "content-type": file.type, "content-length": String(file.size) },
          body,
          timeoutMs: settings.uploadTimeoutMs ?? UPLOAD_TIMEOUT_MS,
        });
        if (status !== 200) throw new Error(`HTTP ${status}`);
      } catch (error) {
        logFailure("send file", (error as Error).message);
        throw new SocialProviderError("provider_unavailable");
      } finally {
        body.destroy();
      }
      const { url } = await read("complete upload", zernioAnswers.completedUpload, {
        method: "POST",
        path: `/media/uploads/${encodeURIComponent(upload.id)}/complete`,
      });
      return { type: file.type, reference: url };
    },

    async publish(input: PublishInput): Promise<PublishedPost> {
      return publishedPost(await sendPost(input), input);
    },

    async findPost({ key, providerPostId }): Promise<FindPostResult> {
      return providerPostId ? findById(key, providerPostId) : findByKey(key);
    },

    async findAccount({ channelId, url }) {
      const answer = await ask("find account", "provider_unavailable", {
        method: "GET",
        path: `/accounts/${encodeURIComponent(channelId)}/profile-lookups?${new URLSearchParams({ url })}`,
      });
      if (answer.status !== 200) {
        const code = zernioErrorCode(answer) ?? "";
        if (UNKNOWN_PROFILE.has(code)) return "unknown";
        if (LOOKUP_REFUSED.has(code)) return "refused";
        throw refusalError(answer, "provider_unavailable");
      }
      const found = zernioAnswers.linkedinProfile.safeParse(answer.body).data;
      if (!found) {
        logFailure("find account", "unexpected answer");
        throw new SocialProviderError("provider_unavailable");
      }
      const kind = found.type === "person" ? "member" : "company";
      return { kind, id: found.urn, name: found.displayName };
    },

    readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): SocialWebhookEvent {
      if (!settings.webhookSecret) {
        throw new SocialProviderError("provider_not_configured", {
          configuration: { variable: "ZERNIO_WEBHOOK_SECRET", problem: "missing" },
        });
      }
      const id = verifyStandardWebhook(rawBody, headers, settings.webhookSecret);
      const event = parseEvent(rawBody);
      if (event?.id !== id) throw new SocialProviderError("webhook_rejected");
      if (event.test || !POST_EVENTS.has(event.type)) return { id, post: null };
      const { object } = event.data;
      return { id, post: { providerPostId: object.id, key: object.externalId ?? null } };
    },
  };
}

function isAttempt(found: ZernioPost, key: string): boolean {
  return found.externalId === key;
}

function parseEvent(rawBody: Buffer) {
  try {
    return webhookEvent.safeParse(JSON.parse(rawBody.toString("utf8"))).data;
  } catch {
    return undefined;
  }
}

/** The code comes from outside, so it is logged only when it looks like one. */
function loggable(code: string | undefined): string {
  return code && /^\w{1,60}$/.test(code) ? code : "";
}

function logFailure(operation: string, cause: string): void {
  console.error(`[social] ${operation} failed: ${cause}`);
}
