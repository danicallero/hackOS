import { CAMPAIGN_RENDER_IMAGE_MAX_PIXELS } from "@hackos/shared/campaign-render";
import {
  type CampaignTemplateSpec,
  campaignFieldProblems,
  campaignImageProblems,
  campaignPieceTemplate,
} from "@hackos/shared/campaign-templates";
import type {
  CampaignAsset,
  CampaignPieceContent,
  CampaignPieceVariant,
  CampaignPieceVersion,
  CampaignRenderProblem,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import type { Queryable } from "../../db/pool.js";
import { BadRequestError, ConflictError } from "../../runtime/errors.js";
import { imagesOfCompanies } from "./companies.js";
import { unpublishedFields } from "./public-results.js";

type Problem = Omit<CampaignRenderProblem, "language">;
type ImageAsset = Pick<CampaignAsset, "id" | "kind" | "origin" | "width" | "height">;

/**
 * The template as the version was written for. Drawing an old version with a newer template
 * would silently give another image, so the author has to look at it and save it again.
 */
export function templateOfVersion({
  template: { id, version },
  design,
}: Pick<CampaignPieceVersion, "template" | "design">): CampaignTemplateSpec {
  const template = campaignPieceTemplate(id, design);
  if (!template) {
    throw new BadRequestError(`Unknown template "${id}"`, {
      code: ERROR_REASONS.CAMPAIGN_TEMPLATE_UNKNOWN,
    });
  }
  if (template.version !== version) {
    throw new ConflictError("The template has another version since this one was saved", {
      code: ERROR_REASONS.CAMPAIGN_TEMPLATE_CHANGED,
      currentVersion: template.version,
    });
  }
  return template;
}

function imageReason(asset: ImageAsset | undefined): Problem["reason"] | null {
  if (!asset) return "not_found";
  if (asset.kind !== "image") return "not_image";
  if (asset.origin !== "uploaded") return "not_uploaded";
  const isTooLarge = asset.width * asset.height > CAMPAIGN_RENDER_IMAGE_MAX_PIXELS;
  return isTooLarge ? "too_many_pixels" : null;
}

async function assetProblems(
  db: Queryable,
  campaignId: number | null,
  images: CampaignPieceVariant["images"],
): Promise<Problem[]> {
  const { rows } = await db.query<ImageAsset>(
    `SELECT id, kind, origin, width, height FROM campaign_assets
      WHERE campaign_id = $1 AND id = ANY($2::int[])`,
    [campaignId, Object.values(images)],
  );
  return Object.entries(images).flatMap(([name, assetId]) => {
    const reason = imageReason(rows.find(({ id }) => id === assetId));
    return reason ? [{ part: "image" as const, name, reason }] : [];
  });
}

interface Checked {
  /** Null for a template that no campaign has yet, which has no images to choose from. */
  campaignId: number | null;
  template: CampaignTemplateSpec;
}

/**
 * Everything the render would refuse, in one go; empty when it can be asked for. A result that is
 * not public yet can be prepared (H60); a name its owner hides cannot (H18).
 */
export async function variantProblems(
  db: Queryable,
  { campaignId, template }: Checked,
  variant: CampaignPieceVariant,
): Promise<Problem[]> {
  const unpublished = await unpublishedFields(db, template, variant.fields);
  return [
    ...(await drawingProblems(db, { campaignId, template }, variant)),
    ...unpublished
      .filter(({ fact }) => fact === "member-names")
      .map(({ name }) => ({ part: "field" as const, name, reason: "not_public" as const })),
  ];
}

/** What stops the piece from being drawn at all, whoever is going to see it. */
export async function drawingProblems(
  db: Queryable,
  { campaignId, template }: Checked,
  variant: CampaignPieceVariant,
): Promise<Problem[]> {
  const { fields, images } = variant;
  const { requiredImages = [] } = template;
  const given = await imagesOfCompanies(db, template, variant);
  const names = [...Object.keys(images), ...given.filter((name) => requiredImages.includes(name))];
  return [
    ...campaignFieldProblems(template, fields).map((problem) => ({
      part: "field" as const,
      ...problem,
    })),
    ...campaignImageProblems(template, names).map((problem) => ({
      part: "image" as const,
      ...problem,
    })),
    ...(await assetProblems(db, campaignId, images)),
  ];
}

export async function assertRenderable(
  db: Queryable,
  checked: Checked,
  content: CampaignPieceContent,
  languages: readonly Language[],
): Promise<void> {
  const problems: CampaignRenderProblem[] = [];
  for (const language of languages) {
    const variant = content[language];
    const found: Problem[] = variant
      ? await variantProblems(db, checked, variant)
      : [{ part: "language", name: null, reason: "missing" }];
    problems.push(...found.map((problem) => ({ language, ...problem })));
  }
  refuseProblems(problems);
}

export function refuseProblems(problems: readonly CampaignRenderProblem[]): void {
  if (problems.length === 0) return;
  throw new BadRequestError("This version cannot be rendered as it is", {
    code: ERROR_REASONS.CAMPAIGN_RENDER_INVALID,
    problems,
  });
}
