import type { CampaignPiecePreview } from "@hackos/shared/campaign-render";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { campaignPieceTemplate, campaignRevealedFacts } from "@hackos/shared/campaign-templates";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool } from "../../db/pool.js";
import { BadRequestError, ServiceUnavailableError } from "../../runtime/errors.js";
import { readBrandColors } from "../brand/colors.js";
import { readPieceBrand } from "../brand/files.js";
import { companiesOf, readCompanyLogos } from "./companies.js";
import { assertDesignOf, findPiece } from "./pieces.js";
import { assertBrandComplete } from "./render-brand.js";
import { drawingProblems, refuseProblems } from "./render-check.js";
import { previewRemotely, RenderFailure } from "./render-client.js";
import { readImages } from "./render-files.js";
import { assertRenderConfigured } from "./renders.js";
import type { PieceParams, PreviewPieceInput } from "./schemas.js";
import { getCampaign } from "./service.js";

/**
 * What the author is writing, saved or not, drawn with today's template. H18: a name that its
 * owner does not share is not refused here, because the page only shows the words that came in the
 * request, to whoever sent them. Making a file of it is what `requestRenders` refuses.
 */
export async function previewPiece(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  { language, format, variant, design }: PreviewPieceInput,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  assertRenderConfigured();
  await getCampaign(actorId, campaignId);
  const { templateId } = await findPiece(pool, campaignId, pieceId);
  const template = campaignPieceTemplate(templateId, design, { isDraft: true });
  if (!template) {
    throw new BadRequestError(`Unknown template "${templateId}"`, {
      code: ERROR_REASONS.CAMPAIGN_TEMPLATE_UNKNOWN,
    });
  }
  assertDesignOf({ templateId }, design);
  const problems = await drawingProblems(pool, { campaignId, template }, variant);
  refuseProblems(problems.map((problem) => ({ language, ...problem })));
  const { fields } = variant;
  const drawn = { format, fields, images: Object.keys(variant.images), design };
  await assertBrandComplete(pool, template.id, [drawn]);
  const companies = await companiesOf(pool, template, format, variant);
  const logos = await readCompanyLogos(template, companies ?? []);
  const confirmedPublic = campaignRevealedFacts(template, fields);
  try {
    return await previewRemotely(
      {
        request: {
          ...{ template: template.id, format, locale: language, output: "png", fields },
          ...(design && { design }),
          ...(confirmedPublic.length > 0 && { confirmedPublic }),
        },
        images: { ...(await readImages(variant.images)), ...logos },
        colors: await readBrandColors(pool),
        brand: await readPieceBrand(campaignBrandSlots(template.id, drawn)),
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
