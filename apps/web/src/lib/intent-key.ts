import { ERROR_REASONS, errorDetailsReason } from "@hackos/shared/error-reasons";

/**
 * #995: the key is reused for an identical request until the server answers
 * definitively, so pressing again after a timeout replays instead of executing twice.
 */

const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 200;
const pending = new Map<string, { key: string; at: number }>();

/** Outcome unknown. */
const RETRYABLE = new Set([408, 425, 429]);

export function intentKey(signature: string): string {
  const now = Date.now();
  const hit = pending.get(signature);
  if (hit && now - hit.at < TTL_MS) return hit.key;
  const key = crypto.randomUUID();
  pending.delete(signature);
  pending.set(signature, { key, at: now });
  if (pending.size > MAX_ENTRIES) pending.delete(pending.keys().next().value as string);
  return key;
}

/**
 * `null` status is a transport failure. The API stores any other 409 under its key, so
 * keeping that key would replay the refusal after its cause is gone.
 */
export function settleIntentKey(signature: string, status: number | null, details?: unknown): void {
  if (status === null || status >= 500 || RETRYABLE.has(status)) return;
  if (errorDetailsReason(details) === ERROR_REASONS.IDEMPOTENCY_IN_FLIGHT) return;
  pending.delete(signature);
}
