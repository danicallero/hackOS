import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { z } from "zod";
import type { Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError } from "../../runtime/errors.js";
import type { queueSettingsBody } from "./schemas.js";

/** H38, H39, H53 */
export async function saveQueueSettings(
  client: Queryable,
  actorId: number,
  patch: z.infer<typeof queueSettingsBody>,
) {
  const existing = (
    await client.query(
      `SELECT * FROM queue_settings WHERE event_key = current_edition() FOR UPDATE`,
    )
  ).rows[0];
  const windowStart =
    patch.scheduleStartAt === undefined ? existing.schedule_start_at : patch.scheduleStartAt;
  const windowEnd =
    patch.scheduleEndAt === undefined ? existing.schedule_end_at : patch.scheduleEndAt;
  if (windowStart && windowEnd && windowEnd <= windowStart) {
    throw new BadRequestError("The judging window must end after it starts");
  }
  const wishOpensAt = patch.wishOpensAt === undefined ? existing.wish_opens_at : patch.wishOpensAt;
  if (wishOpensAt && windowStart && wishOpensAt >= windowStart)
    throw new BadRequestError("Teams must be able to choose before the judging starts", {
      code: ERROR_REASONS.JUDGING_WISH_OPENS_TOO_LATE,
    });
  const { rows } = await client.query(
    `UPDATE queue_settings
        SET handoff_buffer_minutes = $1, schedule_start_at = $2, schedule_end_at = $3,
            pre_call_notification_eta_minutes = $4, called_too_long_threshold_minutes = $5,
            wish_opens_at = $6
      WHERE event_key = current_edition()
      RETURNING *`,
    [
      patch.handoffBufferMinutes ?? existing.handoff_buffer_minutes,
      windowStart,
      windowEnd,
      patch.preCallNotificationEtaMinutes ?? existing.pre_call_notification_eta_minutes,
      patch.calledTooLongThresholdMinutes ?? existing.called_too_long_threshold_minutes,
      wishOpensAt,
    ],
  );
  await audit(client, {
    actorId,
    entityType: "queue_settings",
    entityId: 1,
    action: "update",
    before: existing,
    after: rows[0],
  });
  return rows[0];
}
