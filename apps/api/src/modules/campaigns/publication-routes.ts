import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { correctPublication } from "./publication-corrections.js";
import {
  cancelPublication,
  listPublications,
  publishDelivery,
  reschedulePublication,
  resolvePublication,
} from "./publications.js";
import { actorOf, canApproveAndSend, canRead, canSend } from "./route-access.js";
import {
  correctPublicationBody,
  deliveryParams,
  publicationListQuery,
  publicationParams,
  publishDeliveryBody,
  reschedulePublicationBody,
  resolvePublicationBody,
} from "./schemas.js";

const PUBLICATIONS = "/api/campaigns/:id/deliveries/:deliveryId/publications";

export function registerCampaignPublicationRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    PUBLICATIONS,
    {
      ...canSend,
      schema: {
        params: deliveryParams,
        body: publishDeliveryBody,
        summary: "Publish or schedule a social post",
        description:
          "Publishes an approved social delivery, in a few seconds or at `schedule`: `at`, an instant in ISO 8601 with its offset, and `timeZone`, the IANA zone the person chose it in, both returned as they are. Local times without an offset are refused. `revision` is the approved one the caller has seen (409 `campaign_delivery_changed`). Everything is checked now and again right before it goes out: approval, files, results, channel, campaign and edition. A post that has not started 15 minutes after its time does not go out by itself: it ends as `failed` with `campaign_publication_missed`. From here on the delivery cannot be edited, withdrawn or canceled, and has no second publication: 409 `campaign_delivery_scheduled` while it waits and 409 `campaign_delivery_sent` once it started, also for the second of two people who publish at once. Only a `failed` or `canceled` one lets it be published again. Other answers: 409 `campaign_delivery_not_approved`, 409 `campaign_delivery_not_ready`, 409 `campaign_archived`, 409 `edition_closed`, 400 `campaign_schedule_past`, 400 `campaign_delivery_not_social` and 503 `social_provider_not_configured`, with the missing variable in `details.variable`. Everything is checked again when it goes out, and whoever asked for it, or moved it last, still needs the permission then: otherwise it ends as `failed` with `campaign_publication_unauthorized` and everyone who can publish is told. The answer is 202: nothing is published yet. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      const publication = await publishDelivery(actorOf(req), req.params, req.body);
      reply.code(202);
      return publication;
    },
  );

  r.get(
    PUBLICATIONS,
    {
      ...canRead,
      schema: {
        params: deliveryParams,
        querystring: publicationListQuery,
        summary: "List the attempts to publish a delivery",
        description:
          "Every attempt, newest first: `limit` (1..200, 50 by default), `offset` and `total`. The last one also comes with the delivery, as `publication`. `status`: `accepted` means that the provider has it and it is not on the network yet, `published` that it is, and `unknown` that it may be. `content` is exactly what was sent: channel, placement, text, and each file with its alternative text and its `sha256`. `providerPostId` and `url` are the external references. `error` is a reason with its own copy and `providerReason` the provider's words (#1420).",
      },
    },
    async (req) => listPublications(actorOf(req), req.params, req.query),
  );

  r.post(
    `${PUBLICATIONS}/:publicationId/reschedule`,
    {
      ...canSend,
      schema: {
        params: publicationParams,
        body: reschedulePublicationBody,
        summary: "Change when a post goes out",
        description:
          "Another `schedule`, or null to publish it now, only while it is `scheduled`: afterwards 409 `campaign_publication_not_scheduled`, with the current `details.status`. 400 `campaign_schedule_past` for a time that has passed and 503 `social_provider_not_configured`. Audited (H53, #1420).",
      },
    },
    async (req) => reschedulePublication(actorOf(req), req.params, req.body.schedule),
  );

  r.post(
    `${PUBLICATIONS}/:publicationId/cancel`,
    {
      ...canSend,
      schema: {
        params: publicationParams,
        summary: "Cancel a scheduled post",
        description:
          "Only while it is `scheduled`: once it started, 409 `campaign_publication_not_scheduled`. The delivery keeps its approval and can be edited, canceled or published again. Canceling a canceled one returns it unchanged. Audited (H53, #1420).",
      },
    },
    async (req) => cancelPublication(actorOf(req), req.params),
  );

  r.post(
    `${PUBLICATIONS}/:publicationId/resolve`,
    {
      ...canSend,
      schema: {
        params: publicationParams,
        body: resolvePublicationBody,
        summary: "Say how a post in doubt ended",
        description:
          "For an `unknown` post, after looking at the network. `published`, with its `url` if there is one, closes it for good. `not_published` makes it `failed`, so the delivery can be published again, which can duplicate it. `risk` says how: `may_be_published`, it may be out already or about to be; `held_by_provider`, the provider has it and can still publish it by itself, for example when the account is connected again, so remove it there first. It has to be repeated in `acceptedRisk`: without it, or when it changed, 409 `campaign_publication_risk` with the current one in `details.risk`. Any other status answers 409 `campaign_publication_not_in_doubt`. Audited, with the accepted risk (H53, #1420).",
      },
    },
    async (req) => resolvePublication(actorOf(req), req.params, req.body),
  );

  r.post(
    `${PUBLICATIONS}/:publicationId/correct`,
    {
      ...canApproveAndSend,
      schema: {
        params: publicationParams,
        body: correctPublicationBody,
        summary: "Correct a published post",
        description:
          "Changes the whole `text` of a post that is already out and, in a forum, its `title`, at once and without another approval, so it asks for `campaigns:approve` and `campaigns:send`. Only in Discord, and only for a post whose `providerPostId` is known: 409 `campaign_publication_not_correctable` for any other. The files, the channel and who was notified stay as they are, and nobody is notified again. `basedOn` is the id of the `correction` the caller has seen, or null: 409 `campaign_publication_corrected` when there is another one or it is being made. 409 `campaign_delivery_not_ready` with what the network would refuse in `details.problems`, 409 `campaign_publication_gone` when somebody deleted the post there, 409 `social_channel_disconnected` or `social_content_rejected`, with the words of the network in `details.reason`, and 503 `social_rate_limited`: Discord takes two new titles every ten minutes. The answer has the new `correction`. Its `isConfirmed` is null while the network is asked and false when the network did not answer, and then the same text can be sent again. The same text as now changes nothing. `content` keeps what was sent first. Audited, without the text (H53, #1420).",
      },
    },
    async (req) => correctPublication(actorOf(req), req.params, req.body),
  );
}
