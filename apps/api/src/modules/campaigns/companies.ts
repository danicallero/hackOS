import type { CampaignFormatId } from "@hackos/shared/campaign-render";
import {
  type CampaignTemplateSpec,
  campaignCompanyImages,
} from "@hackos/shared/campaign-templates";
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

type Variant = Pick<CampaignPieceVariant, "companies" | "fields" | "images">;

/**
 * #2207: the companies a piece takes its logos from, in the order of the public page. A hidden one
 * is never drawn, because its reveal may be scheduled (H45). Null when it takes none: its template
 * has no place for them, its author uploaded the logos, or has still to choose.
 */
async function chosenCompanies(
  db: Queryable,
  { companies: place }: CampaignTemplateSpec,
  { companies: chosen, fields, images }: Variant,
) {
  const isUploaded = place?.images.some((name) => Object.hasOwn(images, name));
  if (!place || isUploaded || (place.byDefault === "none" && !chosen)) return null;
  const visible = (await listPublicSponsors(undefined, db)).filter(
    ({ enterpriseId, kind }) =>
      place.kinds.includes(kind) && (chosen?.includes(enterpriseId) ?? true),
  );
  const isDark = fields.logoSurface === "dark";
  return visible.map(({ enterpriseId: id, name, logoUrl, logoNegativeUrl }) => ({
    ...{ id, name },
    logoUrl: isDark ? logoNegativeUrl : logoUrl,
  }));
}

/** The images that the companies fill, so nobody is asked to upload them. */
export async function imagesOfCompanies(
  db: Queryable,
  template: CampaignTemplateSpec,
  variant: Variant,
): Promise<string[]> {
  const companies = await chosenCompanies(db, template, variant);
  return campaignCompanyImages(template).slice(0, companies?.length ?? 0);
}

/** The same companies, once it is known that all of them fit and have a logo. */
export async function companiesOf(
  db: Queryable,
  template: CampaignTemplateSpec,
  format: CampaignFormatId,
  variant: Variant,
): Promise<DrawnCompany[] | null> {
  if (template.companies?.notIn?.includes(format)) return null;
  const drawn = await chosenCompanies(db, template, variant);
  if (!drawn) return null;
  const limit = campaignCompanyImages(template).length;
  if (drawn.length > limit) {
    throw new ConflictError("Too many companies for this piece", {
      code: ERROR_REASONS.CAMPAIGN_COMPANY_LIMIT,
      limit,
    });
  }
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
  template: CampaignTemplateSpec,
  companies: readonly DrawnCompany[],
): Promise<Record<string, string>> {
  const names = campaignCompanyImages(template);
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
