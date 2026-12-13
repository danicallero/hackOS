import { config } from "../../../config.js";
import { pool } from "../../../db/pool.js";
import { getQueue, registerWorker } from "../../../lib/queues.js";

/**
 * Expo delivery receipts (H51, H55). Expo reports most uninstalls here rather
 * than in the send tickets, and publishes receipts minutes after the send, so
 * each batch is checked by a delayed job.
 */

export const PUSH_RECEIPTS_QUEUE = "push-receipts";
export const PUSH_RECEIPTS_DELAY_MS = 15 * 60_000;
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const EXPO_RECEIPTS_TIMEOUT_MS = 15_000;
const ATTEMPTS = 3;

export interface PushReceiptJob {
  userId: number;
  category?: string;
  tickets: {
    ticketId: string;
    /** `push_tokens` row and its `updated_at` at send time: no token in the job data. */
    tokenId: number;
    tokenUpdatedAt: string;
    platform: string;
  }[];
}

interface ExpoReceipt {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string; [key: string]: unknown };
}

// The notification is already sent: a failed scheduling only delays pruning dead tokens, so it is logged, not thrown.
export async function schedulePushReceiptCheck(job: PushReceiptJob): Promise<void> {
  try {
    await getQueue(PUSH_RECEIPTS_QUEUE).add(PUSH_RECEIPTS_QUEUE, job, {
      delay: PUSH_RECEIPTS_DELAY_MS,
      attempts: ATTEMPTS,
      backoff: { type: "fixed", delay: PUSH_RECEIPTS_DELAY_MS },
      removeOnComplete: true,
      removeOnFail: true,
    });
  } catch (err) {
    console.warn("Expo push receipt check could not be scheduled", {
      category: job.category,
      error: err instanceof Error ? err.name : "unknown",
    });
  }
}

const logsTickets = () => config.logExpoPushTickets;

async function fetchReceipts(
  ids: string[],
  category: string | undefined,
): Promise<{ data?: Record<string, ExpoReceipt> } | null> {
  const res = await fetch(EXPO_RECEIPTS_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(EXPO_RECEIPTS_TIMEOUT_MS),
  });
  if (res.ok) return (await res.json()) as { data?: Record<string, ExpoReceipt> } | null;
  if (logsTickets() || config.logExpoPushUnsafeDebug)
    console.warn("Expo push receipt lookup failed", {
      category,
      status: res.status,
      errorCode: "http_error",
    });
  throw new Error(`Expo push receipt lookup failed: HTTP ${res.status}`);
}

/** The ticket whose token the provider reports as unregistered, if any. */
function settleReceipt(
  ticket: PushReceiptJob["tickets"][number],
  receipt: ExpoReceipt,
  category: string | undefined,
): PushReceiptJob["tickets"][number] | undefined {
  const metadata = { category, platform: ticket.platform, ticketId: ticket.ticketId };
  if (receipt.status !== "error") {
    if (logsTickets()) console.info("Expo push receipt", { ...metadata, status: receipt.status });
    return undefined;
  }
  const errorCode = receipt.details?.error ?? "provider_error";
  if (logsTickets()) console.warn("Expo push receipt failed", { ...metadata, errorCode });
  return errorCode === "DeviceNotRegistered" ? ticket : undefined;
}

export async function checkPushReceipts(job: PushReceiptJob): Promise<void> {
  const { userId, category, tickets } = job;
  const json = await fetchReceipts(
    tickets.map((ticket) => ticket.ticketId),
    category,
  );
  if (config.logExpoPushUnsafeDebug) {
    console.warn(
      "Expo push receipts (unsafe debug)",
      JSON.stringify({ userId, category, response: json }),
    );
  }

  const pending: string[] = [];
  const stale: PushReceiptJob["tickets"] = [];
  for (const ticket of tickets) {
    const receipt = json?.data?.[ticket.ticketId];
    if (!receipt) pending.push(ticket.ticketId);
    else {
      const unregistered = settleReceipt(ticket, receipt, category);
      if (unregistered) stale.push(unregistered);
    }
  }
  // A token registered again since the send stays.
  if (stale.length > 0)
    await pool.query(
      `DELETE FROM push_tokens pt USING unnest($1::int[], $2::timestamptz[]) AS t(id, updated_at)
        WHERE pt.id = t.id AND pt.updated_at = t.updated_at`,
      [stale.map((t) => t.tokenId), stale.map((t) => t.tokenUpdatedAt)],
    );
  if (pending.length === 0) return;
  if (logsTickets()) console.info("Expo push receipts pending", { category, ticketIds: pending });
  throw new Error("Expo push receipts pending");
}

registerWorker(PUSH_RECEIPTS_QUEUE, async (job) => {
  await checkPushReceipts(job.data as PushReceiptJob);
});
