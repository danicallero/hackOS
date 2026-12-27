import { addAbortSignal, type Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { campaignSentText } from "@hackos/shared/campaign-networks";
import {
  CAMPAIGN_PUBLICATION_WINDOW_MINUTES,
  type CampaignDeliveryDetail,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EDITION_CLOSED_CODE } from "@hackos/shared/editions";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { createAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { getObject } from "../../lib/storage.js";
import { AppError } from "../../runtime/errors.js";
import { captureError } from "../../runtime/logging.js";
import { runWithRequestContext } from "../../runtime/request-context.js";
import { lockDeliveryToSend } from "./deliveries.js";
import {
  cancelScheduledOfClosedEditions,
  claimNextPublication,
  extendLease,
  markPublishing,
  type PublicationClaim,
  type PublicationResult,
  recording,
  release,
  type SavedContent,
  settle,
} from "./publication-state.js";
import { type ChannelsNow, channelsNow } from "./social/channels.js";
import { socialProvider } from "./social/index.js";
import {
  CONFIGURATION_REASONS,
  type SentPost,
  type SocialFailureCode,
  type SocialMediaType,
  type SocialPost,
  type SocialProvider,
  SocialProviderError,
} from "./social/provider.js";

/** docs/campaigns/social-provider.md has the contract that this file follows (#1420). */

const QUEUE = "campaign-publications";
const TICK_MS = 5_000;
/** A slow upload must not make the next post late. */
const AT_ONCE = 3;
/** One file, with the two short calls around it: more than the connector's own limits. */
const UPLOAD_LEASE_SECONDS = 6 * 60;
/** Every file of a post, 25 MB at most, and what is asked between reading them and the call. */
const READ_TIMEOUT_MS = 30_000;
const READ_LEASE_SECONDS = 90;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const WINDOW_SECONDS = CAMPAIGN_PUBLICATION_WINDOW_MINUTES * MINUTE;
/** The provider's search may not find a post it has just taken. */
const TRUST_NOT_FOUND_AFTER = MINUTE;
const GIVE_UP_WAITING_AFTER = 24 * HOUR;
/** Zernio publishes what it holds if the account is connected again within 7 days. */
const STOP_LOOKING_AFTER = 8 * 24 * HOUR;

const secondsSince = (date: Date) => (Date.now() - date.getTime()) / 1000;
const secondsLeft = ({ publishAt }: PublicationClaim) => WINDOW_SECONDS - secondsSince(publishAt);
const isMissed = (claim: PublicationClaim) => secondsLeft(claim) <= 0;

/** After 1, 5 and 15 minutes, and then every hour. */
function nextLook(elapsed: number): number {
  const steps = [MINUTE, 5 * MINUTE, 15 * MINUTE];
  const next = steps.find((step) => step > elapsed + 1);
  return next ? Math.ceil(next - elapsed) : HOUR;
}

const failed = (error: string): PublicationResult => ({
  ...{ status: "failed", dueInSeconds: null },
  error,
});

type Checked = { delivery: CampaignDeliveryDetail } | { refusal: string };

/** Approval, files, results, channel, campaign, edition and permission, as they are now. */
async function checkToSend(
  client: PoolClient,
  claim: PublicationClaim,
  channels: ChannelsNow,
): Promise<Checked> {
  try {
    const delivery = await lockDeliveryToSend(client, claim.deliveryId, channels);
    if (delivery.revision !== claim.revision) {
      return { refusal: ERROR_REASONS.CAMPAIGN_DELIVERY_CHANGED };
    }
    const scheduler = createAuthorizationContext(claim.createdBy, client);
    return (await userHasCapability(scheduler, CAPABILITIES.CAMPAIGNS_SEND))
      ? { delivery }
      : { refusal: ERROR_REASONS.CAMPAIGN_PUBLICATION_UNAUTHORIZED };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const code = error.details?.code;
    return { refusal: typeof code === "string" ? code : error.code };
  }
}

/**
 * The last word before uploading and, with `content`, before calling the provider. Null when it
 * must not go on, with the reason already saved. The caller calls nobody until this returns, so
 * the locks are gone and the attempt is saved by then.
 */
async function proceed(
  claim: PublicationClaim,
  content: SavedContent | null,
): Promise<CampaignDeliveryDetail | null> {
  const channels = await channelsNow();
  return recording(async (client) => {
    const checked = isMissed(claim)
      ? { refusal: ERROR_REASONS.CAMPAIGN_PUBLICATION_MISSED }
      : await checkToSend(client, claim, channels);
    if ("refusal" in checked) {
      // One in doubt may be out already, so a refusal says nothing about it.
      const result = claim.calledAt ? stillInDoubt(claim) : failed(checked.refusal);
      await release(client, claim, result);
      return null;
    }
    return (await markPublishing(client, claim, content)) ? checked.delivery : null;
  });
}

async function openFile(assetId: number, signal?: AbortSignal): Promise<Readable> {
  const { rows } = await pool.query<{ storage_key: string }>(
    "SELECT storage_key FROM campaign_assets WHERE id = $1",
    [assetId],
  );
  const { Body } = await getObject(rows[0]?.storage_key ?? "", undefined, signal);
  return Body as Readable;
}

/** Null when the publication stopped being this worker's half way. */
async function upload(
  provider: SocialProvider,
  claim: PublicationClaim,
  { post, items }: CampaignDeliveryDetail,
): Promise<SavedContent | null> {
  if (!post) return null;
  const files: SavedContent["files"] = [];
  for (const { asset, altText } of items) {
    if (!(await extendLease(claim, UPLOAD_LEASE_SECONDS))) return null;
    const { id: assetId, sha256, sizeBytes } = asset;
    // `lockDeliveryToSend` has refused any type that the network does not take.
    const mimeType = asset.mimeType as SocialMediaType;
    const { reference } = await provider.uploadMedia({
      ...{ type: mimeType, size: sizeBytes },
      open: () => openFile(assetId),
    });
    files.push({ assetId, sha256, mimeType, sizeBytes, ...(altText && { altText }), reference });
  }
  return { ...post, files };
}

/**
 * Before `proceed` says that the provider is called: storage that fails or stalls then leaves a post
 * that certainly did not go out. Null when the publication stopped being this worker's.
 */
async function readFiles(
  { filesTravelWithPost }: SocialProvider,
  claim: PublicationClaim,
  { files }: SavedContent,
): Promise<Buffer[] | null> {
  if (!filesTravelWithPost) return [];
  if (!(await extendLease(claim, READ_LEASE_SECONDS))) return null;
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const read: Buffer[] = [];
  for (const { assetId } of files) {
    read.push(await buffer(addAbortSignal(signal, await openFile(assetId, signal))));
  }
  return read;
}

/** Right after `proceed` saved this same content. */
async function call(
  provider: SocialProvider,
  claim: PublicationClaim,
  { channel, placement, text, thread, mentions = [], files }: SavedContent,
  bytes: readonly Buffer[],
): Promise<void> {
  const post = await provider.publish({
    ...{ key: claim.key, channelId: channel.id, placement },
    text: campaignSentText({ text, mentions }),
    ...(mentions.length > 0 && { mentions: mentions.map(({ kind, id }) => ({ kind, id })) }),
    ...(thread && {
      thread: { title: thread.title, tagIds: thread.tags.map(({ id }) => id) },
    }),
    media: files.map(({ mimeType: type, reference, altText }, index) => ({
      ...{ type, reference, bytes: bytes[index] },
      ...(altText && { altText }),
    })),
    inDoubt: claim.calledAt !== null,
  });
  await settle(claim, learned({ ...claim, calledAt: new Date() }, post));
}

const FAILURES: Record<SocialFailureCode, ErrorReason> = {
  channel_disconnected: ERROR_REASONS.SOCIAL_CHANNEL_DISCONNECTED,
  content_rejected: ERROR_REASONS.SOCIAL_CONTENT_REJECTED,
  payment_required: ERROR_REASONS.SOCIAL_PAYMENT_REQUIRED,
  rate_limited: ERROR_REASONS.SOCIAL_RATE_LIMITED,
};

/** The provider certainly has nothing, so the post waits like any scheduled one. */
function waiting(claim: PublicationClaim, error: ErrorReason, retryAfter = 0): PublicationResult {
  const wait = Math.max(retryAfter, secondsSince(claim.publishAt) < 2 * MINUTE ? 30 : 2 * MINUTE);
  // Whoever is looking learns that it was missed on time, however long the provider says to wait.
  return {
    ...{ status: "scheduled", error },
    dueInSeconds: Math.min(wait, Math.max(0, Math.ceil(secondsLeft(claim)))),
  };
}

/** What an error of the first call, or of what goes before it, proves. */
function afterError(
  claim: PublicationClaim,
  { code, details }: SocialProviderError,
): PublicationResult {
  const { providerPostId, reason, retryAfterSeconds, configuration } = details;
  switch (code) {
    case "provider_not_configured":
      return waiting(claim, CONFIGURATION_REASONS[configuration?.problem ?? "refused"]);
    case "provider_unavailable":
      return waiting(claim, ERROR_REASONS.SOCIAL_PROVIDER_UNAVAILABLE, retryAfterSeconds);
    case "outcome_unknown":
    case "webhook_rejected":
      return { status: "unknown", dueInSeconds: TRUST_NOT_FOUND_AFTER, providerPostId };
    default:
      // With an id it is the network that refused it, after the provider had taken it.
      if (code === "rate_limited" && !providerPostId) {
        return waiting(claim, FAILURES[code], retryAfterSeconds);
      }
      return { ...failed(FAILURES[code]), reason, providerPostId };
  }
}

/** The same key and the same content, so a provider answers a repeated call with the post it has. */
async function send(
  provider: SocialProvider,
  claim: PublicationClaim,
  content: SavedContent,
): Promise<void> {
  const bytes = await readFiles(provider, claim, content);
  if (bytes && (await proceed(claim, content))) await call(provider, claim, content, bytes);
}

async function publish(claim: PublicationClaim): Promise<void> {
  if (isMissed(claim)) {
    await settle(claim, failed(ERROR_REASONS.CAMPAIGN_PUBLICATION_MISSED));
    return;
  }
  try {
    const provider = await socialProvider(claim.network);
    const delivery = await proceed(claim, null);
    if (!delivery) return;
    // A try that never reached the provider keeps its files there.
    const content = claim.content ?? (await upload(provider, claim, delivery));
    if (content) await send(provider, claim, content);
  } catch (error) {
    if (!(error instanceof SocialProviderError)) throw error;
    await settle(claim, afterError(claim, error));
  }
}

/** Nothing new: the next look, or a person when there is no use in looking any more. */
function stillInDoubt(claim: PublicationClaim): PublicationResult {
  const elapsed = claim.calledAt ? secondsSince(claim.calledAt) : 0;
  const isOver =
    elapsed > (claim.status === "published" ? GIVE_UP_WAITING_AFTER : STOP_LOOKING_AFTER);
  const dueInSeconds = isOver ? null : nextLook(elapsed);
  if (claim.status === "published") return { status: "published", dueInSeconds };
  const isWaiting = claim.status === "accepted" && elapsed <= GIVE_UP_WAITING_AFTER;
  return { status: isWaiting ? "accepted" : "unknown", dueInSeconds };
}

/** What the provider says about a post it has. */
function learned(
  claim: PublicationClaim,
  { providerPostId, state, url, failure }: SocialPost,
): PublicationResult {
  if (failure) {
    const { code, reason } = failure;
    return { ...failed(FAILURES[code]), reason, providerPostId };
  }
  // A failure without a reason proves nothing, and what is published stays so until it fails.
  const isKnown = claim.status !== "published" && state !== "failed";
  const status = isKnown ? state : claim.status;
  return { ...stillInDoubt({ ...claim, status }), providerPostId, url };
}

/** Only when the provider had time to find it, has no post of ours and the time is still right. */
const canSendAgain = ({ calledAt, providerPostId, ...claim }: PublicationClaim) =>
  calledAt !== null &&
  !providerPostId &&
  secondsSince(calledAt) >= TRUST_NOT_FOUND_AFTER &&
  !isMissed({ ...claim, calledAt, providerPostId });

const lastCall = ({ content, calledAt }: PublicationClaim): SentPost | undefined =>
  content && calledAt
    ? {
        ...{ channelId: content.channel.id, title: content.thread?.title },
        text: campaignSentText(content),
        ...{ files: content.files.length, at: calledAt },
      }
    : undefined;

async function reconcile(claim: PublicationClaim): Promise<void> {
  try {
    const provider = await socialProvider(claim.network);
    const { key, providerPostId } = claim;
    const result = await provider.findPost({ key, providerPostId, sent: lastCall(claim) });
    if (result.outcome === "found") {
      await settle(claim, learned(claim, result.post));
    } else if (result.outcome === "not_found" && claim.content && canSendAgain(claim)) {
      await send(provider, claim, claim.content);
    } else {
      await settle(claim, stillInDoubt(claim));
    }
  } catch (error) {
    if (!(error instanceof SocialProviderError)) throw error;
    await settle(claim, stillInDoubt(claim));
  }
}

/** Its worker died: after the call only the provider knows; before it, nothing was sent. */
async function recover(claim: PublicationClaim): Promise<void> {
  await settle(
    claim,
    claim.calledAt
      ? { status: "unknown", dueInSeconds: 0 }
      : { status: "scheduled", dueInSeconds: 0 },
  );
}

async function attend(claim: PublicationClaim): Promise<void> {
  try {
    await runWithRequestContext({ edition: claim.eventKey }, async () => {
      if (claim.status === "scheduled") await publish(claim);
      else if (claim.status === "publishing") await recover(claim);
      else await reconcile(claim);
    });
  } catch (error) {
    // The lease ends by itself, and what was saved before the failure says how to go on.
    captureError("worker", error, { queue: QUEUE, publicationId: claim.id });
  }
}

/**
 * One tick: attends whatever is due, a few at once, and most of what becomes due meanwhile, with
 * the rest for the next tick. `stopping` takes nothing new and finishes what has started.
 */
export async function processCampaignPublications(stopping?: AbortSignal): Promise<void> {
  await cancelScheduledOfClosedEditions(EDITION_CLOSED_CODE);
  const running = new Set<Promise<void>>();
  for (;;) {
    while (running.size < AT_ONCE && !stopping?.aborted) {
      const claim = await claimNextPublication();
      if (!claim) break;
      const work: Promise<void> = attend(claim).finally(() => running.delete(work));
      running.add(work);
    }
    if (running.size === 0) return;
    await Promise.race([...running, sleep(TICK_MS, undefined, { ref: false })]);
  }
}

registerWorker(QUEUE, (_job, _token, signal) => processCampaignPublications(signal));

export async function scheduleCampaignPublications(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE).add(
    QUEUE,
    {},
    { repeat: { every: TICK_MS }, jobId: QUEUE, removeOnComplete: true, removeOnFail: true },
  );
}
