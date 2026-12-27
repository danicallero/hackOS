import {
  CAMPAIGN_VIDEO_MAX_MB,
  type CampaignAsset,
  type CampaignAssetPage,
  type CampaignStatus,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { UPLOAD_MAX_MB } from "@hackos/shared/forms";
import { intlLocales } from "@hackos/shared/intl";
import { ApiError, api, apiDownload, apiFileError, apiUpload } from "@/lib/api";
import { campaignImagesKey } from "@/lib/campaign-pieces";
import { API_URL } from "@/lib/env";
import { LOCALE_CODES } from "@/lib/locale";
import {
  expireServerState,
  expireServerStatePrefix,
  type ServerStateKey,
} from "@/lib/server-state";
import type { Language } from "@/lib/types";
import { getViewedEdition } from "@/lib/viewed-edition";

const MB = 1024 * 1024;

/** Fewer than a table: each one on screen loads its whole image, or the start of its video. */
export const CAMPAIGN_ASSET_PAGE_SIZE = 24;

export const CAMPAIGN_ASSET_ACCEPT = "image/png,image/jpeg,image/webp,video/mp4";

export interface CampaignAssetFilters {
  status: CampaignStatus | "all";
  kind: CampaignAsset["kind"] | "all";
  origin: CampaignAsset["origin"] | "all";
  q: string;
}

type Transfer = Parameters<typeof apiUpload>[2];
type AssetId = Pick<CampaignAsset, "campaignId" | "id">;

const assetsPath = (campaignId: number) => `/api/campaigns/${campaignId}/assets`;
const assetPath = ({ campaignId, id }: AssetId) => `${assetsPath(campaignId)}/${id}`;
const filePath = (asset: AssetId) => `${assetPath(asset)}/file`;
const unlessAll = (value: string) => (value === "all" ? undefined : value);

const listKey = (campaignId: number) => ["campaigns", "assets", campaignId] as const;

export const campaignAssetsKey = (
  campaignId: number,
  { status, kind, origin, q }: CampaignAssetFilters,
  offset: number,
  revision: number,
): ServerStateKey => [...listKey(campaignId), status, kind, origin, q, offset, revision];

/** After a change: every page and filter, and the images to choose from, are read again. */
export function expireCampaignAssets(campaignId: number): void {
  expireServerStatePrefix(listKey(campaignId));
  expireServerState(campaignImagesKey(campaignId));
}

export const campaignAssetsApi = {
  list: (
    campaignId: number,
    { status, kind, origin, q }: CampaignAssetFilters,
    offset: number,
    signal?: AbortSignal,
  ) =>
    api.get<CampaignAssetPage>(assetsPath(campaignId), {
      signal,
      query: {
        status: unlessAll(status),
        kind: unlessAll(kind),
        origin: unlessAll(origin),
        q: q || undefined,
        limit: CAMPAIGN_ASSET_PAGE_SIZE,
        offset,
      },
    }),
  upload: (campaignId: number, file: File, transfer?: Transfer) => {
    const body = new FormData();
    body.append("file", file);
    return apiUpload<CampaignAsset>(assetsPath(campaignId), body, transfer);
  },
  setStatus: (asset: AssetId, status: CampaignStatus) =>
    api.post<CampaignAsset>(`${assetPath(asset)}/${status === "archived" ? "archive" : "restore"}`),
  remove: (asset: AssetId) => api.delete<void>(assetPath(asset)),
  download: (asset: CampaignAsset, transfer?: Transfer) =>
    apiDownload(filePath(asset), asset.fileName, transfer),
  downloadZip: (campaignId: number, assets: readonly CampaignAsset[], transfer?: Transfer) =>
    apiDownload(
      `${assetsPath(campaignId)}/files.zip?ids=${assets.map(({ id }) => id).join(",")}`,
      "campaign.zip",
      transfer,
    ),
  previewError: (asset: AssetId) => apiFileError(filePath(asset)),
};

/** For `<img>` and `<video>`, which cannot send the viewed edition as a header. */
export function campaignFileUrl(asset: AssetId): string {
  const edition = getViewedEdition();
  const query = edition ? `?edition=${encodeURIComponent(edition)}` : "";
  return `${API_URL}${filePath(asset)}${query}`;
}

/** What the API would answer, known before sending up to 100 MB. */
export function uploadRefusal(file: File): ApiError | null {
  if (!CAMPAIGN_ASSET_ACCEPT.split(",").includes(file.type)) {
    return new ApiError(400, "bad_request", "Unsupported file", {
      code: ERROR_REASONS.CAMPAIGN_ASSET_UNSUPPORTED,
    });
  }
  const maxMb = file.type === "video/mp4" ? CAMPAIGN_VIDEO_MAX_MB : UPLOAD_MAX_MB;
  if (file.size <= maxMb * MB) return null;
  return new ApiError(413, "payload_too_large", "File too large", {
    code: ERROR_REASONS.FILE_TOO_LARGE,
    maxMb,
  });
}

export function formatFileSize(bytes: number, language: Language): string {
  const large = bytes >= MB;
  return new Intl.NumberFormat(intlLocales(language), {
    style: "unit",
    unit: large ? "megabyte" : "kilobyte",
    maximumFractionDigits: large ? 1 : 0,
  }).format(large ? bytes / MB : Math.max(1, bytes / 1024));
}

/** 75 000 → "1:15". Under a second is still a second. */
export function formatClipLength(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
