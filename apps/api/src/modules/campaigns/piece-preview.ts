import type { CampaignPiecePreview } from "@hackos/shared/campaign-render";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { campaignTemplateExample } from "@hackos/shared/campaign-template-examples";
import { campaignPieceTemplate, campaignRevealedFacts } from "@hackos/shared/campaign-templates";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import sharp from "sharp";
import { pool } from "../../db/pool.js";
import { BadRequestError, ServiceUnavailableError } from "../../runtime/errors.js";
import { readPieceBrand } from "../brand/files.js";
import { companiesOf, companyLevels, readCompanyLogos } from "./companies.js";
import { assertDesignOf, findPiece } from "./pieces.js";
import { assertBrandComplete } from "./render-brand.js";
import { drawingProblems, refuseProblems } from "./render-check.js";
import { previewRemotely, RenderFailure } from "./render-client.js";
import { readImages } from "./render-files.js";
import { assertRenderConfigured } from "./renders.js";
import type {
  PieceParams,
  PreviewPieceInput,
  PreviewTemplateInput,
  TemplateParams,
} from "./schemas.js";
import { getCampaign } from "./service.js";

/** The place of a logo, gray to be seen on any background. */
const EXAMPLE_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 64 32">
  <g fill="none" stroke="#7d8494" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
    <rect x="2" y="2" width="60" height="28" rx="4"/><path d="m18 24 9-10 7 7 4-4 8 7"/>
    <circle cx="40" cy="10" r="2.5"/></g></svg>`;

const exampleLogo = async () =>
  (await sharp(Buffer.from(EXAMPLE_LOGO)).png().toBuffer()).toString("base64");

/**
 * What the author is writing, saved or not, drawn with today's template. H18: a name that its
 * owner does not share is not refused here, because the page only shows the words that came in the
 * request, to whoever sent them. Making a file of it is what `requestRenders` refuses. What is still
 * missing is drawn with an example, so the author sees the piece from the start.
 */
export async function previewPiece(
  actorId: number,
  { id: campaignId, pieceId }: PieceParams,
  input: PreviewPieceInput,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  assertRenderConfigured();
  await getCampaign(actorId, campaignId);
  const { templateId } = await findPiece(pool, campaignId, pieceId);
  return preview({ campaignId, templateId }, input, caller);
}

/** #1420: a template before there is a piece of it, to choose it by how it looks. */
export async function previewTemplate(
  { templateId }: TemplateParams,
  { fields, ...input }: PreviewTemplateInput,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  assertRenderConfigured();
  return preview(
    { campaignId: null, templateId },
    { ...input, variant: { fields, images: {} } },
    caller,
  );
}

async function preview(
  { campaignId, templateId }: { campaignId: number | null; templateId: string },
  { language, format, variant, design }: PreviewPieceInput,
  caller: AbortSignal,
): Promise<CampaignPiecePreview> {
  const template = campaignPieceTemplate(templateId, design, { isDraft: true });
  if (!template) {
    throw new BadRequestError(`Unknown template "${templateId}"`, {
      code: ERROR_REASONS.CAMPAIGN_TEMPLATE_UNKNOWN,
    });
  }
  assertDesignOf({ templateId }, design);
  const problems = await drawingProblems(pool, { campaignId, template }, variant);
  const missing = problems.filter(({ reason }) => reason === "missing");
  refuseProblems(
    problems
      .filter((problem) => !missing.includes(problem))
      .map((problem) => ({ language, ...problem })),
  );
  const isMissing = (part: string, name: string) =>
    missing.some((problem) => problem.part === part && problem.name === name);
  const examples = Object.entries(campaignTemplateExample(template.id, language)).filter(([name]) =>
    isMissing("field", name),
  );
  const companies = await companiesOf(pool, template, format, variant);
  const fields = {
    ...{ ...variant.fields, ...Object.fromEntries(examples) },
    ...companyLevels(template, companies),
  };
  const noImage = (template.requiredImages ?? []).filter((name) => isMissing("image", name));
  const drawn = { format, fields, images: Object.keys(variant.images), design };
  await assertBrandComplete(template.id, [drawn]);
  const logos = await readCompanyLogos(template, companies ?? []);
  const example = noImage.length > 0 ? await exampleLogo() : "";
  const confirmedPublic = campaignRevealedFacts(template, fields);
  try {
    return await previewRemotely(
      {
        request: {
          ...{ template: template.id, format, locale: language, output: "png" },
          fields,
          ...(design && { design }),
          ...(confirmedPublic.length > 0 && { confirmedPublic }),
        },
        images: {
          ...(await readImages(variant.images)),
          ...logos,
          ...Object.fromEntries(noImage.map((name) => [name, example])),
        },
        ...(await readPieceBrand(campaignBrandSlots(template.id, drawn))),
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
