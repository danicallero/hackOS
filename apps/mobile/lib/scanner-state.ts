import type { PendingScan } from "./scanner-types";

/** `localError`: this device cannot save scans, so the next one without connection would be lost. */
export function scannerQueueHealth(scans: PendingScan[], localError: Error | null) {
  const counts = { saved: 0, attention: 0, confirmed: 0 };
  for (const scan of scans) {
    if (scan.status === "failed") counts.attention += 1;
    else if (scan.status === "pending") counts.saved += 1;
    else counts.confirmed += 1;
  }
  return { ...counts, needsAttention: counts.attention > 0 || Boolean(localError) };
}
