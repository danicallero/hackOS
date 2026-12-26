import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { z } from "zod";
import { pool, withTransaction } from "../../../db/pool.js";
import { getRequestAuthorizationContext, requireAuth } from "../../../lib/capabilities.js";
import { routeAccessOption as routeAccess } from "../../../lib/route-policy.js";
import { broadcast } from "../../../lib/sse.js";
import { notificationOnboardingBodySchema, setPreferencesBodySchema } from "../schemas.js";
import { completeNotificationOnboarding, getPreferences, setPreferences } from "../service.js";

function savePreferences(save: typeof setPreferences) {
  return async (req: FastifyRequest<{ Body: z.output<typeof setPreferencesBodySchema> }>) => {
    const userId = req.userId as number;
    await withTransaction((client) =>
      save(client, getRequestAuthorizationContext(req), userId, req.body.preferences),
    );
    // Wakes the account's other devices so they reschedule their local reminders (H51).
    await broadcast(
      `${SSE_TOPICS.USER_PREFIX}${userId}`,
      EVENTS.USER_NOTIFICATION_PREFERENCES_CHANGED,
      {},
    );
    return getPreferences(pool, userId);
  };
}

/** H51 */
export function registerPreferenceRoutes(app: FastifyInstance): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/api/me/notification-preferences",
    {
      ...routeAccess({ kind: "authenticated" }),
      preHandler: requireAuth,
      schema: {
        summary: "Get notification preferences",
        description:
          "Fetches the H51 preference matrix for the authenticated user, showing all available channels and any overrides from their stored preference rows.",
      },
    },
    async (req) => {
      return getPreferences(pool, req.userId as number);
    },
  );

  typedApp.put(
    "/api/me/notification-preferences",
    {
      ...routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      preHandler: requireAuth,
      schema: {
        summary: "Update notification preferences",
        description:
          "Sets H51 notification preference overrides for the authenticated user; queue-category notifications are mandatory and only their email can be chosen. `promotional` accepts only email, is off until the person turns it on, and each change is audited as consent (#1420). Staff-category push is restricted to users with queue/judge access.",
        body: setPreferencesBodySchema,
      },
    },
    savePreferences(setPreferences),
  );

  typedApp.post(
    "/api/me/notification-preferences/onboarding",
    {
      ...routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      preHandler: requireAuth,
      schema: {
        summary: "Complete the first-run notification channel prompt",
        description:
          "Stores the channel choices made in the first-run prompt shown to people with event access and marks the account as onboarded, so web and mobile stop asking. Idempotent; email for queue, activity-reminder and challenge notices is off by default unless the person has no mobile device registered (H51). Staff-category push is restricted to users with queue/judge access.",
        body: notificationOnboardingBodySchema,
      },
    },
    savePreferences(completeNotificationOnboarding),
  );
}
