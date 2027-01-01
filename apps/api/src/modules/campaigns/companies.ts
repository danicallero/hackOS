import type { CampaignFormatId } from "@hackos/shared/campaign-render";
import {
  type CampaignTemplateSpec,
  campaignCompanyImages,
  chosenCampaignCompanies,
  takesCampaignCompanies,
} from "@hackos/shared/campaign-templates";
import type {
  CampaignAsset,
  CampaignCompany,
  CampaignCompanyProblem,
  CampaignPieceVariant,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { pool, type Queryable } from "../../db/pool.js";
import { getObjectIfPresent, storageKeyOf } from "../../lib/storage.js";
import { ConflictError, ServiceUnavailableError } from "../../runtime/errors.js";
import { listSponsors } from "../sponsors/service.js";
import { readLogo } from "./company-logo.js";

/** What is needed to draw one company. */
export interface DrawnCompany {
  id: number;
  name: string;
  logoUrl: string;
  /** H45: null when the template draws them all the same. */
  level: number | null;
}

const refuseLogos = (companies: CampaignCompanyProblem[]) =>
  new ConflictError("The logo of a company is missing or cannot be read", {
    code: ERROR_REASONS.CAMPAIGN_COMPANY_LOGO,
    companies,
  });

type Variant = Pick<CampaignPieceVariant, "companies" | "fields" | "images">;

/**
 * #2207: the companies a piece takes its logos from, in the order of the public page. A hidden one
 * only when its author chose it, to prepare its reveal (H45). Null when it takes none.
 */
async function chosenCompanies(db: Queryable, template: CampaignTemplateSpec, variant: Variant) {
  if (!takesCampaignCompanies(template, variant)) return null;
  const companies = await listSponsors(db);
  const isDark = variant.fields.logoSurface === "dark";
  return chosenCampaignCompanies(template, variant.companies, companies).map(
    ({ enterpriseId: id, name, logoUrl, logoNegativeUrl, priority }) => ({
      ...{ id, name, level: template.companies?.levelsField ? priority : null },
      logoUrl: isDark ? logoNegativeUrl : logoUrl,
    }),
  );
}

/** #2207: every company of the edition a piece can take, in the order they are drawn. */
export async function listCampaignCompanies(): Promise<{ items: CampaignCompany[] }> {
  const companies = await listSponsors(pool);
  return { items: companies.map(({ website: _, priority: __, ...company }) => company) };
}

/** H45: whether a file was drawn with a company, other than `known`, that nobody outside can see. */
export async function showsHiddenCompany(
  db: Queryable,
  { id, origin }: Pick<CampaignAsset, "id" | "origin">,
  known: number | null = null,
): Promise<boolean> {
  if (origin !== "generated") return false;
  const { rowCount } = await db.query(
    `SELECT 1 FROM campaign_renders r
       CROSS JOIN LATERAL jsonb_array_elements_text(r.made_with->'companyIds') AS drawn(id)
      WHERE r.asset_id = $1 AND drawn.id::int IS DISTINCT FROM $2::int AND NOT EXISTS (
        SELECT 1 FROM enterprises e WHERE e.id = drawn.id::int AND e.visibility = 'visible')
      LIMIT 1`,
    [id, known],
  );
  return Boolean(rowCount);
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

/** The level of each company, for a template that gives the first ones more room. */
export function companyLevels(
  { companies: place }: CampaignTemplateSpec,
  companies: readonly DrawnCompany[] | null,
): Record<string, string> {
  if (!place?.levelsField || !companies) return {};
  return { [place.levelsField]: companies.map(({ level }) => level ?? "").join(",") };
}

/** What changes in a file when a company does: its logo, which then has another address, or its level. */
export const drawnAs = ({ logoUrl, level }: DrawnCompany) =>
  level === null ? logoUrl : `${level} ${logoUrl}`;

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
