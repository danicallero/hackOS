import { isLiveActivityPushCategory } from "@hackos/shared/live-activities";
import { notificationIds } from "@hackos/shared/notification-destinations";
import { config } from "../../../config.js";
import { pool, type Queryable } from "../../../db/pool.js";
import { excerpt } from "../../../lib/excerpt.js";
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
 * #966: data-only messages (no title/body) reach the app's background task instead of the tray; the
 * Android Live Update channel relies on that.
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

/** Shared with the Android Live Update sender (#966). Errors never carry the token, URL or body. */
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

  // Only the error code or name reaches the outbox `last_error`: no token, URL or body.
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

/**
 * H50: Expo refuses a push over 4 KB, and an announcement has no limit of its own. These leave room
 * for the data with every letter an emoji; the inbox keeps the whole text.
 */
const PUSH_TITLE_CHARACTERS = 120;
const PUSH_BODY_CHARACTERS = 400;

const fitted = (text: string, characters: number) =>
  [...text].length > characters ? excerpt(text, characters) : text;

function buildMessages(
  rows: PushTokenRow[],
  rendered: { title: string; body: string },
  payload: EmailPayload,
  category: string | undefined,
): ExpoPushMessage[] {
  // H51: push data goes through Expo, Apple and Google, and an acceptance's vars hold the links that
  // confirm or give up a spot.
  const data = { ...notificationIds(payload), category, template: payload.template };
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
    title: fitted(rendered.title, PUSH_TITLE_CHARACTERS),
    body: fitted(rendered.body, PUSH_BODY_CHARACTERS),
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
    await pool.query(`DELETE FROM push_tokens WHERE token = ANY($1::text[])`, [staleTokens]);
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

/** H51, H55. A user with no tokens is a success: retrying cannot install the app. */
export async function preparePush(
  db: Queryable,
  userId: number,
  payload: EmailPayload,
  category?: string,
): Promise<() => Promise<void>> {
  const { rows: tokenRows } = await db.query(
    `SELECT pt.id, pt.updated_at::text AS updated_at, pt.token, pt.platform
       FROM push_tokens pt
       JOIN users u ON u.id = pt.user_id
      WHERE pt.user_id = $1 AND u.account_state = 'active'`,
    [userId],
  );
  if (tokenRows.length === 0) return async () => {};

  const { rows: userRows } = await db.query(
    `SELECT language FROM users
      WHERE id = $1 AND account_state = 'active'`,
    [userId],
  );
  const language = normalizeLanguage((userRows[0] as { language?: string } | undefined)?.language);
  const rendered = renderPushTemplate(payload, language);

  const typedTokenRows = tokenRows as PushTokenRow[];
  const messages = buildMessages(typedTokenRows, rendered, payload, category);
  return () => deliverPush(typedTokenRows, messages, { userId, category, payload });
}

async function deliverPush(
  tokenRows: PushTokenRow[],
  messages: ExpoPushMessage[],
  log: { userId: number; category?: string; payload: EmailPayload },
): Promise<void> {
  const { userId, category } = log;
  const tickets = await postExpoPushMessages(messages, log);
  const { delivered, firstError, receiptTickets } = await settleTickets(
    tokenRows,
    tickets,
    category,
  );

  if (receiptTickets.length > 0) {
    await schedulePushReceiptCheck({ userId, category, tickets: receiptTickets });
  }

  // A retry resends to every current token (no per-token retry state), so the batch only fails when no
  // device got it; otherwise one rate-limited ticket would spam the others.
  if (firstError && delivered === 0) throw new Error(`Expo push ticket error: ${firstError}`);
}
