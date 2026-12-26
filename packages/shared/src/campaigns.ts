import { LANGS, type Language } from "./locale.js";

/** #1420: the campaign contract shared by the API and the web. */
export const CAMPAIGN_STATUSES = ["active", "archived"] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_NAME_MAX_LENGTH = 120;
export const CAMPAIGN_OBJECTIVE_MAX_LENGTH = 2000;

export interface Campaign {
  id: number;
  name: string;
  objective: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPage {
  items: Campaign[];
  total: number;
}

/**
 * What one language of a piece gives to its template, by name. The names a template takes are
 * the template's business; an image is the id of a campaign asset.
 */
export interface CampaignPieceVariant {
  fields: Record<string, string>;
  images: Record<string, number>;
}

export type CampaignPieceContent = Partial<Record<Language, CampaignPieceVariant>>;

/** Names another language of the same content has and this one lacks. */
export interface CampaignPieceGaps {
  fields: string[];
  images: string[];
}

export interface CampaignPiece {
  id: number;
  campaignId: number;
  name: string;
  templateId: string;
  status: CampaignStatus;
  latestVersion: number;
  /** Languages of the latest version. */
  languages: Language[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPiecePage {
  items: CampaignPiece[];
  total: number;
}

export interface CampaignPieceVersionSummary {
  number: number;
  template: { id: string; version: number };
  languages: Language[];
  /** Null once the account is removed (H54). */
  author: { name: string | null; surname: string | null } | null;
  createdAt: string;
}

export interface CampaignPieceVersionPage {
  items: CampaignPieceVersionSummary[];
  total: number;
}

export interface CampaignPieceVersion extends CampaignPieceVersionSummary {
  content: CampaignPieceContent;
  missing: Partial<Record<Language, CampaignPieceGaps>>;
}

/** A piece with its latest version. */
export interface CampaignPieceDetail extends CampaignPiece {
  version: CampaignPieceVersion;
}

/**
 * A language is listed when it has no variant or lacks a name another language has. Nothing
 * falls back to another language, so whoever renders or sends decides on this.
 */
export function missingCampaignPieceContent(
  content: CampaignPieceContent,
): CampaignPieceVersion["missing"] {
  const variants = Object.values(content);
  const gaps = (own: CampaignPieceVariant | undefined, kind: "fields" | "images"): string[] => {
    const names = new Set(variants.flatMap((variant) => Object.keys(variant[kind])));
    return [...names]
      .filter((name) => !own || !Object.hasOwn(own[kind], name))
      .sort((left, right) => left.localeCompare(right));
  };
  const missing: CampaignPieceVersion["missing"] = {};
  for (const language of LANGS) {
    const own = content[language];
    const fields = gaps(own, "fields");
    const images = gaps(own, "images");
    if (!own || fields.length > 0 || images.length > 0) missing[language] = { fields, images };
  }
  return missing;
}
