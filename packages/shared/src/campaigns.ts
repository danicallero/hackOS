import type { CampaignFormatId, CampaignRenderOutput } from "@hackos/shared/campaign-render";
import type { CampaignInputProblem } from "@hackos/shared/campaign-templates";
import { LANGS, type Language } from "@hackos/shared/locale";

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

/** Null once the account is removed (H54). */
export interface CampaignAuthor {
  name: string | null;
  surname: string | null;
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
  author: CampaignAuthor | null;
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

/** Images keep the limit of every other upload, `UPLOAD_MAX_MB`. */
export const CAMPAIGN_VIDEO_MAX_MB = 100;

export interface CampaignAsset {
  id: number;
  campaignId: number;
  /** Made outside hackOS and uploaded, or rendered from a piece. */
  origin: "uploaded" | "generated";
  kind: "image" | "video";
  mimeType: string;
  sizeBytes: number;
  /** In pixels, as it is seen: a turned photo or video has them already swapped. */
  width: number;
  height: number;
  /** Null for an image. */
  durationMs: number | null;
  sha256: string;
  /** H54: only on an upload that may say where it was taken: no delivery can send it. */
  mayCarryLocation?: true;
  fileName: string;
  status: CampaignStatus;
  author: CampaignAuthor | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAssetPage {
  items: CampaignAsset[];
  total: number;
}

/** `queued` and `running` are pending; the other three are final. */
export const CAMPAIGN_RENDER_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "canceled",
] as const;

export type CampaignRenderStatus = (typeof CAMPAIGN_RENDER_STATUSES)[number];

/** Renders one person can have pending at the same time; everything of one version is 36. */
export const CAMPAIGN_RENDER_MAX_PENDING = 72;

/** One file of one version of a piece, from the moment it is asked for. */
export interface CampaignRender {
  id: number;
  campaignId: number;
  pieceId: number;
  /** The version it is made from. */
  version: number;
  template: { id: string; version: number };
  language: Language;
  format: CampaignFormatId;
  output: CampaignRenderOutput;
  status: CampaignRenderStatus;
  /** From 0 to 100. */
  progress: number;
  /**
   * A reason of `ERROR_REASONS`, with its `apiError_` copy: why it failed or was canceled, or
   * what a queued one is waiting for. Null when there is nothing to say.
   */
  error: string | null;
  /** The generated file; null until there is one, or once it is deleted. */
  assetId: number | null;
  /** Who asked for it. */
  author: CampaignAuthor | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface CampaignRenderPage {
  items: CampaignRender[];
  total: number;
}

/** What `EVENTS.CAMPAIGN_RENDER_CHANGED` carries: never text or names. */
export interface CampaignRenderChange {
  campaignId: number;
  renders: Pick<CampaignRender, "id" | "pieceId" | "status" | "progress" | "error" | "assetId">[];
}

/** Where a delivery goes. Each kind adds its own content and destination to the same record. */
export const CAMPAIGN_DELIVERY_KINDS = ["email", "social"] as const;

export type CampaignDeliveryKind = (typeof CAMPAIGN_DELIVERY_KINDS)[number];

/** Whether it may go out, never whether it has: scheduling and sending are other records. */
export const CAMPAIGN_DELIVERY_STATUSES = ["draft", "approved", "canceled"] as const;

export type CampaignDeliveryStatus = (typeof CAMPAIGN_DELIVERY_STATUSES)[number];

/** The longest carousel a social network takes. */
export const CAMPAIGN_DELIVERY_MAX_ITEMS = 20;

export interface CampaignDelivery {
  id: number;
  campaignId: number;
  kind: CampaignDeliveryKind;
  name: string;
  status: CampaignDeliveryStatus;
  /** Raised by every change. Editing and approving say which one they saw. */
  revision: number;
  author: CampaignAuthor | null;
  /** Null unless it is approved; `by` is null once that account is removed (H54). */
  approval: {
    by: CampaignAuthor | null;
    at: string;
    /** The approver confirmed it goes out although it tells a result that was not public (H60). */
    unpublishedResult: boolean;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignDeliveryPage {
  items: CampaignDelivery[];
  total: number;
}

/** One exact file. Rendering or editing its piece later makes other files and versions. */
export interface CampaignDeliveryItem {
  asset: CampaignAsset;
  /** What it was rendered from; null for an uploaded file. */
  source: {
    pieceId: number;
    pieceName: string;
    pieceStatus: CampaignStatus;
    version: number;
    language: Language;
    format: CampaignFormatId;
  } | null;
  /** Only in a social delivery: what the file shows, for whoever cannot see it. */
  altText?: string;
}

/** #1420: what a social delivery says and where. Its files are the delivery's, in order. */
export interface CampaignPost {
  /** As it was when it was chosen; `problems` says if it is not connected now. */
  channel: Pick<CampaignChannel, "id" | "network" | "name">;
  placement: CampaignPlacement;
  /** Of the text and the alternative texts. */
  language: Language;
  /** Can be blank: a draft, or a post with only files. */
  text: string;
}

/** What stops a delivery from being approved, or from going out once approved. */
export interface CampaignDeliveryProblem {
  /** Null when it is about the whole delivery. */
  assetId: number | null;
  reason: /** It has nothing to send. */
    | "empty"
    | "file_archived"
    | "piece_archived"
    /** A rendered file whose version is not known any more, so nobody can tell what it shows. */
    | "source_unknown"
    /** It shows a name its owner does not share (H18). */
    | "name_not_public"
    /** It tells a result that is not public, and no approval confirmed that (H60). */
    | "result_not_public"
    /** An uploaded file that may say where it was taken (H54): uploading it again may clean it. */
    | "may_carry_location"
    /** The rest are only for a post on a social network. */
    | "channel_not_chosen"
    /** It is not at the provider any more. */
    | "channel_missing"
    /** Someone has to connect it again at the provider. */
    | "channel_disconnected"
    | "placement_not_supported"
    | "text_too_long"
    /** The placement would drop the text without a word. */
    | "text_not_shown"
    | "file_missing"
    | "too_many_files"
    /** The network takes a video only without other files. */
    | "video_not_alone"
    /** A lone video in an Instagram feed is always a reel. */
    | "video_needs_reel"
    | "reel_needs_video"
    | "type_not_supported"
    | "file_too_heavy"
    | "dimensions_not_supported"
    | "proportions_not_supported"
    | "duration_not_supported"
    | "alt_text_not_supported";
}

export interface CampaignDeliveryDetail extends CampaignDelivery {
  /** In the order they go out. */
  items: CampaignDeliveryItem[];
  /** Only in a social delivery, once it has a channel. */
  post?: CampaignPost;
  /** As of now, approved or not: an approved delivery with problems cannot go out. */
  problems: CampaignDeliveryProblem[];
}

/** Why a version cannot be rendered in a language (`details.problems`). */
export interface CampaignRenderProblem {
  language: Language;
  /** `language` when the version has no variant in it; `name` is then null. */
  part: "language" | "field" | "image";
  name: string | null;
  reason:
    | CampaignInputProblem["reason"]
    /** The image is not a file of this campaign. */
    | "not_found"
    /** It is a video. */
    | "not_image"
    /** It was rendered from a piece, which could reveal what this one does not declare. */
    | "not_uploaded"
    | "too_many_pixels"
    /** It tells a name its owner does not share (H18). */
    | "not_public";
  max?: number;
  allowed?: readonly string[];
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

export const CAMPAIGN_NETWORKS = ["instagram", "linkedin", "x"] as const;

export type CampaignNetwork = (typeof CAMPAIGN_NETWORKS)[number];

export const CAMPAIGN_PLACEMENTS = ["feed", "story", "reel"] as const;

export type CampaignPlacement = (typeof CAMPAIGN_PLACEMENTS)[number];

/** A social account of the organization, connected at the provider. */
export interface CampaignChannel {
  /** The provider's id. */
  id: string;
  network: CampaignNetwork;
  name: string;
  status: "connected" | "needs_reconnection";
}

export interface CampaignChannelList {
  items: CampaignChannel[];
}
