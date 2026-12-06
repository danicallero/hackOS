import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { config } from "../../../config.js";
import { pool, withTransaction } from "../../../db/pool.js";
import { requireAuth } from "../../../lib/capabilities.js";
import { NotFoundError } from "../../../lib/errors.js";
import { routeAccessOption as routeAccess } from "../../../lib/route-policy.js";
import { registerPushTokenBodySchema } from "../schemas.js";

function pushTokenHint(token: string): string {
  return token.length > 8 ? `…${token.slice(-8)}` : "[redacted]";
}

/**
 * H4/H51/H55: mobile app registers its Expo push token here so operational
 * queue-call notices (non-optional per H51) and other push notifications can
 * reach the device. `token` is globally unique (push_tokens.token) — the same
 * physical device re-registering under a different signed-in account (shared
 * device, account switch) reassigns the row to the new owner rather than
 * erroring, matching the natural single-owner-per-device reality of a phone.
 * Uninstalled tokens are removed on DeviceNotRegistered, from the send ticket
 * (notifications/channels/push.ts) or the delayed receipt (push-receipts.ts).
 */
export function registerPushTokenRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.post(
    "/api/me/push-tokens",
    {
      ...routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      preHandler: requireAuth,
      schema: {
        summary: "Register an Expo push token",
        description:
          "Upserts the caller's Expo push token so operational notifications " +
          "(queue calls, announcements) can reach this device. Idempotent: " +
          "re-registering the same token reassigns it to the calling user.",
        body: registerPushTokenBodySchema,
        response: { 200: z.object({ status: z.literal(true) }) },
      },
    },
    async (req) => {
      const userId = req.userId as number;
      const { token, platform } = req.body;
      await withTransaction(async (client) => {
        const { rows: userRows } = await client.query(
          `SELECT id FROM users
            WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
            FOR UPDATE`,
          [userId],
        );
        if (!userRows[0]) throw new NotFoundError("User not found");
        await client.query(
          `INSERT INTO push_tokens (user_id, token, platform, session_id)
           VALUES ($1, $2, $3, (SELECT id FROM sessions WHERE token = $4 AND user_id = $1))
           ON CONFLICT (token) DO UPDATE
             SET user_id = $1, platform = $3, session_id = EXCLUDED.session_id, updated_at = now()`,
          [userId, token, platform ?? null, req.sessionToken],
        );
      });
      if (config.logExpoPushUnsafeDebug) {
        console.warn("Expo push token registered (unsafe debug)", {
          userId,
          platform: platform ?? "unknown",
          token,
        });
      } else if (config.logExpoPushTokens) {
        console.info("Expo push token registered", {
          userId,
          platform: platform ?? "unknown",
          tokenHint: pushTokenHint(token),
        });
      }
      return { status: true as const };
    },
  );

  api.post(
    "/api/me/push-tokens/unregister",
    {
      ...routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      preHandler: requireAuth,
      schema: {
        summary: "Unregister an Expo push token",
        description:
          "Removes the caller's push token when the mobile app signs out, so notices that default to email for people without a device (queue, activity reminders, challenges) go back to email instead of a phone that is no longer signed in. Idempotent; only the caller's own token is removed.",
        body: registerPushTokenBodySchema.pick({ token: true }),
        response: { 200: z.object({ status: z.literal(true) }) },
      },
    },
    async (req) => {
      await pool.query(`DELETE FROM push_tokens WHERE token = $1 AND user_id = $2`, [
        req.body.token,
        req.userId as number,
      ]);
      return { status: true as const };
    },
  );
}
