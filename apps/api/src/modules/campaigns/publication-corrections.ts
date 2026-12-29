import { campaignPostProblems, campaignSentText } from "@hackos/shared/campaign-networks";
import {
  type CampaignDeliveryDetail,
  type CampaignPublication,
  type CampaignPublishedContent,
  isCorrectable,
  withCorrection,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  AppError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../runtime/errors.js";
import { findDelivery } from "./deliveries.js";
import { deliveryNotReady } from "./delivery-errors.js";
import { CORRECTION_SECONDS, readPublication, recording } from "./publication-state.js";
import type { CorrectPublicationInput, PublicationParams } from "./schemas.js";
import { getCampaign, lockActiveCampaign } from "./service.js";
import { socialUnavailable } from "./social/channels.js";
import { socialProvider } from "./social/index.js";
import { FAILURE_REASONS, type SocialProvider, SocialProviderError } from "./social/provider.js";

const notFound = () =>
  new NotFoundError("Publication not found", {
    code: ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_FOUND,
  });

const notCorrectable = () =>
  new ConflictError("The post cannot be corrected", {
    code: ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_CORRECTABLE,
  });

const correctedMeanwhile = () =>
  new ConflictError("Somebody else has corrected the post, or is doing it now", {
    code: ERROR_REASONS.CAMPAIGN_PUBLICATION_CORRECTED,
  });

type Corrected = CampaignPublication & {
  content: CampaignPublishedContent;
  providerPostId: string;
};

function assertCorrectable(publication: CampaignPublication): asserts publication is Corrected {
  if (!isCorrectable(publication)) throw notCorrectable();
}

/** What the post will say, once the network would take it. */
function contentToSend(
  { content }: Corrected,
  { items }: CampaignDeliveryDetail,
  { text, title }: CorrectPublicationInput,
): CampaignPublishedContent {
  if ((content.thread === undefined) !== (title === undefined)) throw notCorrectable();
  const post = {
    ...content,
    text,
    ...(content.thread && { thread: { ...content.thread, title: title ?? "" } }),
  };
  const problems = campaignPostProblems({
    ...post,
    network: content.channel.network,
    files: items.map(({ asset, altText }) => ({ ...asset, altText })),
  });
  if (problems.length > 0) throw deliveryNotReady(problems);
  return post;
}

type Trace = "requested" | "refused" | "unknown";

const trace = (
  client: PoolClient,
  actorId: number,
  { id: campaignId, deliveryId, publicationId }: PublicationParams,
  action: "publication_corrected" | `publication_correction_${Trace}`,
) =>
  audit(client, {
    ...{ actorId, entityType: "campaign_delivery", entityId: deliveryId, action },
    after: { campaignId, publicationId },
  });

/** Saved and audited (H53) before the network is asked. Null when the post already says that. */
async function writeIntent(
  client: PoolClient,
  actorId: number,
  params: PublicationParams,
  { text, title, basedOn }: CorrectPublicationInput,
): Promise<number | null> {
  const { deliveryId, publicationId } = params;
  await client.query("SELECT 1 FROM campaign_publications WHERE id = $1 FOR UPDATE", [
    publicationId,
  ]);
  const publication = await readPublication(client, { deliveryId, publicationId });
  if (!publication) throw notFound();
  assertCorrectable(publication);
  const { correction, content } = publication;
  const { rowCount: running } = await client.query(
    `SELECT 1 FROM campaign_publication_corrections
      WHERE publication_id = $1 AND is_confirmed IS NULL
        AND created_at > now() - interval '1 second' * $2`,
    [publicationId, CORRECTION_SECONDS],
  );
  if (running || (correction?.id ?? null) !== basedOn) throw correctedMeanwhile();
  const now = withCorrection(content, correction);
  const isSame = now.text === text && now.thread?.title === title;
  if (isSame && correction?.isConfirmed !== false) return null;
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO campaign_publication_corrections (publication_id, text, title, created_by)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [publicationId, text, title ?? null, actorId],
  );
  await trace(client, actorId, params, "publication_correction_requested");
  return rows[0]?.id ?? null;
}

const forget = (actorId: number, correctionId: number, params: PublicationParams) =>
  recording(async (client) => {
    await client.query("DELETE FROM campaign_publication_corrections WHERE id = $1", [
      correctionId,
    ]);
    await trace(client, actorId, params, "publication_correction_refused");
  });

/** The edition can close while the network answers, and what it did has to be known all the same. */
const settle = (
  actorId: number,
  correctionId: number,
  params: PublicationParams,
  isConfirmed: boolean,
) =>
  recording(async (client) => {
    await client.query(
      "UPDATE campaign_publication_corrections SET is_confirmed = $2 WHERE id = $1",
      [correctionId, isConfirmed],
    );
    const action = isConfirmed ? "publication_corrected" : "publication_correction_unknown";
    await trace(client, actorId, params, action);
  });

function refusal(error: SocialProviderError) {
  const { code, details } = error;
  if (code === "rate_limited") {
    const body = { code: FAILURE_REASONS[code] };
    return new ServiceUnavailableError("Too many corrections", body, details.retryAfterSeconds);
  }
  if (code === "channel_disconnected" || code === "content_rejected") {
    return new ConflictError("The network refused the correction", {
      code: FAILURE_REASONS[code],
      ...(details.reason && { reason: details.reason }),
    });
  }
  return socialUnavailable(error);
}

type Correct = NonNullable<SocialProvider["correct"]>;

/** Whether the network says that it did it. Anything else that is certain is thrown. */
async function ask(correct: Correct, input: Parameters<Correct>[0]): Promise<boolean> {
  let outcome: Awaited<ReturnType<Correct>>;
  try {
    outcome = await correct(input);
  } catch (error) {
    if (!(error instanceof SocialProviderError)) throw error;
    if (error.code === "outcome_unknown") return false;
    throw refusal(error);
  }
  if (outcome === "corrected") return true;
  throw new ConflictError("The post is not on the network any more", {
    code: ERROR_REASONS.CAMPAIGN_PUBLICATION_GONE,
  });
}

/**
 * #1420, H53: changes the text of what is already out, without a second post or another notification.
 * The network is asked outside of any transaction, so the intent is saved before.
 */
export async function correctPublication(
  actorId: number,
  params: PublicationParams,
  input: CorrectPublicationInput,
): Promise<CampaignPublication> {
  await getCampaign(actorId, params.id);
  const delivery = await findDelivery(pool, params, null);
  const found = await readPublication(pool, params);
  if (!found) throw notFound();
  assertCorrectable(found);
  const post = contentToSend(found, delivery, input);
  const { correct } = await socialProvider(post.channel.network).catch((error) => {
    throw error instanceof SocialProviderError ? socialUnavailable(error) : error;
  });
  if (!correct) throw notCorrectable();
  const correctionId = await withTransaction(async (client) => {
    await lockActiveCampaign(client, actorId, params.id);
    return writeIntent(client, actorId, params, input);
  });
  if (correctionId !== null) {
    const isConfirmed = await ask(correct, {
      ...{ providerPostId: found.providerPostId, channelId: post.channel.id },
      ...{ text: campaignSentText(post), mentions: post.mentions, title: post.thread?.title },
    }).catch(async (error) => {
      if (error instanceof AppError) await forget(actorId, correctionId, params);
      throw error;
    });
    await settle(actorId, correctionId, params, isConfirmed);
  }
  return (await readPublication(pool, params)) as CampaignPublication;
}
