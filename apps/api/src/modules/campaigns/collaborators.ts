import type { CampaignFormatId } from "@hackos/shared/campaign-render";
import { campaignCollaboratorLimit } from "@hackos/shared/campaign-template-brand";
import { campaignCollaboratorImages, campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignCollaboratorProblem, CampaignPieceVariant } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { getObjectIfPresent, storageKeyOf } from "../../lib/storage.js";
import { ConflictError, ServiceUnavailableError } from "../../runtime/errors.js";
import { listPublicSponsors } from "../sponsors/service.js";
import { readLogo } from "./collaborator-logo.js";

/** What is needed to draw one collaborator. */
export interface DrawnCollaborator {
  id: number;
  name: string;
  logoUrl: string;
}

const refuseLogos = (collaborators: CampaignCollaboratorProblem[]) =>
  new ConflictError("The logo of a collaborator is missing or cannot be read", {
    code: ERROR_REASONS.CAMPAIGN_COLLABORATOR_LOGO,
    collaborators,
  });

/**
 * #2207: the collaborators a piece draws, in the order of the public page. A hidden one is never
 * drawn, because its reveal may be scheduled (H45). Null for a piece that draws none by design.
 */
export async function collaboratorsOf(
  db: Queryable,
  { templateId, format }: { templateId: string; format: CampaignFormatId },
  { collaborators: chosen }: Pick<CampaignPieceVariant, "collaborators">,
): Promise<DrawnCollaborator[] | null> {
  const limit = campaignCollaboratorLimit(templateId, format);
  if (limit === 0) return null;
  const visible = (await listPublicSponsors("collaborator", db)).filter(
    ({ enterpriseId }) => chosen?.includes(enterpriseId) ?? true,
  );
  if (visible.length > limit) {
    throw new ConflictError("Too many collaborators for this piece", {
      code: ERROR_REASONS.CAMPAIGN_COLLABORATOR_LIMIT,
      limit,
    });
  }
  const drawn = visible.map(({ enterpriseId: id, name, logoUrl }) => ({ id, name, logoUrl }));
  const missing = drawn.filter(({ logoUrl }) => !logoUrl);
  if (missing.length > 0) {
    throw refuseLogos(missing.map(({ id, name }) => ({ id, name, reason: "missing" })));
  }
  return drawn as DrawnCollaborator[];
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
async function logoOf({ logoUrl }: DrawnCollaborator): Promise<Buffer | null> {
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
export async function readCollaboratorLogos(
  templateId: string,
  collaborators: readonly DrawnCollaborator[],
): Promise<Record<string, string>> {
  const template = campaignTemplate(templateId);
  const names = template ? campaignCollaboratorImages(template) : [];
  const images: Record<string, string> = {};
  const unreadable: CampaignCollaboratorProblem[] = [];
  for (const [index, collaborator] of collaborators.entries()) {
    const logo = await logoOf(collaborator);
    if (logo) images[names[index] as string] = logo.toString("base64");
    else unreadable.push({ id: collaborator.id, name: collaborator.name, reason: "unreadable" });
  }
  if (unreadable.length > 0) throw refuseLogos(unreadable);
  return images;
}
