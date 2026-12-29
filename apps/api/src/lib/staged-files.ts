import type { PoolClient } from "pg";
import { withTransaction } from "../db/pool.js";
import { captureError } from "../runtime/logging.js";
import { deleteObject, type StagedObject } from "./storage.js";

export interface StagedFile {
  storageKey: string;
  staged: StagedObject;
}

export interface FileRecord<T> {
  /** Must take the lock that keeps two writers of the same file apart; `isNew` false drops it. */
  record: (client: PoolClient) => Promise<{ value: T; isNew: boolean }>;
  /** Whether a row names the object, under the same lock. */
  isRecorded: (client: PoolClient) => Promise<boolean>;
}

/**
 * Completes the object and commits what `record` writes as one step: neither stays without the
 * other. The commit can fail after the object exists, and also succeed without the answer arriving.
 */
export async function recordStagedFile<T>(
  { storageKey, staged }: StagedFile,
  { record, isRecorded }: FileRecord<T>,
): Promise<T> {
  let isPublishing = false;
  try {
    return await withTransaction(async (client) => {
      const { value, isNew } = await record(client);
      isPublishing = isNew;
      await (isNew ? staged.publish() : staged.discard());
      return value;
    });
  } catch (err) {
    await staged.discard();
    if (isPublishing) {
      await withTransaction(async (client) => {
        if (!(await isRecorded(client))) await deleteObject(storageKey);
      }).catch((cleanupErr) =>
        captureError("process", cleanupErr, { step: "unrecorded stored file" }),
      );
    }
    throw err;
  }
}
