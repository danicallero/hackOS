import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { cancelRender, getRender, listRenders, requestRenders } from "./renders.js";
import { actorOf, canRead, canRender } from "./route-access.js";
import {
  campaignParams,
  pieceVersionParams,
  renderListQuery,
  renderParams,
  requestRendersBody,
} from "./schemas.js";

export function registerCampaignRenderRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    "/api/campaigns/:id/pieces/:pieceId/versions/:number/renders",
    {
      ...canRender,
      schema: {
        params: pieceVersionParams,
        body: requestRendersBody,
        summary: "Render a version of a piece",
        description:
          "Asks for one file per combination of `languages`, `formats` and `outputs` and answers 202 at once with a render for each, in that order; a worker makes them in the background. A file that is already pending, or made and still active, is returned instead of made again. Everything is checked before any is queued: 400 `campaign_render_invalid` lists each problem in `details.problems` by language and field or image, names their owners do not share included; a result that is not public yet can be made (H18, H60). A version saved for another version of its template answers 409 `campaign_template_changed`. Up to 72 pending per person: 409 `campaign_render_limit`. Without a render worker in this deployment, 503 `campaign_render_not_configured` names the missing variables. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      const renders = await requestRenders(actorOf(req), req.params, req.body);
      reply.code(202);
      return renders;
    },
  );

  r.get(
    "/api/campaigns/:id/renders",
    {
      ...canRead,
      schema: {
        params: campaignParams,
        querystring: renderListQuery,
        summary: "List a campaign's renders",
        description:
          "Renders of one campaign, newest first: `limit` (1..200, 50 by default), `offset` and `total`. `pieceId` keeps one piece's, `status` one state's. It has everything the `campaigns` scope of `/api/realtime/stream` sends, so a page that missed events reads it again (#1420).",
      },
    },
    async (req) => listRenders(actorOf(req), req.params.id, req.query),
  );

  r.get(
    "/api/campaigns/:id/renders/:renderId",
    {
      ...canRead,
      schema: {
        params: renderParams,
        summary: "Read one render",
        description:
          "Its version, template, language, format and output, with `status`, `progress`, the reason in `error` and, once made, the generated file in `assetId` (#1420).",
      },
    },
    async (req) => getRender(actorOf(req), req.params),
  );

  r.post(
    "/api/campaigns/:id/renders/:renderId/cancel",
    {
      ...canRender,
      schema: {
        params: renderParams,
        summary: "Cancel a render",
        description:
          "Takes it out of the queue or stops it, whoever asked for it; nothing is stored. Canceling a canceled one returns it unchanged; one that succeeded or failed answers 409 `campaign_render_finished`. Audited (H53, #1420).",
      },
    },
    async (req) => cancelRender(actorOf(req), req.params),
  );
}
