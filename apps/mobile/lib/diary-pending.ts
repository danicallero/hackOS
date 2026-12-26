import { readCachedValue, writeCachedValue } from "./offline-cache";

export interface PendingDiaryScan {
  code: string;
  scannedAt: string;
}

/** Under the account's `user:<id>:` prefix, so sign-out clears it with the other caches. */
const key = (userId: number) => `user:${userId}:diary-pending-scans`;

import { ApiError } from "@/lib/api";
import { isOfflineError, isTransientError } from "@/lib/offline-error";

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

export interface RefusedDiaryScan extends PendingDiaryScan {
  error: unknown;
}

/** An expired session says nothing about the code, which waits for the next sign-in. */
const canRetry = (error: unknown) =>
  isTransientError(error) || (error instanceof ApiError && error.status === 401);

/**
 * A refusal (e.g. hidden profile) also leaves the queue and is reported; what trying again can
 * help stops the run and stays.
 */
export async function flushPendingScans(
  userId: number,
  submit: (code: string) => Promise<unknown>,
): Promise<{ sent: number; refused: RefusedDiaryScan[]; remaining: PendingDiaryScan[] }> {
  const answered = new Set<string>();
  const refused: RefusedDiaryScan[] = [];
  for (const scan of await readPendingScans(userId)) {
    try {
      await submit(scan.code);
    } catch (error) {
      if (canRetry(error)) break;
      refused.push({ ...scan, error });
    }
    answered.add(scan.code);
  }
  // Read again: a badge scanned during the run has joined the queue.
  const remaining = (await readPendingScans(userId)).filter((scan) => !answered.has(scan.code));
  if (answered.size > 0) await writeCachedValue(key(userId), remaining);
  return { sent: answered.size - refused.length, refused, remaining };
}
