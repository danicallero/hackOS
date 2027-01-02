import type { CampaignDesign } from "@hackos/shared/campaign-design";
import type {
  CampaignFormatId,
  CampaignPiecePreview,
  CampaignRenderOutput,
} from "@hackos/shared/campaign-render";
import type { CampaignTemplateStart } from "@hackos/shared/campaign-template-start";
import type {
  CampaignAsset,
  CampaignAssetPage,
  CampaignAuthor,
  CampaignBrandResources,
  CampaignCompany,
  CampaignPiece,
  CampaignPieceContent,
  CampaignPieceDetail,
  CampaignPiecePage,
  CampaignPieceVariant,
  CampaignPieceVersion,
  CampaignPieceVersionPage,
  CampaignRender,
  CampaignRenderPage,
  CampaignRenderProblem,
  CampaignStatus,
  CampaignTemplatePiecePage,
} from "@hackos/shared/campaigns";
import { apiErrorCopyKey, ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import commonEn from "@hackos/shared/locales/en/common.json";
import { type ApiError, api, apiDownload, apiUpload } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { sameDesign } from "@/lib/design-edit";
import { LANGS, languageName, type Translate } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import {
  expireServerState,
  expireServerStatePrefix,
  peekServerState,
  type ServerStateKey,
  writeServerState,
} from "@/lib/server-state";
import { viewedFileUrl } from "@/lib/viewed-file-url";

export const PIECE_PAGE_SIZE = 50;
export const VERSION_PAGE_SIZE = 20;
export const RENDER_PAGE_SIZE = 50;

const listPrefix = (campaignId: number) => ["campaigns", "pieces", campaignId, "list"] as const;
const versionsPrefix = (pieceId: number) => ["campaigns", "piece", pieceId, "versions"] as const;
export const pieceListKey = (
  campaignId: number,
  status: CampaignStatus,
  offset: number,
): ServerStateKey => [...listPrefix(campaignId), status, offset];
export const pieceKey = (campaignId: number, pieceId: number): ServerStateKey => [
  "campaigns",
  "pieces",
  campaignId,
  "record",
  pieceId,
];
export const pieceVersionsKey = (pieceId: number, offset: number): ServerStateKey => [
  ...versionsPrefix(pieceId),
  offset,
];
export const pieceVersionKey = (pieceId: number, number: number): ServerStateKey => [
  "campaigns",
  "piece",
  pieceId,
  "version",
  number,
];
export const pieceRendersKey = (pieceId: number, offset: number): ServerStateKey => [
  "campaigns",
  "piece",
  pieceId,
  "renders",
  offset,
];
export const campaignImagesKey = (campaignId: number): ServerStateKey => [
  "campaigns",
  "images",
  campaignId,
];

export const templatePiecesKey: ServerStateKey = ["campaigns", "pieces", "choices"];
export const allPiecesKey = (ofTemplates: boolean, offset: number): ServerStateKey => [
  "campaigns",
  "pieces",
  ofTemplates ? "templates" : "own",
  offset,
];
export const templateStartKey = (
  templateId: string,
  language: Language,
  day: string | null,
): ServerStateKey => ["campaigns", "template", templateId, "start", language, day];
export const campaignBrandKey: ServerStateKey = ["campaigns", "brand"];

export interface RenderChoice {
  languages: Language[];
  formats: CampaignFormatId[];
  outputs: CampaignRenderOutput[];
}

const BRAND = "/api/campaigns/brand";
/** The hash makes a replaced file a new address. */
export const campaignBrandUrl = ({ slot, sha256 }: CampaignBrandResources["files"][number]) =>
  viewedFileUrl(`${BRAND}/${encodeURIComponent(slot)}`, { v: sha256 });

const templatePath = (templateId: string) =>
  `/api/campaigns/templates/${encodeURIComponent(templateId)}`;
const piecesPath = (campaignId: number) => `/api/campaigns/${campaignId}/pieces`;
const piecePath = (campaignId: number, pieceId: number) => `${piecesPath(campaignId)}/${pieceId}`;
const rendersPath = (campaignId: number) => `/api/campaigns/${campaignId}/renders`;
const assetsPath = (campaignId: number) => `/api/campaigns/${campaignId}/assets`;
export const campaignFilePath = (campaignId: number, assetId: number) =>
  `${assetsPath(campaignId)}/${assetId}/file`;

export const piecesApi = {
  list: (campaignId: number, status: CampaignStatus, offset: number, signal?: AbortSignal) =>
    api.get<CampaignPiecePage>(piecesPath(campaignId), {
      signal,
      query: { status, limit: PIECE_PAGE_SIZE, offset },
    }),
  get: (campaignId: number, pieceId: number, signal?: AbortSignal) =>
    api.get<CampaignPieceDetail>(piecePath(campaignId, pieceId), { signal }),
  create: (
    campaignId: number,
    body:
      | {
          name: string;
          template: { id: string; version: number };
          content: CampaignPieceContent;
          design?: CampaignDesign;
        }
      | { name: string; copyFrom: { campaignId: number; pieceId: number } },
  ) => api.post<CampaignPieceDetail>(piecesPath(campaignId), body),
  /** What the templates have, to start another one from it. */
  inTemplates: (signal?: AbortSignal) =>
    api.get<CampaignTemplatePiecePage>("/api/campaigns/pieces", {
      signal,
      query: { limit: 200 },
    }),
  all: (ofTemplates: boolean, offset: number, signal?: AbortSignal) =>
    api.get<CampaignTemplatePiecePage>("/api/campaigns/pieces", {
      signal,
      query: { template: ofTemplates, limit: PIECE_PAGE_SIZE, offset },
    }),
  brand: (signal?: AbortSignal) => api.get<CampaignBrandResources>(BRAND, { signal }),
  rename: (campaignId: number, pieceId: number, name: string) =>
    api.patch<CampaignPiece>(piecePath(campaignId, pieceId), { name }),
  setStatus: (campaignId: number, pieceId: number, status: CampaignStatus) =>
    api.post<CampaignPiece>(
      `${piecePath(campaignId, pieceId)}/${status === "archived" ? "archive" : "restore"}`,
    ),
  remove: (campaignId: number, pieceId: number) => api.delete<void>(piecePath(campaignId, pieceId)),
  save: (
    campaignId: number,
    pieceId: number,
    body: {
      basedOn: number;
      templateVersion: number;
      content: CampaignPieceContent;
      design?: CampaignDesign;
    },
  ) => api.post<CampaignPieceDetail>(`${piecePath(campaignId, pieceId)}/versions`, body),
  versions: (campaignId: number, pieceId: number, offset: number, signal?: AbortSignal) =>
    api.get<CampaignPieceVersionPage>(`${piecePath(campaignId, pieceId)}/versions`, {
      signal,
      query: { limit: VERSION_PAGE_SIZE, offset },
    }),
  version: (campaignId: number, pieceId: number, number: number, signal?: AbortSignal) =>
    api.get<CampaignPieceVersion>(`${piecePath(campaignId, pieceId)}/versions/${number}`, {
      signal,
    }),
  renders: (campaignId: number, pieceId: number, offset: number, signal?: AbortSignal) =>
    api.get<CampaignRenderPage>(rendersPath(campaignId), {
      signal,
      query: { pieceId, limit: RENDER_PAGE_SIZE, offset },
    }),
  render: (campaignId: number, pieceId: number, version: number, choice: RenderChoice) =>
    api.post<{ items: CampaignRender[] }>(
      `${piecePath(campaignId, pieceId)}/versions/${version}/renders`,
      { ...choice },
    ),
  preview: (
    { campaignId, id }: Pick<CampaignPiece, "campaignId" | "id">,
    body: {
      language: Language;
      format: CampaignFormatId;
      variant: CampaignPieceVariant;
      design?: CampaignDesign;
    },
    signal?: AbortSignal,
  ) => api.post<CampaignPiecePreview>(`${piecePath(campaignId, id)}/preview`, body, { signal }),
  /** What hackOS already knows to write in it. `day` is when the post goes out. */
  templateStart: (
    templateId: string,
    language: Language,
    day: string | null,
    signal?: AbortSignal,
  ) =>
    api.get<CampaignTemplateStart>(`${templatePath(templateId)}/start`, {
      signal,
      query: { language, ...(day && { day }) },
    }),
  previewTemplate: (
    templateId: string,
    body: {
      language: Language;
      format: CampaignFormatId;
      fields: Record<string, string>;
      design?: CampaignDesign;
    },
    signal?: AbortSignal,
  ) => api.post<CampaignPiecePreview>(`${templatePath(templateId)}/preview`, body, { signal }),
  cancelRender: (campaignId: number, renderId: number) =>
    api.post<CampaignRender>(`${rendersPath(campaignId)}/${renderId}/cancel`),
  /** The active ones, uploaded and generated: each use leaves out what it cannot take. */
  images: (campaignId: number, signal?: AbortSignal): Promise<CampaignAsset[]> =>
    loadAllPages<CampaignAsset>((page) =>
      api.get<CampaignAssetPage>(assetsPath(campaignId), {
        signal,
        query: { status: "active", kind: "image", ...page },
      }),
    ),
  uploadImage: (campaignId: number, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiUpload<CampaignAsset>(assetsPath(campaignId), body);
  },
  downloadFile: (campaignId: number, assetId: number, fallbackName: string) =>
    apiDownload(campaignFilePath(campaignId, assetId), fallbackName),
};

/**
 * After a change: the open editor repaints and the lists are read again on the next visit. A
 * rename and an archive answer without the content, which the page already has.
 */
export function storePiece(piece: CampaignPiece & { version?: CampaignPieceVersion }): void {
  const key = pieceKey(piece.campaignId, piece.id);
  const version = piece.version ?? peekServerState<CampaignPieceDetail>(key)?.version;
  if (version?.number === piece.latestVersion) writeServerState(key, { ...piece, version });
  else expireServerState(key);
  expireServerStatePrefix(listPrefix(piece.campaignId));
  expireServerState(templatePiecesKey);
  expireServerStatePrefix(versionsPrefix(piece.id));
}

const byName = ([left]: [string, unknown], [right]: [string, unknown]) => left.localeCompare(right);

function comparable(variant: CampaignPieceVariant | undefined) {
  return (
    variant && [
      Object.entries(variant.fields)
        .filter(([, text]) => text.trim() !== "")
        .sort(byName),
      Object.entries(variant.images).sort(byName),
      variant.companies ?? null,
    ]
  );
}

/** As the API compares them: blank texts and the order of the names are not a change. */
export const sameVariant = (left?: CampaignPieceVariant, right?: CampaignPieceVariant): boolean =>
  JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));

export const sameContent = (left: CampaignPieceContent, right: CampaignPieceContent): boolean =>
  LANGS.every((language) => sameVariant(left[language], right[language]));

/** What a version says, and where a piece laid out by hand puts it. */
export type PieceWork = Pick<CampaignPieceVersion, "content" | "design">;
export const sameWork = (left: PieceWork, right: PieceWork): boolean =>
  sameContent(left.content, right.content) && sameDesign(left.design, right.design);

/** Empty unless the API refused to render a version because of its content. */
export function renderProblems(error: unknown): CampaignRenderProblem[] {
  if (apiErrorReason(error) !== ERROR_REASONS.CAMPAIGN_RENDER_INVALID) return [];
  return ((error as ApiError).details as { problems?: CampaignRenderProblem[] }).problems ?? [];
}

export const isRenderPending = ({ status }: CampaignRender): boolean =>
  status === "queued" || status === "running";

/** Why a render failed, was canceled or is still waiting. */
export function renderReason({ error }: CampaignRender, t: Translate): string | null {
  const key = error && apiErrorCopyKey(500, error, commonEn);
  return key ? t(key) : null;
}

/** Always in the same order, whatever the order they were written in. */
export const languageNames = (languages: readonly Language[]): string =>
  LANGS.filter((language) => languages.includes(language))
    .map(languageName)
    .join(", ");

export const authorName = (author: CampaignAuthor | null, t: Translate): string =>
  [author?.name, author?.surname].filter(Boolean).join(" ") || t("unknownPerson");

export const CAMPAIGN_COMPANIES_KEY = ["campaigns", "companies"] as const;

export const fetchCampaignCompanies = (signal?: AbortSignal) =>
  api.get<{ items: CampaignCompany[] }>("/api/campaigns/companies", { signal });
