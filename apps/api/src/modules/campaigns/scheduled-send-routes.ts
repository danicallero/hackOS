import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { actorOf, canSend } from "./route-access.js";
import { cancelScheduledSend, rescheduleSend, scheduleSend } from "./scheduled-sends.js";
import {
  deliveryParams,
  rescheduleSendBody,
  scheduledSendParams,
  scheduleSendBody,
} from "./schemas.js";

const SCHEDULED_SENDS = "/api/campaigns/:id/deliveries/:deliveryId/scheduled-sends";

export function registerCampaignScheduledSendRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    SCHEDULED_SENDS,
    {
      ...canSend,
      schema: {
        params: deliveryParams,
        body: scheduleSendBody,
        summary: "Schedule an email",
        description:
          "Sends an approved email by itself at `schedule`: `at`, an instant in ISO 8601 with its offset, and `timeZone`, the IANA zone the person chose it in, both returned with it. Local times without an offset are refused: 400 `campaign_schedule_past` or, more than 90 days away, 400 `campaign_schedule_too_far`. `revision` and `recipients` are confirmed as when sending by hand, with the same answers, but who receives it is decided at its time. Everything is checked again then, and whoever scheduled it still needs the permission, and `campaigns:past-editions` if the audience reads a past edition (403 `campaign_audience_editions_forbidden` when scheduling). It does not start, and ends as `failed` with the reason in `error`, if anything is wrong, if it is more than 15 minutes late, or if the audience has nobody or differs from the confirmed number by more than half of it and more than 50 people; whoever scheduled it is told. Until then the delivery cannot be edited, withdrawn, canceled, sent by hand or scheduled again: 409 `campaign_delivery_scheduled`. The answer is 201; the delivery has it as `scheduledSend`. Audited (H52, H53, #1420).",
      },
    },
    async (req, reply) => {
      const scheduled = await scheduleSend(actorOf(req), req.params, req.body);
      reply.code(201);
      return scheduled;
    },
  );

  r.post(
    `${SCHEDULED_SENDS}/:scheduledSendId/reschedule`,
    {
      ...canSend,
      schema: {
        params: scheduledSendParams,
        body: rescheduleSendBody,
        summary: "Change when a scheduled email goes out",
        description:
          "Another `schedule`, with the number of `recipients` confirmed again, only while it is `scheduled`: afterwards 409 `campaign_send_not_scheduled`, with the current `details.status`. From then on it needs the permission of whoever moved it. 404 `campaign_scheduled_send_not_found`, and the same checks as when scheduling. To send it now, cancel it and send it by hand. Audited (H52, H53, #1420).",
      },
    },
    async (req) => rescheduleSend(actorOf(req), req.params, req.body),
  );

  r.post(
    `${SCHEDULED_SENDS}/:scheduledSendId/cancel`,
    {
      ...canSend,
      schema: {
        params: scheduledSendParams,
        summary: "Cancel a scheduled email",
        description:
          "Only while it is `scheduled`: once it started, 409 `campaign_send_not_scheduled`, and what is left is stopping the send. The delivery keeps its approval and can be edited, canceled, sent or scheduled again. Canceling a canceled one changes nothing. Audited (H52, H53, #1420).",
      },
    },
    async (req) => cancelScheduledSend(actorOf(req), req.params),
  );
}
