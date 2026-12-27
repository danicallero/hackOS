import type { CampaignPiecePreview } from "@hackos/shared/campaign-render";
import { campaignRevealedFacts, campaignTemplate } from "@hackos/shared/campaign-templates";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool } from "../../db/pool.js";
import { BadRequestError, ServiceUnavailableError } from "../../runtime/errors.js";
import { findPiece } from "./pieces.js";
import { drawingProblems, refuseProblems } from "./render-check.js";
import { previewRemotely, RenderFailure } from "./render-client.js";
import { readImages } from "./render-files.js";
import { assertRenderConfigured } from "./renders.js";
import type { PieceParams, PreviewPieceInput } from "./schemas.js";
import { getCampaign } from "./service.js";

/**
 * What the author is writing, saved or not, drawn with today's template. H60, H18: a result that
 * is not public yet is not refused here, because the page only shows the words that came in the
 * request, to whoever sent them. Making a file of it is what `requestRenders` refuses.
 */
export async function previewPiece(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  { language, format, variant }: PreviewPieceInput,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  assertRenderConfigured();
  await getCampaign(actorId, campaignId);
  const { templateId } = await findPiece(pool, campaignId, pieceId);
  const template = campaignTemplate(templateId);
  if (!template) {
    throw new BadRequestError(`Unknown template "${templateId}"`, {
      code: ERROR_REASONS.CAMPAIGN_TEMPLATE_UNKNOWN,
    });
  }
  const problems = await drawingProblems(pool, { campaignId, template }, variant);
  refuseProblems(problems.map((problem) => ({ language, ...problem })));
  const { fields } = variant;
  const confirmedPublic = campaignRevealedFacts(template, fields);
  try {
    return await previewRemotely(
      {
        request: {
          ...{ template: template.id, format, locale: language, output: "png", fields },
          ...(confirmedPublic.length > 0 && { confirmedPublic }),
        },
        images: await readImages(variant.images),
      },
      caller,
    );
  } catch (error) {
    if (!(error instanceof RenderFailure)) throw error;
    throw new ServiceUnavailableError(error.message, {
      code: error.reason ?? ERROR_REASONS.CAMPAIGN_RENDER_UNAVAILABLE,
    });
  }
}
