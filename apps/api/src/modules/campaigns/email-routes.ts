import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { sendCampaignFile } from "./asset-files.js";
import { findEmailImage } from "./email-images.js";
import { previewEmail, previewPlaceReminder } from "./email-preview.js";
import { requestEmailTest } from "./email-tests.js";
import { actorOf, canRead, canWrite } from "./route-access.js";
import {
  deliveryParams,
  emailImageParams,
  emailStartPreviewQuery,
  emailTestBody,
  previewEmailBody,
} from "./schemas.js";

export function registerCampaignEmailRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/email-preview",
    {
      ...access({
        kind: "capability",
        capability: CAPABILITIES.CAMPAIGNS_READ,
        emailVerification: "none",
      }),
      preHandler: [
        requireCapability(CAPABILITIES.CAMPAIGNS_READ),
        // H52: reading hostile content can take a second.
        rateLimitGuard("campaign-email-preview", { windowSeconds: 60, max: 30 }, keyByUser),
      ],
      schema: {
        params: deliveryParams,
        body: previewEmailBody,
        summary: "Preview a campaign email",
        description:
          "What a person who reads `language` receives, made by the code that will send it: `subject`, `html`, `text` and the `warnings` about what the email does not keep. Without `content` it uses what is saved, and `language` in the answer is another one when the email does not have it. `content` and `items` preview an edit without saving it, and so does `placeLink`: whether to show the link to give back a place, which in an email about the event only whoever has one receives (H15). A body that cannot be read answers 400 `email_content_empty`, `email_content_too_long` or `email_content_too_complex`; a delivery without content, 409 `campaign_delivery_not_ready`; a social one, 400 `campaign_delivery_not_email`. The address of each image, in `images`, does not work until the delivery is approved. `html` has no scripts, but show it only in a sandboxed frame. 30 a minute per person (H52, #1420).",
      },
    },
    async (req) => previewEmail(actorOf(req), req.params, req.body),
  );

  r.get(
    "/api/campaigns/email-starts/place_reminder/preview",
    {
      ...canRead,
      preHandler: [
        requireCapability(CAPABILITIES.CAMPAIGNS_READ),
        rateLimitGuard("campaign-email-preview", { windowSeconds: 60, max: 30 }, keyByUser),
      ],
      schema: {
        querystring: emailStartPreviewQuery,
        summary: "Preview the place reminder before creating it",
        description:
          "The email that `startFrom: place_reminder` would write for the viewed edition, in one `language`, with the same answer as the preview of an email. Creates nothing. It shares the limit of 30 previews a minute per person (H15, #1420).",
      },
    },
    async (req) => previewPlaceReminder(req.query.language),
  );

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/email-test",
    {
      ...canWrite,
      preHandler: [
        ...canWrite.preHandler,
        // Refused ones count too: the answer tells who can read campaigns.
        rateLimitGuard("campaign-email-test", { windowSeconds: 3600, max: 10 }, keyByUser),
      ],
      schema: {
        params: deliveryParams,
        body: emailTestBody,
        summary: "Send a test of a campaign email",
        description:
          "Queues the saved email, approved or not, for the addresses of `to` (up to 5), one message for each of `languages`. The subject starts with a mark that says it is a test, the images go inside the message and there is no unsubscribe link. It changes nothing in the delivery and is not a send. Every address must be the verified one of an account that can read or edit campaigns in this edition; otherwise nothing is queued and 400 `campaign_email_test_recipient_refused` gives in `details.refused` their positions in `to`. A draft with `problems` can be tested, except when a language has nothing to send or shows a file that nobody may see now (H18, H60): 409 `campaign_delivery_not_ready`. Other answers: 400 `campaign_delivery_not_email`, 409 `campaign_delivery_canceled` and 409 `campaign_email_test_too_heavy` when the images of a language add up to more than `details.maxMb`. The answer is 202 with how many `messages` were queued, which does not mean delivered. The message has what is saved when it leaves, normally within seconds, and does not leave if it could not be asked for by then. Up to 10 requests an hour per person and 30 per campaign. Audited without addresses (H53, H54, #1420).",
      },
    },
    async (req, reply) => {
      const queued = await requestEmailTest(actorOf(req), req.params, req.body);
      reply.code(202);
      return queued;
    },
  );

  r.get(
    "/api/public/campaign-images/:token",
    {
      ...access({ kind: "token", policy: "campaign-email-image" }),
      schema: {
        params: emailImageParams,
        summary: "Load an image of a campaign email",
        description:
          "The address of an image inside a sent email, which mail clients open without a session. The signed token names one file of one email delivery and is the same for every recipient. It works only while that delivery is approved and pins the file, and while everything a rendered file shows is public (H18, H60). Anything else answers the same 404. Never cached (#1420).",
      },
    },
    async (req, reply) => sendCampaignFile(req, reply, await findEmailImage(req.params.token)),
  );
}
