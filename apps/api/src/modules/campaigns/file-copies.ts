import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { campaignFilesPrefix } from "../../lib/profile-files.js";
import { copyObject, deleteObject } from "../../lib/storage.js";
import { captureError } from "../../runtime/logging.js";
import { insertAsset, type StoredAsset } from "./assets.js";

/** The objects a transaction makes, by address. */
export class NewObjects {
  readonly keys: string[] = [];

  /** Known before it exists, so a failure halfway leaves nothing behind. */
  keyIn(campaignId: number): string {
    const key = `${campaignFilesPrefix(campaignId)}${randomUUID()}`;
    this.keys.push(key);
    return key;
  }
}

/** A commit can also succeed without the answer arriving, so what a row names stays. */
async function deleteUnrecorded(keys: readonly string[]): Promise<void> {
  const { rows } = await pool.query<{ storage_key: string }>(
    "SELECT storage_key FROM campaign_assets WHERE storage_key = ANY($1)",
    [keys],
  );
  const recorded = new Set(rows.map(({ storage_key }) => storage_key));
  for (const key of keys) if (!recorded.has(key)) await deleteObject(key);
}

/** Neither the rows nor the objects stay without the other. */
export async function withNewObjects<T>(
  run: (client: PoolClient, objects: NewObjects) => Promise<T>,
): Promise<T> {
  const objects = new NewObjects();
  try {
    return await withTransaction((client) => run(client, objects));
  } catch (err) {
    await deleteUnrecorded(objects.keys).catch((cleanupErr) =>
      captureError("process", cleanupErr, { step: "unrecorded campaign file" }),
    );
    throw err;
  }
}

/**
 * The new id of each file. H60: a rendered one is not copied, because the copy would not know which
 * version it tells; the piece is there to render it again.
 */
export async function copyFiles(
  client: PoolClient,
  objects: NewObjects,
  { actorId, campaignId }: { actorId: number; campaignId: number },
  files: readonly StoredAsset[],
): Promise<Map<number, number>> {
  const copies = new Map<number, number>();
  for (const { asset, storageKey: original } of files) {
    if (asset.origin !== "uploaded") continue;
    const storageKey = objects.keyIn(campaignId);
    await copyObject(original, storageKey);
    const facts = { ...asset, mayCarryLocation: asset.mayCarryLocation ?? false };
    const copy = { campaignId, origin: asset.origin, facts, storageKey, createdBy: actorId };
    copies.set(asset.id, await insertAsset(client, copy));
  }
  return copies;
}
