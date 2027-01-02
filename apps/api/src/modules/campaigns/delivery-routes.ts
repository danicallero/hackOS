import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getRequestAuthorizationContext } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { createDeliveryCopy, createOutgoing } from "./copies.js";
import {
  approveDelivery,
  cancelDelivery,
  createDelivery,
  deleteDelivery,
  getDelivery,
  listDeliveries,
  planDelivery,
  updateDelivery,
  withdrawApproval,
} from "./deliveries.js";
import { listOutgoing } from "./delivery-overview.js";
import { actorOf, canApprove, canRead, canWrite } from "./route-access.js";
import {
  approveDeliveryBody,
  campaignParams,
  createDeliveryBody,
  createOutgoingBody,
  deliveryListQuery,
  deliveryParams,
  outgoingListQuery,
  planDeliveryBody,
  type UpdateDeliveryInput,
  updateDeliveryBody,
} from "./schemas.js";

const emailSaveLimit = rateLimitGuard(
  "campaign-email-save",
  { windowSeconds: 60, max: 30 },
  keyByUser,
);

/** H52: reading hostile content can take a second, so only a save that brings some counts. */
async function limitEmailSaves(req: FastifyRequest): Promise<void> {
  if ((req.body as UpdateDeliveryInput).email) await emailSaveLimit(req);
}

export function registerCampaignDeliveryRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/campaigns/deliveries",
    {
      ...canRead,
      schema: {
        querystring: outgoingListQuery,
        summary: "List what goes out in every campaign",
        description:
          "Emails and posts of all the campaigns of the viewed edition, each with its `campaign`, the `network` of a post and `outAt`, when it goes out or went out. By default only the ones with a time or, until they have one, a planned day (`plannedOn`, which counts from midnight on the event's clock), the earliest first, `from` (included) and `to` (excluded) if given. `dated=false` lists the ones with neither instead, of active campaigns and last changed first, and `dated=any` all of them, last changed first, of active campaigns or, with `archived=true`, of archived ones. Canceled ones are left out. One that failed keeps its time until somebody changes it. `kind` keeps email or social, and `q` the ones whose name has all its words, without minding accents. `template=true` lists the ones of the templates instead, which are otherwise never among the others, and `template=any` both. One page (`limit` 1..200, 50 by default, and `offset`) plus `total` (#1420).",
      },
    },
    async (req) => listOutgoing(actorOf(req), req.query),
  );

  r.post(
    "/api/campaigns/deliveries",
    {
      ...canWrite,
      schema: {
        body: createOutgoingBody,
        summary: "Create an email or a post on its own",
        description:
          "Creates a draft of one `kind` with a name, and in the same step the campaign that keeps its files, with that name, so nobody has to choose one. `plannedOn`, `startFrom` and `copyFrom` work as when creating a delivery in a campaign. `isTemplate` makes a template with it, which takes no `plannedOn`. If anything fails, neither is created. A retry with the same `Idempotency-Key` returns the same one (#1420).",
      },
    },
    async (req, reply) => {
      const auth = getRequestAuthorizationContext(req);
      const delivery = await createOutgoing(auth, actorOf(req), req.body);
      reply.code(201);
      return delivery;
    },
  );

  r.get(
    "/api/campaigns/:id/deliveries",
    {
      ...canRead,
      schema: {
        params: campaignParams,
        querystring: deliveryListQuery,
        summary: "List a campaign's deliveries",
        description:
          "Deliveries of one campaign, newest first: `limit` (1..200, 50 by default), `offset` and `total`. `status` keeps drafts, approved or canceled ones, `kind` email or social. `scheduled=true` keeps the emails and posts waiting for their time, the next one first, and `false` the others. `send` says whether the send of each one started and how it is. Without their files, which come with each delivery (#1420).",
      },
    },
    async (req) => listDeliveries(actorOf(req), req.params.id, req.query),
  );

  r.post(
    "/api/campaigns/:id/deliveries",
    {
      ...canWrite,
      schema: {
        params: campaignParams,
        body: createDeliveryBody,
        summary: "Create a delivery",
        description:
          "Creates a draft of one `kind` with a name and, optionally, its files in order, up to 20. Each file of a social delivery can have an `altText`; an email answers 400 `campaign_delivery_not_social`. A delivery pins exact files: a rendered one also pins the version it was made from, taken from its render. Rendering or editing the piece later never changes it. A file of another campaign answers 404 `campaign_asset_not_found`. `startFrom` writes an email in the three languages and chooses who it is for: `place_reminder` asks whoever has a place thanks to an application to give it back if they are not coming, and needs `applications:review` (403 `campaign_audience_application_forbidden`) (H15). `plannedOn` is the day it is meant for, as in the plan. `copyFrom` writes it as another delivery of the same kind, of this campaign or of any other in the edition, templates too: its content, its channel, its audience and copies of its uploaded files. Rendered files stay out when it comes from another campaign, and an audience the caller could not choose leaves the email without one (#1420).",
      },
    },
    async (req, reply) => {
      const auth = getRequestAuthorizationContext(req);
      const { copyFrom } = req.body;
      const delivery = copyFrom
        ? await createDeliveryCopy(auth, actorOf(req), req.params.id, req.body, copyFrom)
        : await createDelivery(auth, actorOf(req), req.params.id, req.body);
      reply.code(201);
      return delivery;
    },
  );

  r.get(
    "/api/campaigns/:id/deliveries/:deliveryId",
    {
      ...canRead,
      schema: {
        params: deliveryParams,
        summary: "Read a delivery",
        description:
          "Its files in order, each with what it was rendered from, who approved it and when, in an email its content by language and its `audience`, and in a social delivery its `post`: channel, placement, language, text, in a forum `thread` with the title and the tags and, in Discord, `mentions` with who is notified. `send` says whether its send started and how it is, without numbers. `scheduledSend` is the last time somebody scheduled it: when, by whom and whether it waits, started, failed (`error` says why) or was canceled. `problems` lists what stops it from being approved or, once approved, from going out right now: nothing to send, an archived file or piece, a file nobody can trace to its version, a name its owner does not share (H18), a result that is not public and nobody confirmed when approving (H60) and, in an email, a language without subject or body, a body that cannot be read, an image that is not a file of the delivery or has no description, a file that is not PNG or JPEG, no audience or one whose form or role is gone (H52). In a social delivery also a channel that is not chosen, gone or disconnected, and what its network would refuse: the text, the number and kind of files, or their size, shape or length. When the provider does not answer, the channel is not checked (#1420).",
      },
    },
    async (req) => getDelivery(actorOf(req), req.params),
  );

  r.patch(
    "/api/campaigns/:id/deliveries/:deliveryId",
    {
      ...canWrite,
      preHandler: [...canWrite.preHandler, limitEmailSaves],
      schema: {
        params: deliveryParams,
        body: updateDeliveryBody,
        summary: "Edit a delivery",
        description:
          "Changes the name, the files, the content or the audience of an email, the post of a social delivery, or several at once. `items` is the whole list, with the `altText` of each file in a social delivery. `email` has the languages to change (`es`, `gl`, `en`): the whole content of each one, or null to remove it. `subject` and `preheader` are a single line; the images of the `body` are written as `asset:<id>` and must be in `items` before approving. A draft can be saved half written. `audience` is the whole audience, as in the count, or null to take it away. With `purpose` `event` the email also reaches who has not agreed to promotional email and has no link to unsubscribe, and each person with a place thanks to an application gets the link to give it back (H15, H51); a form, role, edition or person that cannot be used answers 400 `campaign_audience_group_unavailable` (`userIds` has the people), choosing by application without `applications:review`, 403 `campaign_audience_application_forbidden` (H54), reading a past edition without `campaigns:past-editions`, 403 `campaign_audience_editions_forbidden` (#2139), and adding people by hand without `campaigns:send`, 403 `campaign_audience_people_forbidden`. A social delivery with email content answers 400 `campaign_delivery_not_email`. `post` is the whole post of a social delivery: a `channelId` of `GET /api/campaigns/channels`, `placement`, `language` and `text`, and in Discord `mentions`, up to 10 roles of that channel's `roles`, people of its server or, with `canNotifyAll`, `everyone` and `here` with the kind `all`: any other answers 400 `campaign_mention_unknown`. On LinkedIn `mentions` are the accounts of `GET /api/campaigns/accounts`, with their `name`, that the text names as `@` and that exact name; one that the text does not name is not saved. A channel the provider does not have answers 400 `campaign_channel_unknown`, and choosing one while the provider does not answer, 503. One that another post of the campaign already has is accepted in both cases. An email with a post or an `altText` answers 400 `campaign_delivery_not_social`. `basedOn` is the `revision` the edit started from: 409 `campaign_delivery_changed` when it is not the current one. An approved delivery goes back to draft and loses its approval in the same step. Sending the current values changes nothing and keeps the approval. A canceled one answers 409 `campaign_delivery_canceled`, one whose send started 409 `campaign_delivery_sent` and one that is scheduled 409 `campaign_delivery_scheduled`. Up to 30 saves of email content a minute per person. Audited only when it loses an approval (H53, #1420).",
      },
    },
    async (req) =>
      updateDelivery(getRequestAuthorizationContext(req), actorOf(req), req.params, req.body),
  );

  r.put(
    "/api/campaigns/:id/deliveries/:deliveryId/plan",
    {
      ...canWrite,
      schema: {
        params: deliveryParams,
        body: planDeliveryBody,
        summary: "Plan the day of a delivery",
        description:
          "`plannedOn` is the day it is meant to go out, `YYYY-MM-DD` on the event's clock, or null for none. It is only a plan: nothing is sent because of it, and the revision and the approval stay. Repeating it changes nothing. A canceled delivery answers 409 `campaign_delivery_canceled`, one whose send started 409 `campaign_delivery_sent`, one that is scheduled 409 `campaign_delivery_scheduled` and one of a template 409 `campaign_is_template` (#1420).",
      },
    },
    async (req) => planDelivery(actorOf(req), req.params, req.body),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/approve",
    {
      ...canApprove,
      schema: {
        params: deliveryParams,
        body: approveDeliveryBody,
        summary: "Approve a delivery",
        description:
          "Approves exactly the `revision` the caller has seen: 409 `campaign_delivery_changed` when somebody changed it since. Its files and its email content or post are checked first; 409 `campaign_delivery_not_ready` lists what is wrong in `details.problems`. A result that is not public yet answers 409 `campaign_result_not_public` unless `confirmUnpublishedResult` is true, and then `approval.unpublishedResult` keeps it (H60). A file drawn with a company that is hidden answers 409 `campaign_company_not_public` unless `confirmHiddenCompany` is true, and `approval.hiddenCompany` keeps it (H45). The same is checked again before it goes out. Whoever created or edited it can approve it. Nothing is sent. Audited with who, when and which files (H53, #1420).",
      },
    },
    async (req) => approveDelivery(actorOf(req), req.params, req.body),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/withdraw-approval",
    {
      ...canApprove,
      schema: {
        params: deliveryParams,
        summary: "Withdraw a delivery's approval",
        description:
          "Takes an approved delivery back to draft with the same files. A draft is returned unchanged; a canceled one answers 409 `campaign_delivery_canceled`, one whose send started 409 `campaign_delivery_sent` and one that is scheduled 409 `campaign_delivery_scheduled`. Audited (H53, #1420).",
      },
    },
    async (req) => withdrawApproval(actorOf(req), req.params),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/cancel",
    {
      ...canWrite,
      schema: {
        params: deliveryParams,
        summary: "Cancel a delivery",
        description:
          "Ends a draft or an approved delivery for good; it stays readable. Its files can be deleted again if nothing else uses them. Canceling a canceled one returns it unchanged. Once its send started it answers 409 `campaign_delivery_sent`: stop the send instead. While it is scheduled, 409 `campaign_delivery_scheduled`. Audited (H53, #1420).",
      },
    },
    async (req) => cancelDelivery(actorOf(req), req.params),
  );

  r.delete(
    "/api/campaigns/:id/deliveries/:deliveryId",
    {
      ...canWrite,
      schema: {
        params: deliveryParams,
        summary: "Delete a delivery",
        description:
          "Deletes for good a draft or a canceled delivery and answers 204. Its files and pieces stay in the campaign. An approved one answers 409 `campaign_delivery_approved`: cancel it first. What went out or is about to is never deleted: 409 `campaign_delivery_sent` or `campaign_delivery_scheduled`. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      await deleteDelivery(actorOf(req), req.params);
      return reply.code(204).send();
    },
  );
}
