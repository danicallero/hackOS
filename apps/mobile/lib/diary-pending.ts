import { readCachedValue, writeCachedValue } from "./offline-cache";

export interface PendingDiaryScan {
  code: string;
  scannedAt: string;
}

/** Under the account's `user:<id>:` prefix, so sign-out clears it with the other caches. */
const key = (userId: number) => `user:${userId}:diary-pending-scans`;

import { isOfflineError } from "@/lib/offline-error";

export { isOfflineError };

export async function readPendingScans(userId: number): Promise<PendingDiaryScan[]> {
  return (await readCachedValue<PendingDiaryScan[]>(key(userId)))?.data ?? [];
}

/** Keeps one entry per code: scanning the same badge twice offline is one contact. */
export async function enqueuePendingScan(
  userId: number,
  code: string,
): Promise<PendingDiaryScan[]> {
  const current = await readPendingScans(userId);
  if (current.some((scan) => scan.code === code)) return current;
  const next = [...current, { code, scannedAt: new Date().toISOString() }];
  await writeCachedValue(key(userId), next);
  return next;
}

/**
 * A refusal (e.g. hidden profile) also leaves the queue; only a transport failure stops the run.
 */
export async function flushPendingScans(
  userId: number,
  submit: (code: string) => Promise<unknown>,
): Promise<{ sent: number; remaining: PendingDiaryScan[] }> {
  const queue = await readPendingScans(userId);
  let sent = 0;
  let index = 0;
  for (; index < queue.length; index += 1) {
    try {
      await submit(queue[index].code);
      sent += 1;
    } catch (error) {
      if (isOfflineError(error)) break;
    }
  }
  const remaining = queue.slice(index);
  if (remaining.length !== queue.length) await writeCachedValue(key(userId), remaining);
  return { sent, remaining };
}
