import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { callerSignal } from "../../lib/caller-signal.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import { previewPiece, previewTemplate } from "./piece-preview.js";
import { cancelRender, getRender, listRenders, requestRenders } from "./renders.js";
import { actorOf, canRead, canRender } from "./route-access.js";
import {
  campaignParams,
  pieceParams,
  pieceVersionParams,
  previewPieceBody,
  previewTemplateBody,
  renderListQuery,
  renderParams,
  requestRendersBody,
  templateParams,
  templateStartQuery,
} from "./schemas.js";
import { templateStart } from "./template-start.js";

/** One bucket for everything that is only drawn to be looked at. */
const canPreview = {
  ...canRead,
  preHandler: [
    canRead.preHandler,
    rateLimitGuard("campaign-piece-preview", { windowSeconds: 60, max: 90 }, keyByUser),
  ],
};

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
          "Asks for one file per combination of `languages`, `formats` and `outputs` and answers 202 at once with a render for each, in that order; a worker makes them in the background. A file that is already pending, or made and still active, is returned instead of made again, unless a file of the brand or a company's logo it was drawn with has changed since. Everything is checked before any is queued: 400 `campaign_render_invalid` lists each problem in `details.problems` by language and field or image, names their owners do not share included; a result that is not public yet can be made (H18, H60). A version saved for another version of its template answers 409 `campaign_template_changed`, and a piece that uses files the brand lacks 409 `campaign_brand_missing`, with them in `details.slots` (#2138). A template that takes logos from Empresas draws the visible companies of its kinds, or the ones in the `companies` of its variant, hidden or not, unless its logos are uploaded: 409 `campaign_company_logo` names in `details.companies` the ones without a logo that can be drawn, and `campaign_company_limit` says in `details.limit` how many fit (#2207). Up to 84 pending per person: 409 `campaign_render_limit`. Without a render worker in this deployment, 503 `campaign_render_not_configured` names the missing variables. Audited (H53, #1420).",
      },
    },
    async (req, reply) => {
      const renders = await requestRenders(actorOf(req), req.params, req.body);
      reply.code(202);
      return renders;
    },
  );

  r.post(
    "/api/campaigns/:id/pieces/:pieceId/preview",
    {
      ...canPreview,
      schema: {
        params: pieceParams,
        body: previewPieceBody,
        summary: "Preview a piece while it is written",
        description:
          "Draws `variant`, saved or not, in one language and format with the current template, and answers a page without scripts that needs no other file, with the second a still is taken at in `stillAtSeconds`. A piece of the `design` template also sends its `design`, whose texts and images can still be missing. Nothing is stored or queued. The render worker draws one preview at a time, whatever it renders meanwhile, so this waits up to 20 s for its turn; closing the connection gives the turn up. A required text or image that is missing is drawn with an example. What cannot be drawn answers 400 `campaign_render_invalid` as a render does, except for a name that its owner does not share: the page only shows the words of the request. 409 `campaign_brand_missing` names in `details.slots` the files of the brand it uses and the edition lacks (#2138), and a company's logo is refused as in a render (#2207). 503 `campaign_render_not_configured` without a render worker and 503 with the reason while it does not answer. Up to 90 a minute per person (#1420).",
      },
    },
    async (req, reply) => previewPiece(actorOf(req), req.params, req.body, callerSignal(reply)),
  );

  r.get(
    "/api/campaigns/templates/:templateId/start",
    {
      ...canRead,
      schema: {
        params: templateParams,
        querystring: templateStartQuery,
        summary: "Read what a template can start with",
        description:
          "What hackOS already knows of the viewed edition, as `fields` of the template in `language`: its dates, venue and hours, and the days left until it starts, counted from `day` (today without it) and left out once it has started. `activity` and `meal` have in `subjects` each item of the public schedule that has not ended by then, or all of them when none is left; `schedule` has the same by days, in parts of up to six rows; `winners` each published result, with the sponsor of its challenge when it is visible; and `information`, `notice` and `photo` the posts that are written every year. Each has its `label` and its own `fields`. Only what anybody can see without an account (H47, H60). A text that does not fit the template is left out. An unknown template answers 400 `campaign_template_unknown` (#1420).",
      },
    },
    async (req) => templateStart(req.params, req.query),
  );

  r.post(
    "/api/campaigns/templates/:templateId/preview",
    {
      ...canPreview,
      schema: {
        params: templateParams,
        body: previewTemplateBody,
        summary: "Preview a template before making a piece of it",
        description:
          "Draws the template with these `fields`, in one language and format and with the brand of the deployment, as the preview of a piece does: nothing is stored, and a required text or image that is missing is drawn with an example. It takes no images, which belong to a campaign. The `design` template also needs its `design`. Same errors and the same 90 a minute per person as the preview of a piece (#1420).",
      },
    },
    async (req, reply) => previewTemplate(req.params, req.body, callerSignal(reply)),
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
