import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessConfig } from "../../lib/route-policy.js";
import { requireEnterpriseAccess } from "../sponsor-access/access.js";
import { sendCampaignFile } from "./asset-files.js";
import {
  companyPostFile,
  decideCompanyReview,
  listCompanyPostReviews,
  requestCompanyReview,
  withdrawCompanyReview,
} from "./company-reviews.js";
import { actorOf, canWrite } from "./route-access.js";
import {
  assetFileQuery,
  campaignParams,
  companyPostFileParams,
  companyPostParams,
  companyReviewBody,
  companyReviewParams,
  decideCompanyReviewBody,
  deliveryParams,
} from "./schemas.js";

const ofCompany = { source: "params", field: "id" } as const;
const companyConfig = routeAccessConfig({
  kind: "contextual",
  policy: "enterprise-access",
  resource: ofCompany,
});

/** #2207: the company of a post approves it before it goes out. */
export function registerCompanyReviewRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/campaigns/:id/deliveries/:deliveryId/company-reviews",
    {
      ...canWrite,
      schema: {
        params: deliveryParams,
        body: companyReviewBody,
        summary: "Ask a company to approve a post",
        description:
          "Shows the post to the representatives of a company of the edition, in their portal, and notifies them. Until they approve it, `problems` has `company_review_pending` and the post is neither approved nor published. `companyReviews` of the delivery says how it goes. Changing the text, the channel or the files after an answer asks them again; a new name or planned day does not. Asking twice changes nothing. An email answers 400 `campaign_delivery_not_social`, a post without a channel or content 409 `campaign_delivery_not_ready` and a company without representatives 409 `campaign_review_no_representatives`. A file that shows a name, a result or another company that is not public answers 409 `campaign_name_not_public`, `campaign_result_not_public` or `campaign_company_not_public` (H18, H45, H60). Audited (H53, #2207).",
      },
    },
    async (req) => requestCompanyReview(actorOf(req), req.params, req.body.enterpriseId),
  );

  r.delete(
    "/api/campaigns/:id/deliveries/:deliveryId/company-reviews/:enterpriseId",
    {
      ...canWrite,
      schema: {
        params: companyReviewParams,
        summary: "Stop asking a company about a post",
        description:
          "The post no longer needs that company, whatever it answered, and leaves its portal. Repeating it changes nothing. One that is scheduled answers 409 `campaign_delivery_scheduled` and one that went out 409 `campaign_delivery_sent`. Audited (H53, #2207).",
      },
    },
    async (req) => withdrawCompanyReview(actorOf(req), req.params),
  );

  r.get(
    "/api/enterprises/:id/post-reviews",
    {
      preHandler: requireEnterpriseAccess(ofCompany),
      config: companyConfig,
      schema: {
        params: campaignParams,
        summary: "The posts a company is asked about",
        description:
          "Each post with its channel, text and files as they would go out, `status`, the `comment` of the company, who answered and when, newest first. Nothing of its campaign. For the representatives of the company and whoever manages companies; `canDecide` is true only for the first (H44, #2207).",
      },
    },
    async (req) => listCompanyPostReviews(actorOf(req), req.params.id),
  );

  r.get(
    "/api/enterprises/:id/post-reviews/:deliveryId/files/:assetId",
    {
      preHandler: requireEnterpriseAccess(ofCompany),
      config: { ...companyConfig, takesEditionInQuery: true },
      schema: {
        params: companyPostFileParams,
        querystring: assetFileQuery,
        summary: "A file of a post a company is asked about",
        description:
          "Its bytes, only while the company is asked about that post and the post has the file. `Range` and `edition` work as in the files of a campaign. One that shows a name, a result or another company that is not public answers 409, as when asking (H18, H45, H60, #2207).",
      },
    },
    async (req, reply) => sendCampaignFile(req, reply, await companyPostFile(req.params)),
  );

  r.post(
    "/api/enterprises/:id/post-reviews/:deliveryId/decision",
    {
      preHandler: [requireEnterpriseAccess(ofCompany), idempotencyGuard],
      config: companyConfig,
      schema: {
        params: companyPostParams,
        body: decideCompanyReviewBody,
        summary: "Approve a post or ask for changes",
        description:
          "Answers for the company about exactly the `revision` that was read: 409 `campaign_delivery_changed` when the post changed since. `changes_requested` needs a `comment`. Only a representative of the company answers (403), and only once: 409 `campaign_review_decided`. A post nobody asks about any more answers 404 `campaign_review_not_found`. Whoever asked is notified. Audited without the comment (H44, H53, #2207).",
      },
    },
    async (req) => decideCompanyReview(actorOf(req), req.params, req.body),
  );
}
