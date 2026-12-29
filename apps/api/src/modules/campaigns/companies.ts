import type { CampaignFormatId } from "@hackos/shared/campaign-render";
import { campaignCollaboratorLimit } from "@hackos/shared/campaign-template-brand";
import { campaignCollaboratorImages, campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignCompanyProblem, CampaignPieceVariant } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { getObjectIfPresent, storageKeyOf } from "../../lib/storage.js";
import { ConflictError, ServiceUnavailableError } from "../../runtime/errors.js";
import { listPublicSponsors } from "../sponsors/service.js";
import { readLogo } from "./company-logo.js";

/** What is needed to draw one company. */
export interface DrawnCompany {
  id: number;
  name: string;
  logoUrl: string;
}

const refuseLogos = (companies: CampaignCompanyProblem[]) =>
  new ConflictError("The logo of a company is missing or cannot be read", {
    code: ERROR_REASONS.CAMPAIGN_COMPANY_LOGO,
    companies,
  });

/**
 * #2207: the companies a piece draws, in the order of the public page. A hidden one is never
 * drawn, because its reveal may be scheduled (H45). Null for a piece that draws none by design.
 */
export async function companiesOf(
  db: Queryable,
  { templateId, format }: { templateId: string; format: CampaignFormatId },
  { companies: chosen }: Pick<CampaignPieceVariant, "companies">,
): Promise<DrawnCompany[] | null> {
  const limit = campaignCollaboratorLimit(templateId, format);
  if (limit === 0) return null;
  const visible = (await listPublicSponsors("collaborator", db)).filter(
    ({ enterpriseId }) => chosen?.includes(enterpriseId) ?? true,
  );
  if (visible.length > limit) {
    throw new ConflictError("Too many companies for this piece", {
      code: ERROR_REASONS.CAMPAIGN_COMPANY_LIMIT,
      limit,
    });
  }
  const drawn = visible.map(({ enterpriseId: id, name, logoUrl }) => ({ id, name, logoUrl }));
  const missing = drawn.filter(({ logoUrl }) => !logoUrl);
  if (missing.length > 0) {
    throw refuseLogos(missing.map(({ id, name }) => ({ id, name, reason: "missing" })));
  }
  return drawn as DrawnCompany[];
}

/** Of the logos read last. A preview asks for them at each pause while someone writes. */
const recent = new Map<string, Promise<Buffer | null>>();
const MAX_RECENT = 24;

/** `logo_url` can be written by hand, so it must not open the private files of others. */
const LOGO_KEY = /^enterprises\/\d+\/logo-[\w.-]+$/;

function logoKeyOf(url: string): string | null {
  const key = storageKeyOf(url);
  return key && LOGO_KEY.test(key) ? key : null;
}

/** Every upload has its own key, so what one holds never changes. */
async function logoOf({ logoUrl }: DrawnCompany): Promise<Buffer | null> {
  const key = logoKeyOf(logoUrl);
  if (!key) return null;
  const reading = recent.get(key) ?? readStoredLogo(key);
  recent.delete(key);
  recent.set(key, reading);
  for (const oldest of [...recent.keys()].slice(0, -MAX_RECENT)) recent.delete(oldest);
  const logo = await reading.catch((error: unknown) => {
    recent.delete(key);
    throw error;
  });
  if (!logo) recent.delete(key);
  return logo;
}

async function readStoredLogo(key: string): Promise<Buffer | null> {
  const object = await getObjectIfPresent(key);
  if (!object?.Body) return null;
  const bytes = await object.Body.transformToByteArray().catch((error: unknown) => {
    throw new ServiceUnavailableError(`A logo was cut halfway: ${String(error)}`);
  });
  return readLogo(Buffer.from(bytes));
}

/** The logos in base64, by the name the template gives to each. */
export async function readCompanyLogos(
  templateId: string,
  companies: readonly DrawnCompany[],
): Promise<Record<string, string>> {
  const template = campaignTemplate(templateId);
  const names = template ? campaignCollaboratorImages(template) : [];
  const images: Record<string, string> = {};
  const unreadable: CampaignCompanyProblem[] = [];
  for (const [index, company] of companies.entries()) {
    const logo = await logoOf(company);
    if (logo) images[names[index] as string] = logo.toString("base64");
    else unreadable.push({ id: company.id, name: company.name, reason: "unreadable" });
  }
  if (unreadable.length > 0) throw refuseLogos(unreadable);
  return images;
}
