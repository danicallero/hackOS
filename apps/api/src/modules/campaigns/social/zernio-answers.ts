import type { CampaignChannel, CampaignNetwork } from "@hackos/shared/campaigns";
import { z } from "zod";
import type { ProviderAnswer } from "./http.js";
import {
  type ConfigurationProblem,
  type SocialErrorCode,
  type SocialFailureCode,
  type SocialPost,
  type SocialPostState,
  SocialProviderError,
} from "./provider.js";

/** Shapes of https://zernio.com/openapi-v2.json, only with the fields hackOS reads (#1420). */
const account = z.object({
  id: z.string().min(1),
  platform: z.string(),
  profileId: z.string(),
  username: z.string(),
  displayName: z.string().nullable(),
  status: z.string(),
  platformStatus: z.string(),
  isActive: z.boolean(),
  needsReconnection: z.boolean(),
  profile: z.object({ id: z.string(), name: z.string() }).nullish(),
});
export type ZernioAccount = z.infer<typeof account>;

const leg = z.object({
  accountId: z.string(),
  status: z.string(),
  platformPostUrl: z.string().nullable(),
  error: z.object({ message: z.string(), category: z.string().nullable() }).nullable(),
});

const post = z.object({
  id: z.string().min(1),
  status: z.string(),
  externalId: z.string().nullable(),
  platforms: z.tuple([leg]),
});
export type ZernioPost = z.infer<typeof post>;

const page = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    pagination: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
  });

export const zernioAnswers = {
  account,
  accounts: page(account),
  post,
  posts: page(post),
  upload: z.object({ id: z.string().min(1), uploadUrl: z.url(), url: z.url() }),
  completedUpload: z.object({ url: z.url(), status: z.literal("completed") }),
};

export const ZERNIO_PLATFORMS: Record<CampaignNetwork, string> = {
  instagram: "instagram",
  linkedin: "linkedin",
  x: "twitter",
};

export function networkOf(platform: string): CampaignNetwork | undefined {
  const networks = Object.keys(ZERNIO_PLATFORMS) as CampaignNetwork[];
  return networks.find((network) => ZERNIO_PLATFORMS[network] === platform);
}

/** Reconnecting also clears a restriction, which Zernio reports apart from the connection. */
export function isConnected(found: ZernioAccount): boolean {
  return (
    found.status === "connected" &&
    found.isActive &&
    !found.needsReconnection &&
    found.platformStatus === "active"
  );
}

export function toChannel(found: ZernioAccount): CampaignChannel | null {
  const network = networkOf(found.platform);
  if (!network) return null;
  return {
    id: found.id,
    network,
    name: found.displayName?.trim() || found.username,
    status: isConnected(found) ? "connected" : "needs_reconnection",
  };
}

const REASON_LENGTH = 500;

export function cleanReason(message: string): string | null {
  const text = message.replace(/\p{Cc}+/gu, " ").trim();
  return text === "" ? null : text.slice(0, REASON_LENGTH);
}

/**
 * Only the categories where the network answered with a refusal. A network's 5xx (`platform_error`),
 * a fault at Zernio or an unclassified one can follow a post that did go out.
 */
const REFUSED_BY_NETWORK = new Map<string, SocialFailureCode>([
  ["auth_expired", "channel_disconnected"],
  ["account_issue", "channel_disconnected"],
  ["user_content", "content_rejected"],
  ["platform_rejected", "content_rejected"],
  ["user_abuse", "rate_limited"],
  ["platform_rate_limit", "rate_limited"],
  ["quota_exhausted", "rate_limited"],
]);

/** `cancelled` is missing on purpose: Zernio also uses it for a post removed after publishing. */
const LEG_STATES = new Map<string, SocialPostState>([
  ["pending", "accepted"],
  ["processing", "accepted"],
  ["uploading", "accepted"],
  ["published", "published"],
]);

function httpsUrl(value: string | null): string | null {
  return value?.startsWith("https://") ? value : null;
}

export function toSocialPost(found: ZernioPost): SocialPost {
  const [target] = found.platforms;
  const base = { providerPostId: found.id, url: httpsUrl(target.platformPostUrl) };
  if (target.status !== "failed") {
    return { ...base, state: LEG_STATES.get(target.status) ?? "unknown", failure: null };
  }
  const code = REFUSED_BY_NETWORK.get(target.error?.category ?? "");
  if (!code) return { ...base, state: "unknown", failure: null };
  const reason = cleanReason(target.error?.message ?? "");
  return { ...base, state: "failed", failure: { code, reason } };
}

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export function zernioErrorCode(answer: ProviderAnswer): string | undefined {
  return errorBody.safeParse(answer.body).data?.error.code;
}

const REFUSED_KEY: ConfigurationProblem = { variable: "ZERNIO_API_KEY", problem: "refused" };
const REFUSED_PROFILE: ConfigurationProblem = {
  variable: "ZERNIO_PROFILE_ID",
  problem: "refused",
};

/**
 * The answers documented as a refusal before anything is saved, as `status code` pairs from
 * https://docs.zernio.com/v2/errors. Whatever is not here proves nothing: `platform_api_error` and
 * every 5xx are left out on purpose.
 */
const REFUSALS = new Map<string, SocialErrorCode | ConfigurationProblem>([
  ["400 invalid_field_value", "content_rejected"],
  ["400 invalid_json_body", "content_rejected"],
  ["400 missing_required_field", "content_rejected"],
  ["400 unknown_field", "content_rejected"],
  ["400 linkedin_mentions_invalid", "content_rejected"],
  ["400 linkedin_mentions_limit_exceeded", "content_rejected"],
  ["400 media_empty_or_corrupt", "content_rejected"],
  ["400 platform_not_supported", "content_rejected"],
  ["409 duplicate_content", "content_rejected"],
  ["413 payload_too_large", "content_rejected"],
  ["400 account_notification_only", "channel_disconnected"],
  ["401 reconnect_required", "channel_disconnected"],
  ["403 account_not_enabled_for_posting", "channel_disconnected"],
  ["403 account_read_only", "channel_disconnected"],
  ["404 account_not_found", "channel_disconnected"],
  ["409 account_parked", "channel_disconnected"],
  ["409 account_reconnect_required", "channel_disconnected"],
  ["412 account_scope_missing", "channel_disconnected"],
  ["422 account_restricted", "channel_disconnected"],
  ["402 account_deletion_scheduled", "payment_required"],
  ["402 insufficient_balance", "payment_required"],
  ["402 invalid_resource_state", "payment_required"],
  ["402 payment_required", "payment_required"],
  ["402 usage_limit_reached", "payment_required"],
  ["429 rate_limited", "rate_limited"],
  ["401 invalid_credentials", REFUSED_KEY],
  ["403 insufficient_permissions", REFUSED_KEY],
  ["404 profile_not_found", REFUSED_PROFILE],
]);

/** `otherwise` is what an answer that proves nothing means for the operation. */
export function refusalError(
  answer: ProviderAnswer,
  otherwise: "outcome_unknown" | "provider_unavailable",
): SocialProviderError {
  const { retryAfterSeconds } = answer;
  const parsed = errorBody.safeParse(answer.body).data?.error;
  const refusal = REFUSALS.get(`${answer.status} ${parsed?.code}`);
  if (typeof refusal === "object") {
    return new SocialProviderError("provider_not_configured", { configuration: refusal });
  }
  return new SocialProviderError(refusal ?? otherwise, {
    retryAfterSeconds,
    reason: refusal && parsed ? cleanReason(parsed.message) : null,
  });
}
