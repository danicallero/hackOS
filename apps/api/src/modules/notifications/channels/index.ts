import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import type { Queryable } from "../../../db/pool.js";
import { emailSenderFor } from "../email-senders.js";
import { PermanentDispatchError, SupersededDispatchError } from "../errors.js";
import { QUEUE_CATEGORY } from "../service.js";
import { type EmailPayload, hasRenderableContent } from "../templates.js";
import { prepareEmail } from "./email.js";
import { dispatchInApp } from "./in-app.js";
import { preparePush } from "./push.js";

/** After about an hour. */
const MAX_ATTEMPTS = 8;
/** After about a day: nobody asks again for a campaign email the relay could not take (#1420). */
const MAX_PROMOTIONAL_ATTEMPTS = 54;

/** After this many failures a row is parked as `failed`. */
export const maxAttemptsOf = ({ category }: Pick<OutboxRow, "category">): number =>
  category === PROMOTIONAL_CATEGORY ? MAX_PROMOTIONAL_ATTEMPTS : MAX_ATTEMPTS;

export interface OutboxRow {
  id: number;
  user_id: number;
  category: string;
  channel: string;
  payload: EmailPayload | null;
  attempts: number;
  created_at?: string | Date;
}

interface QueuePushPayload {
  entryId?: unknown;
  roomId?: unknown;
  template?: unknown;
}

/**
 * Retry backoff can delay a queue notice until the entry has moved on, and sending it then would read
 * as a second call for a finished turn (H51, H52). `in_app` is history, so it is not checked.
 */
async function isStaleQueueNotice(db: Queryable, payload: QueuePushPayload): Promise<boolean> {
  if (typeof payload.entryId !== "number") return false;
  const { rows } = await db.query(
    `SELECT status, assigned_room_id FROM queue_entries WHERE id = $1`,
    [payload.entryId],
  );
  const entry = rows[0] as { status: string; assigned_room_id: number | null } | undefined;
  if (!entry) return true;

  if (payload.template === "queue.precall") return entry.status !== "waiting";
  if (payload.template === "queue.called" || payload.template === "queue.enter") {
    return entry.status !== "called" || entry.assigned_room_id !== payload.roomId;
  }
  return false;
}

async function assertDeliverable(
  db: Queryable,
  row: OutboxRow,
  payload: NonNullable<OutboxRow["payload"]>,
): Promise<void> {
  if (row.channel !== "email" && row.channel !== "push") return;
  if (row.category === QUEUE_CATEGORY && (await isStaleQueueNotice(db, payload))) {
    throw new SupersededDispatchError("Queue transition no longer current");
  }
  // H52: nothing to render would send an empty message.
  if (!hasRenderableContent(payload, row.channel)) {
    throw new PermanentDispatchError(`Unknown notification template: ${payload.template}`);
  }
}

/** Contacts the provider. Runs after the claim commits, so it must not use the claim's client. */
export type Delivery = () => Promise<void>;

export async function prepareDelivery(db: Queryable, row: OutboxRow): Promise<Delivery> {
  const payload = row.payload ?? {};
  const send = row.channel === "email" && emailSenderFor(payload.template);
  const isLast = row.attempts + 1 >= maxAttemptsOf(row);
  if (send) return () => send(row.user_id, payload, { isLast });
  await assertDeliverable(db, row, payload);
  switch (row.channel) {
    case "in_app":
      return () => dispatchInApp(row);
    case "email":
      return prepareEmail(db, row.user_id, payload);
    case "push":
      return preparePush(db, row.user_id, payload, row.category);
    default:
      throw new Error(`Unknown notification channel: ${row.channel}`);
  }
}
