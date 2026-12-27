import type { IncomingHttpHeaders } from "node:http";
import type { Readable } from "node:stream";
import type { CampaignChannel, CampaignPlacement } from "@hackos/shared/campaigns";

/** What hackOS needs from whoever publishes for it: docs/campaigns/social-provider.md (#1420). */
export interface SocialProvider {
  listChannels(): Promise<CampaignChannel[]>;
  uploadMedia(file: SocialUpload): Promise<SocialMedia>;
  publish(input: PublishInput): Promise<PublishedPost>;
  findPost(query: { key: string; providerPostId?: string | null }): Promise<FindPostResult>;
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
  media: (SocialMedia & { altText?: string })[];
  /**
   * True when an earlier call with this key may have published. A refusal then says nothing about
   * that call, so every error comes back as `outcome_unknown`.
   */
  inDoubt: boolean;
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

export type SocialErrorCode =
  | SocialFailureCode
  | "provider_not_configured"
  | "provider_unavailable"
  | "outcome_unknown"
  | "webhook_rejected";

export interface ConfigurationProblem {
  variable: "ZERNIO_API_KEY" | "ZERNIO_PROFILE_ID" | "ZERNIO_WEBHOOK_SECRET";
  problem: "missing" | "refused" | "other_environment";
}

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
