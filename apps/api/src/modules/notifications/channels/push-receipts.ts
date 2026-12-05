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

export async function checkPushReceipts(job: PushReceiptJob): Promise<void> {
  const { userId, category, tickets } = job;
  const ids = tickets.map((ticket) => ticket.ticketId);
  const res = await fetch(EXPO_RECEIPTS_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(EXPO_RECEIPTS_TIMEOUT_MS),
  });
  if (!res.ok) {
    if (config.logExpoPushTickets || config.logExpoPushUnsafeDebug) {
      console.warn("Expo push receipt lookup failed", {
        category,
        status: res.status,
        errorCode: "http_error",
      });
    }
    throw new Error(`Expo push receipt lookup failed: HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: Record<string, ExpoReceipt> } | null;
  if (config.logExpoPushUnsafeDebug) {
    console.warn(
      "Expo push receipts (unsafe debug)",
      JSON.stringify({ userId, category, response: json }),
    );
  }

  const pending: string[] = [];
  for (const ticket of tickets) {
    const receipt = json?.data?.[ticket.ticketId];
    if (!receipt) {
      pending.push(ticket.ticketId);
      continue;
    }
    const metadata = { category, platform: ticket.platform, ticketId: ticket.ticketId };
    if (receipt.status !== "error") {
      if (config.logExpoPushTickets) {
        console.info("Expo push receipt", { ...metadata, status: receipt.status });
      }
      continue;
    }
    const errorCode = receipt.details?.error ?? "provider_error";
    if (config.logExpoPushTickets) {
      console.warn("Expo push receipt failed", { ...metadata, errorCode });
    }
    if (errorCode === "DeviceNotRegistered") {
      // A token registered again since the send stays.
      await pool.query(`DELETE FROM push_tokens WHERE id = $1 AND updated_at = $2::timestamptz`, [
        ticket.tokenId,
        ticket.tokenUpdatedAt,
      ]);
    }
  }

  if (pending.length > 0) {
    if (config.logExpoPushTickets) {
      console.info("Expo push receipts pending", { category, ticketIds: pending });
    }
    throw new Error("Expo push receipts pending");
  }
}

registerWorker(PUSH_RECEIPTS_QUEUE, async (job) => {
  await checkPushReceipts(job.data as PushReceiptJob);
});
