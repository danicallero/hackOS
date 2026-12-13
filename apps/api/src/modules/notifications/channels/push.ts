import { isLiveActivityPushCategory } from "@hackos/shared/live-activities";
import { config } from "../../../config.js";
import type { Queryable } from "../../../db/pool.js";
import { QUEUE_CATEGORY, QUEUE_STAFF_CATEGORY } from "../service.js";
import type { EmailPayload } from "../templates.js";
import { normalizeLanguage, renderPushTemplate } from "../templates.js";
import { assertOkResponse } from "./http.js";
import { type PushReceiptJob, schedulePushReceiptCheck } from "./push-receipts.js";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_REQUEST_TIMEOUT_MS = 15_000;

export interface ExpoTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

interface PushTokenRow {
  id: number;
  updated_at: string;
  token: string;
  platform: string | null;
}

function stringifyUnsafe(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/**
 * One Expo push message. Data-only messages (no title/body) reach the app's
 * background notification task instead of the system tray — the Android
 * Live Update channel (#966) relies on that.
 */
export interface ExpoPushMessage {
  to: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  channelId?: string;
  priority?: "default" | "normal" | "high";
  interruptionLevel?: "active" | "critical" | "passive" | "time-sensitive";
  sound?: "default";
  _contentAvailable?: boolean;
}

/**
 * POSTs one batch to Expo's push API and returns its tickets, index-aligned
 * with `messages`. Shared by the notification channel (H51, H55) and the
 * Android Live Update sender (#966) so both get the same failure handling:
 * network errors become a fixed message (never the token, URL or body) and
 * non-2xx responses throw via assertOkResponse.
 */
export async function postExpoPushMessages(
  messages: ExpoPushMessage[],
  log: { userId?: number; category?: string; payload?: unknown } = {},
): Promise<ExpoTicket[]> {
  const { userId, category, payload } = log;
  if (config.logExpoPushUnsafeDebug) {
    console.warn(
      "Expo push request (unsafe debug)",
      stringifyUnsafe({ userId, category, payload, messages }),
    );
  }

  // undici reports network/DNS failures as `TypeError: fetch failed`, with the
  // code (EAI_AGAIN, ECONNRESET, …) on `.cause`. Only that code or the error
  // name reaches the outbox `last_error`: no token, URL or body.
  const res = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(messages),
    // A hung request must fail, not stall its caller: the Live Activity tick
    // (#966) holds its single-runner lock until every send returns.
    signal: AbortSignal.timeout(EXPO_REQUEST_TIMEOUT_MS),
  }).catch((err: unknown) => {
    if (config.logExpoPushUnsafeDebug) {
      console.error(
        "Expo push request failed (unsafe debug)",
        stringifyUnsafe({
          userId,
          category,
          error:
            err instanceof Error ? { name: err.name, message: err.message, cause: err.cause } : err,
        }),
      );
    }
    const code = (err as { cause?: { code?: unknown } }).cause?.code;
    const reason = typeof code === "string" ? code : err instanceof Error ? err.name : "unknown";
    throw new Error(`Expo push request failed (${reason})`);
  });
  if (!res.ok && config.logExpoPushUnsafeDebug) {
    console.error("Expo push HTTP response (unsafe debug)", {
      userId,
      category,
      status: res.status,
      body: await res
        .clone()
        .text()
        .catch(() => "<unreadable response body>"),
    });
  }
  await assertOkResponse(res, "Expo push");

  const json = (await res.json()) as { data?: ExpoTicket[] };
  if (config.logExpoPushUnsafeDebug) {
    console.warn(
      "Expo push response (unsafe debug)",
      stringifyUnsafe({ userId, category, response: json }),
    );
  }
  return json.data ?? [];
}

function buildMessages(
  rows: PushTokenRow[],
  rendered: { title: string; body: string },
  payload: EmailPayload,
  category: string | undefined,
): ExpoPushMessage[] {
  // `category`/`template` ride alongside the template vars so the mobile app
  // can route a tap (e.g. queue.called -> queue tab) or trigger an immediate
  // foreground refetch without having to guess from the vars shape alone.
  const data = { ...(payload.vars ?? {}), category, template: payload.template };
  const timeSensitive =
    category === QUEUE_CATEGORY || category === QUEUE_STAFF_CATEGORY
      ? {
          priority: "high" as const,
          interruptionLevel: "time-sensitive" as const,
          sound: "default" as const,
        }
      : {};
  return rows.map(({ token }) => ({
    to: token,
    title: rendered.title,
    body: rendered.body,
    data,
    channelId: "default",
    ...timeSensitive,
    // #966: wakes a backgrounded iOS app so it refreshes its Live
    // Activities itself when their APNs update is late. Ignored on Android.
    ...(isLiveActivityPushCategory(category) ? { _contentAvailable: true } : {}),
  }));
}

interface TicketOutcome {
  delivered?: true;
  error?: string;
  receipt?: PushReceiptJob["tickets"][number];
  staleToken?: string;
}

/** Per-token outcome: drops stale tokens and keeps the ticket whose receipt still needs checking. */
function settleTicket(
  row: PushTokenRow,
  ticket: ExpoTicket | undefined,
  category: string | undefined,
): TicketOutcome {
  const platform = row.platform ?? "unknown";
  if (!ticket) {
    if (config.logExpoPushTickets) console.warn("Expo push ticket missing", { category, platform });
    return { error: "missing_ticket" };
  }
  if (ticket.status === "ok") {
    logOkTicket(ticket, platform, category);
    const receipt = ticket.id
      ? { ticketId: ticket.id, tokenId: row.id, tokenUpdatedAt: row.updated_at, platform }
      : undefined;
    return { delivered: true, receipt };
  }
  return settleFailedTicket(row, ticket, platform, category);
}

function settleFailedTicket(
  row: PushTokenRow,
  ticket: ExpoTicket,
  platform: string,
  category: string | undefined,
): TicketOutcome {
  const errorCode = ticket.details?.error ?? "provider_error";
  if (config.logExpoPushTickets)
    console.warn("Expo push ticket failed", {
      category,
      platform,
      errorCode,
      ...(ticket.id ? { ticketId: ticket.id } : {}),
    });
  if (errorCode !== "DeviceNotRegistered") return { error: errorCode };
  return { staleToken: row.token };
}

async function settleTickets(
  db: Queryable,
  rows: PushTokenRow[],
  tickets: ExpoTicket[],
  category: string | undefined,
) {
  let firstError: string | undefined;
  let delivered = 0;
  const receiptTickets: PushReceiptJob["tickets"] = [];
  const staleTokens: string[] = [];
  for (const [i, row] of rows.entries()) {
    const outcome = settleTicket(row, tickets[i], category);
    if (outcome.delivered) delivered += 1;
    if (outcome.receipt) receiptTickets.push(outcome.receipt);
    if (outcome.staleToken) staleTokens.push(outcome.staleToken);
    firstError ??= outcome.error;
  }
  if (staleTokens.length > 0)
    await db.query(`DELETE FROM push_tokens WHERE token = ANY($1::text[])`, [staleTokens]);
  return { delivered, firstError, receiptTickets };
}

function logOkTicket(ticket: ExpoTicket, platform: string, category: string | undefined) {
  if (!config.logExpoPushTickets) return;
  console.info("Expo push ticket", {
    category,
    platform,
    status: ticket.status,
    ticketId: ticket.id ?? null,
  });
}

/**
 * Expo Push adapter (H51, H55). Sends to every registered push_token of the
 * user in one batched request. A user with zero tokens is a no-op success —
 * they simply haven't installed/opened the mobile app, which isn't a
 * transient failure worth retrying 8 times. `DeviceNotRegistered` tickets
 * mean the token is stale (uninstalled, etc.) and are cleaned up here, or by
 * the delayed receipt check (push-receipts.ts).
 *
 * The outbox dispatcher retries a whole row by calling this again, which
 * resends to ALL of the user's current tokens (there's no per-token retry
 * state). So a batch only throws — and gets retried — when NOT A SINGLE
 * token was delivered; a partial failure (e.g. one token rate-limited while
 * others succeeded) is treated as delivered so already-notified devices
 * don't get the same push resent on every backoff retry.
 */
export async function dispatchPush(
  db: Queryable,
  userId: number,
  payload: EmailPayload,
  category?: string,
): Promise<void> {
  const { rows: tokenRows } = await db.query(
    `SELECT pt.id, pt.updated_at::text AS updated_at, pt.token, pt.platform
       FROM push_tokens pt
       JOIN users u ON u.id = pt.user_id
      WHERE pt.user_id = $1 AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
    [userId],
  );
  if (tokenRows.length === 0) return;

  const { rows: userRows } = await db.query(
    `SELECT language FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
    [userId],
  );
  const language = normalizeLanguage((userRows[0] as { language?: string } | undefined)?.language);
  const rendered = renderPushTemplate(payload, language);

  const typedTokenRows = tokenRows as PushTokenRow[];
  const messages = buildMessages(typedTokenRows, rendered, payload, category);
  const tickets = await postExpoPushMessages(messages, { userId, category, payload });
  const { delivered, firstError, receiptTickets } = await settleTickets(
    db,
    typedTokenRows,
    tickets,
    category,
  );

  if (receiptTickets.length > 0) {
    await schedulePushReceiptCheck({ userId, category, tickets: receiptTickets });
  }

  // The outbox retries a failed row by resending to every current token
  // again (no per-token retry tracking), so a batch counts as delivered as
  // soon as ANY device got it — otherwise a single flaky/rate-limited ticket
  // re-triggers the whole batch and spams the devices that already got it.
  if (firstError && delivered === 0) throw new Error(`Expo push ticket error: ${firstError}`);
}
