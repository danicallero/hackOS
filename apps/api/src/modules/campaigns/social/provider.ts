import type { IncomingHttpHeaders } from "node:http";
import type { Readable } from "node:stream";
import type { CampaignChannel, CampaignMention, CampaignPlacement } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";

/** What hackOS needs from whoever publishes for it: docs/features/campaigns/social-provider.md (#1420). */
export interface SocialProvider {
  /** It takes the files inside the post, so `publish` needs their `bytes`. */
  readonly filesTravelWithPost?: true;
  listChannels(): Promise<CampaignChannel[]>;
  uploadMedia(file: SocialUpload): Promise<SocialMedia>;
  publish(input: PublishInput): Promise<PublishedPost>;
  findPost(query: FindPostQuery): Promise<FindPostResult>;
  /**
   * Whose profile that address is, to name it in a post. `unknown` when the network does not say, and
   * `refused` when it does not let this channel look people up.
   */
  findAccount?(query: {
    channelId: string;
    url: string;
  }): Promise<CampaignMention | "unknown" | "refused">;
  /**
   * Only where the network lets us change what is out. It ends the same when it is asked twice, so
   * after an `outcome_unknown` it can be asked again. `gone` when somebody deleted the post.
   */
  correct?(input: CorrectInput): Promise<"corrected" | "gone">;
}

/** Apart, because not every provider tells what happens to a post. */
export interface SocialWebhookReader {
  readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): SocialWebhookEvent;
}

export const SOCIAL_MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
] as const;
export type SocialMediaType = (typeof SOCIAL_MEDIA_TYPES)[number];

export const MEDIA_EXTENSIONS: Record<SocialMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
};

export interface SocialUpload {
  type: SocialMediaType;
  size: number;
  /** Called once, when the provider is ready for the bytes. */
  open: () => Promise<Readable>;
}

/** Save it with the attempt: a retry must send the same reference, never a new upload. */
export interface SocialMedia {
  type: SocialMediaType;
  reference: string;
}

export interface PublishInput {
  /** One random UUID per attempt, saved before the first call. */
  key: string;
  channelId: string;
  placement: CampaignPlacement;
  text: string;
  /** Only in a forum. */
  thread?: { title: string; tagIds: string[] };
  /**
   * In Discord, who is notified: `text` already names them, and anyone else it names is not. On
   * LinkedIn, the accounts that `text` names as `@` and their name.
   */
  mentions?: CampaignMention[];
  /** `bytes` only for a provider whose files travel with the post, read before calling it. */
  media: (SocialMedia & { altText?: string; bytes?: Buffer })[];
  /**
   * True when an earlier call with this key may have published. A refusal then says nothing about
   * that call, so every error comes back as `outcome_unknown`.
   */
  inDoubt: boolean;
}

/** The whole text again. The files and who is notified stay as they were published. */
export type CorrectInput = Pick<PublishInput, "channelId" | "text" | "mentions"> & {
  providerPostId: string;
  /** Only in a forum. */
  title?: string;
};

/** What the last call said, for a provider that cannot search by our key. */
export interface SentPost {
  channelId: string;
  text: string;
  title?: string;
  files: number;
  at: Date;
}

export interface FindPostQuery {
  key: string;
  providerPostId?: string | null;
  sent?: SentPost;
}

export type SocialPostState = "accepted" | "published" | "failed" | "unknown";

export interface SocialPost {
  providerPostId: string;
  state: SocialPostState;
  url: string | null;
  /** Only when `failed`. */
  failure: { code: SocialFailureCode; reason: string | null } | null;
}

export type PublishedPost = SocialPost & { state: "accepted" | "published" };

export type FindPostResult =
  | { outcome: "found"; post: SocialPost }
  | { outcome: "not_found" }
  | { outcome: "inconclusive" };

export interface SocialWebhookEvent {
  id: string;
  /** Null when the event is not about a post of ours. Its state is read with `findPost`. */
  post: { providerPostId: string; key: string | null } | null;
}

/** Why a post certainly was not published. */
export type SocialFailureCode =
  | "channel_disconnected"
  | "content_rejected"
  | "payment_required"
  | "rate_limited";

export const FAILURE_REASONS: Record<SocialFailureCode, ErrorReason> = {
  channel_disconnected: ERROR_REASONS.SOCIAL_CHANNEL_DISCONNECTED,
  content_rejected: ERROR_REASONS.SOCIAL_CONTENT_REJECTED,
  payment_required: ERROR_REASONS.SOCIAL_PAYMENT_REQUIRED,
  rate_limited: ERROR_REASONS.SOCIAL_RATE_LIMITED,
};

export type SocialErrorCode =
  | SocialFailureCode
  | "provider_not_configured"
  | "provider_unavailable"
  | "outcome_unknown"
  | "webhook_rejected";

export type ConfigurationProblem =
  | {
      variable:
        | "DISCORD_BOT_TOKEN"
        | "DISCORD_CLIENT_SECRET"
        | "ZERNIO_API_KEY"
        | "ZERNIO_PROFILE_ID"
        | "ZERNIO_WEBHOOK_SECRET";
      problem: "missing" | "refused" | "other_environment";
    }
  /** The edition has to choose it, not the deployment. */
  | { variable?: undefined; problem: "server_not_chosen" };

export const CONFIGURATION_REASONS: Record<ConfigurationProblem["problem"], ErrorReason> = {
  missing: ERROR_REASONS.SOCIAL_PROVIDER_NOT_CONFIGURED,
  refused: ERROR_REASONS.SOCIAL_PROVIDER_REFUSED,
  other_environment: ERROR_REASONS.SOCIAL_PROVIDER_REFUSED,
  server_not_chosen: ERROR_REASONS.DISCORD_SERVER_NOT_CHOSEN,
};

interface SocialErrorDetails {
  retryAfterSeconds?: number;
  /** The provider's own words, for the person who has to fix it. May quote the post: never log it. */
  reason?: string | null;
  providerPostId?: string;
  configuration?: ConfigurationProblem;
}

const MESSAGES: Record<SocialErrorCode, string> = {
  channel_disconnected: "The social channel has to be connected again",
  content_rejected: "The social provider refused the content",
  payment_required: "The social provider needs a payment",
  rate_limited: "The social provider asks to wait",
  provider_not_configured: "The social provider is not configured",
  provider_unavailable: "The social provider cannot be reached",
  outcome_unknown: "The post may or may not be published",
  webhook_rejected: "The webhook delivery is not valid",
};

const REASON_LENGTH = 500;

export function cleanReason(message: string): string | null {
  const text = message.replace(/\p{Cc}+/gu, " ").trim();
  return text === "" ? null : text.slice(0, REASON_LENGTH);
}

/** Its message never carries the provider's text, a URL or a secret. */
export class SocialProviderError extends Error {
  constructor(
    public readonly code: SocialErrorCode,
    public readonly details: SocialErrorDetails = {},
  ) {
    super(MESSAGES[code]);
    this.name = "SocialProviderError";
  }
}
