import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireCapability } from "../../lib/capabilities.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { routeAccessOption as access } from "../../lib/route-policy.js";
import { sendCampaignFile } from "./asset-files.js";
import { findEmailImage } from "./email-images.js";
import { previewEmail } from "./email-preview.js";
import { actorOf } from "./route-access.js";
import { deliveryParams, emailImageParams, previewEmailBody } from "./schemas.js";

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
          "What a person who reads `language` receives, made by the code that will send it: `subject`, `html`, `text` and the `warnings` about what the email does not keep. Without `content` it uses what is saved, and `language` in the answer is another one when the email does not have it. `content` and `items` preview an edit without saving it. A body that cannot be read answers 400 `email_content_empty`, `email_content_too_long` or `email_content_too_complex`; a delivery without content, 409 `campaign_delivery_not_ready`; a social one, 400 `campaign_delivery_not_email`. The address of each image, in `images`, does not work until the delivery is approved. `html` has no scripts, but show it only in a sandboxed frame. 30 a minute per person (H52, #1420).",
      },
    },
    async (req) => previewEmail(actorOf(req), req.params, req.body),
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
