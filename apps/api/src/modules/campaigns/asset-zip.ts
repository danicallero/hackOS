import { once } from "node:events";
import type { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import {
  CAMPAIGN_DOWNLOAD_MAX_FILES,
  CAMPAIGN_DOWNLOAD_MAX_MB,
  type CampaignAsset,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { ZipArchive } from "archiver";
import type { FastifyReply, FastifyRequest } from "fastify";
import { pool } from "../../db/pool.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { safeFileStem } from "../../lib/profile-files.js";
import { getObjectIfPresent, objectExists } from "../../lib/storage.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../runtime/errors.js";
import { getStoredAssets, type StoredAsset } from "./assets.js";
import { unpublishedFactsOf } from "./renders.js";
import { actorOf } from "./route-access.js";
import { getCampaign } from "./service.js";

function assertWithinLimit(count: number, bytes: number): void {
  if (count <= CAMPAIGN_DOWNLOAD_MAX_FILES && bytes <= CAMPAIGN_DOWNLOAD_MAX_MB * 1024 * 1024) {
    return;
  }
  throw new BadRequestError("Too many files for one ZIP", {
    code: ERROR_REASONS.CAMPAIGN_DOWNLOAD_LIMIT,
    maxFiles: CAMPAIGN_DOWNLOAD_MAX_FILES,
    maxMb: CAMPAIGN_DOWNLOAD_MAX_MB,
  });
}

function missing(assetIds: readonly number[]): NotFoundError {
  return new NotFoundError("Some files are not there any more", {
    code: ERROR_REASONS.CAMPAIGN_ASSET_NOT_FOUND,
    assetIds,
  });
}

async function idsFailing(
  files: readonly StoredAsset[],
  passes: (file: StoredAsset) => Promise<boolean>,
): Promise<number[]> {
  const failing: number[] = [];
  for (const file of files) {
    if (!(await passes(file))) failing.push(file.asset.id);
  }
  return failing;
}

/** Once the ZIP starts no error can be answered, so every one is found here. */
async function filesToSend(campaignId: number, assetIds: readonly number[]) {
  assertWithinLimit(assetIds.length, 0);
  const files = await getStoredAssets(campaignId, assetIds);
  const found = new Set(files.map(({ asset }) => asset.id));
  const unknown = assetIds.filter((id) => !found.has(id));
  if (unknown.length > 0) throw missing(unknown);
  assertWithinLimit(
    files.length,
    files.reduce((sum, { asset }) => sum + asset.sizeBytes, 0),
  );

  const hidden = await idsFailing(
    files,
    async ({ asset }) => !(await unpublishedFactsOf(pool, asset)).includes("member-names"),
  );
  if (hidden.length > 0) {
    throw new ConflictError("Some files show a name that is not public now", {
      code: ERROR_REASONS.CAMPAIGN_NAME_NOT_PUBLIC,
      assetIds: hidden,
    });
  }
  const lost = await idsFailing(files, ({ storageKey }) => objectExists(storageKey));
  if (lost.length > 0) throw missing(lost);
  return files;
}

/** Stored names are already clean. Windows and macOS take "A.png" and "a.png" for the same file. */
export function uniqueFileNames(assets: readonly Pick<CampaignAsset, "fileName">[]): string[] {
  const taken = new Set<string>();
  return assets.map(({ fileName }) => {
    const dot = fileName.lastIndexOf(".");
    let name = fileName;
    for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) {
      name = `${fileName.slice(0, dot)} (${copy})${fileName.slice(dot)}`;
    }
    taken.add(name.toLowerCase());
    return name;
  });
}

/**
 * One file at a time, because the archive starts reading whatever it is given: nothing else is
 * asked of storage until the person has taken the file before.
 */
async function fill(
  archive: ZipArchive,
  files: readonly StoredAsset[],
  signal: AbortSignal,
): Promise<void> {
  const names = uniqueFileNames(files.map(({ asset }) => asset));
  for (const [index, { asset, storageKey }] of files.entries()) {
    const object = await getObjectIfPresent(storageKey);
    if (!object?.Body) throw missing([asset.id]);
    const body = object.Body as Readable;
    try {
      signal.throwIfAborted();
      const added = Promise.all([once(archive, "entry", { signal }), finished(body, { signal })]);
      // Images and videos are already compressed.
      archive.append(body, {
        name: names[index] as string,
        date: asset.createdAt,
        store: true,
      });
      await added;
    } finally {
      body.destroy();
    }
  }
  await archive.finalize();
}

export async function sendCampaignZip(
  req: FastifyRequest,
  reply: FastifyReply,
  campaignId: number,
  assetIds: readonly number[],
): Promise<FastifyReply> {
  const campaign = await getCampaign(actorOf(req), campaignId);
  const files = await filesToSend(campaignId, assetIds);
  const name = safeFileStem(campaign.name.replace(/[\\/]/g, "-"), /$/) || `campaign-${campaign.id}`;
  const archive = new ZipArchive();
  const left = new AbortController();
  reply.raw.once("close", () => left.abort());
  fill(archive, files, left.signal).catch((err: Error) => {
    if (left.signal.aborted) return;
    req.log.error({ err, campaignId }, "campaign ZIP cut before its end");
    archive.destroy(err);
  });
  return reply
    .header("content-type", "application/zip")
    .header("content-disposition", contentDisposition(`${name}.zip`))
    .header("cache-control", "private, no-store")
    .send(archive);
}
