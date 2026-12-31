import { randomUUID } from "node:crypto";
import {
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
  campaignOutputFormat,
} from "@hackos/shared/campaign-render";
import type { CampaignPieceVariant, CampaignRender } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { PoolClient } from "pg";
import { pool } from "../../db/pool.js";
import { renderFilesPrefix, safeFileStem } from "../../lib/profile-files.js";
import { getObjectIfPresent, stageObject } from "../../lib/storage.js";
import { ServiceUnavailableError } from "../../runtime/errors.js";
import type { FileFacts } from "./asset-files.js";
import { insertAsset, recordCampaignFile } from "./assets.js";
import type { DrawnCompany } from "./companies.js";
import { type MadeFile, RenderFailure } from "./render-client.js";
import { completeRender, type RenderLease } from "./render-state.js";

export interface RenderTask extends Pick<CampaignRender, "id" | "campaignId" | "output"> {
  format: CampaignFormatId;
  language: CampaignRender["language"];
  pieceName: string;
  version: number;
}

/** The render was canceled, taken by another worker or removed with its campaign. */
export class RenderLost extends Error {}

const TYPES = {
  png: { kind: "image", mimeType: "image/png" },
  mp4: { kind: "video", mimeType: "video/mp4" },
} as const;

const NAME_LENGTH = 60;

function factsOf(task: RenderTask, made: MadeFile): FileFacts {
  const { width, height } = campaignOutputFormat(CAMPAIGN_FORMATS[task.format], task.output);
  const piece = [...safeFileStem(task.pieceName.replace(/[\\/]/g, "-"), /$/)]
    .slice(0, NAME_LENGTH)
    .join("")
    .trim();
  const seconds = task.output === "mp4" ? (made.durationSeconds ?? 0) : null;
  return {
    ...TYPES[task.output],
    width,
    height,
    mayCarryLocation: false,
    durationMs: seconds === null ? null : Math.round(seconds * 1000),
    sizeBytes: made.bytes,
    sha256: made.sha256,
    fileName: `${piece || "piece"}-v${task.version}-${task.language}-${task.format}.${task.output}`,
  };
}

/** Null once the person's account is removed (H54). */
async function lockOwnRender(
  client: PoolClient,
  campaignId: number,
  lease: RenderLease,
): Promise<{ created_by: number | null }> {
  await client.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [campaignId]);
  const { rows } = await client.query<{ created_by: number | null }>(
    "SELECT created_by FROM campaign_renders WHERE id = $1 AND lease_token = $2 FOR UPDATE",
    [lease.id, lease.token],
  );
  if (!rows[0]) throw new RenderLost("The render is not this worker's any more");
  return rows[0];
}

/**
 * Every try has its own address: a worker that lost the render discards what it stored, and that
 * must never be the file of the one that took over.
 */
export async function storeRender(
  lease: RenderLease,
  task: RenderTask,
  made: MadeFile & { companies: DrawnCompany[] | null },
  bytes: AsyncIterable<Buffer>,
): Promise<void> {
  const { campaignId } = task;
  const facts = factsOf(task, made);
  const storageKey = `${renderFilesPrefix(campaignId, task.id)}${randomUUID()}`;
  const staged = await stageObject(storageKey, facts.mimeType, bytes);
  await recordCampaignFile(campaignId, { storageKey, staged }, async (client) => {
    const { created_by: createdBy } = await lockOwnRender(client, campaignId, lease);
    const assetId = await insertAsset(client, {
      ...{ campaignId, facts, storageKey, createdBy },
      origin: "generated",
    });
    const { brand, colors, fonts, assets, engine, companies } = made;
    const madeWith = {
      ...{ brand, colors, fonts, assets, engine },
      ...(companies && {
        companies: companies.map(({ logoUrl }) => logoUrl),
        companyIds: companies.map(({ id }) => id),
      }),
    };
    await completeRender(client, lease, { assetId, madeWith });
    return { value: undefined, isNew: true };
  });
}

/** The bytes of a piece's images in base64, as the render worker takes them. */
export async function readImages(
  images: CampaignPieceVariant["images"],
): Promise<Record<string, string>> {
  const { rows } = await pool.query<{ id: number; storage_key: string }>(
    "SELECT id, storage_key FROM campaign_assets WHERE id = ANY($1::int[])",
    [Object.values(images)],
  );
  const read: Record<string, string> = {};
  for (const [name, assetId] of Object.entries(images)) {
    const key = rows.find(({ id }) => id === assetId)?.storage_key;
    const object = key ? await getObjectIfPresent(key) : null;
    if (!object?.Body) {
      throw new RenderFailure(
        "give_up",
        ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND,
        `The image ${name} is not stored`,
      );
    }
    read[name] = await object.Body.transformToString("base64").catch((error: unknown) => {
      throw new ServiceUnavailableError(`The image ${name} was cut halfway: ${String(error)}`);
    });
  }
  return read;
}
