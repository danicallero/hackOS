import type { PoolClient } from "pg";
import { withTransaction } from "../../db/pool.js";
import { deleteObject, type StagedObject } from "../../lib/storage.js";
import { captureError } from "../../runtime/logging.js";

export interface StagedFile {
  storageKey: string;
  staged: StagedObject;
}

/** The commit can fail after the object exists, and also succeed without the answer arriving. */
async function deleteIfUnrecorded(campaignId: number, storageKey: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [campaignId]);
    const { rowCount } = await client.query(
      "SELECT 1 FROM campaign_assets WHERE storage_key = $1",
      [storageKey],
    );
    if (rowCount === 0) await deleteObject(storageKey);
  });
}

/**
 * Completes the object and commits what `record` writes as one step: neither stays without the
 * other. `record` must lock the campaign first; with `isNew` false the file is thrown away.
 */
export async function recordStagedFile<T>(
  campaignId: number,
  { storageKey, staged }: StagedFile,
  record: (client: PoolClient) => Promise<{ value: T; isNew: boolean }>,
): Promise<T> {
  let isPublishing = false;
  try {
    return await withTransaction(async (client) => {
      const { value, isNew } = await record(client);
      if (!isNew) {
        await staged.discard();
        return value;
      }
      isPublishing = true;
      await staged.publish();
      return value;
    });
  } catch (err) {
    await staged.discard();
    if (isPublishing) {
      await deleteIfUnrecorded(campaignId, storageKey).catch((cleanupErr) =>
        captureError("process", cleanupErr, { step: "unrecorded campaign file" }),
      );
    }
    throw err;
  }
}
