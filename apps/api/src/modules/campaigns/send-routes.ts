import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { actorOf, canSeeSend, canSend } from "./route-access.js";
import { deliveryParams, recipientListQuery, sendDeliveryBody } from "./schemas.js";
import { getSend, listRecipients, sendDelivery, stopSend } from "./sends.js";

export function registerCampaignSendRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/:id/deliveries/:deliveryId/recipients",
    {
      ...canSeeSend,
      preHandler: [
        canSeeSend.preHandler,
        rateLimitGuard("campaign-recipients", { windowSeconds: 60, max: 60 }, keyByUser),
      ],
      schema: {
        params: deliveryParams,
        querystring: recipientListQuery,
        summary: "List who would receive an email",
        description:
          "Who the saved audience of an email reaches right now: name and language of each person, never their address, with `limit` (1..200, 50 by default) and `offset`. `total` is exact and is what sending has to confirm. `leftOut` says how many people of the audience receive nothing and why, without names: who has not agreed to promotional email is theirs to know. `editions` names the editions its groups read. 409 `campaign_delivery_not_ready` without an audience, 400 `campaign_audience_group_unavailable` when a form, role or edition of it is gone, 403 `campaign_audience_editions_forbidden` when it reads a past edition and the caller has no `campaigns:past-editions`, 409 `campaign_delivery_sent` once the send started and 400 `campaign_delivery_not_email` in a social delivery. 60 a minute per person. Every read is audited (H51, H53, #1420).",
      },
    },
    async (req) =>
      listRecipients(getRequestAuthorizationContext(req), actorOf(req), req.params, req.query),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/send",
    {
      ...canSend,
      schema: {
        params: deliveryParams,
        body: sendDeliveryBody,
        summary: "Send an email to its audience",
        description:
          "Starts the only send an approved email will have. `revision` is the one the caller has seen (409 `campaign_delivery_changed`) and `recipients` how many people they confirm (409 `campaign_send_recipients_changed`, with the current number in `details.recipients`). Who receives it is fixed at this moment, and one message for each person waits its turn: campaign email leaves at a limited pace and never ahead of account or event email. Right before each one leaves, the person is checked again: account, verified address and, in promotional email, consent. An email about the event has no link to unsubscribe, and has the one to give back a place for whoever has one thanks to an application (H15). From here on the delivery cannot be edited, withdrawn, canceled or sent again: 409 `campaign_delivery_sent`, also for the second of two people who send at once. An audience of past editions needs `campaigns:past-editions` too: 403 `campaign_audience_editions_forbidden`. Other answers: 409 `campaign_delivery_scheduled` while it waits for its time, 409 `campaign_delivery_not_approved`, 409 `campaign_delivery_not_ready`, 409 `campaign_archived`, 409 `edition_closed` and 400 `campaign_delivery_not_email`. The answer is 202 with the state of the send. Audited with the numbers, without names (H51, H52, H53, #1420).",
      },
    },
    async (req, reply) => {
      const send = await sendDelivery(actorOf(req), req.params, req.body);
      reply.code(202);
      return send;
    },
  );

  r.get(
    "/api/campaigns/:id/deliveries/:deliveryId/send",
    {
      ...canSeeSend,
      schema: {
        params: deliveryParams,
        summary: "Read how a send is going",
        description:
          "Exact counts of people. `accepted` means that the mail service took the message, not that it reached the inbox; `unconfirmed`, that it never answered, so it may have it and hackOS does not try again, until a report proves that it had it and moves them to `accepted`; `failed`, that it refused it or every attempt failed. `leftOut` covers the whole audience, with those left out at the start and on the way. `results` is what the mail service reported about the accepted ones, each person once with the most serious thing, and `unreported` those it has not said anything about yet; it is null when it reports nothing about this send, which is no evidence and not zero. Nobody is named. `status` is `finished` when nobody is waiting. 404 `campaign_send_not_found` when the delivery was never sent (H52, #1420).",
      },
    },
    async (req) => getSend(actorOf(req), req.params),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/send/stop",
    {
      ...canSend,
      schema: {
        params: deliveryParams,
        summary: "Stop a send",
        description:
          "Nobody who is still waiting gets the email. What the mail service already has, including a message leaving at that very moment, cannot be taken back, and a stopped send cannot go on or start again. Stopping one that is stopped or has nobody waiting returns it unchanged. 404 `campaign_send_not_found` when the delivery was never sent. Audited (H52, H53, #1420).",
      },
    },
    async (req) => stopSend(actorOf(req), req.params),
  );
}
