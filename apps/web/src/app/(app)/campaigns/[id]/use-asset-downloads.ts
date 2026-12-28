"use client";

import {
  CAMPAIGN_DOWNLOAD_MAX_FILES,
  CAMPAIGN_DOWNLOAD_MAX_MB,
  type CampaignAsset,
} from "@hackos/shared/campaigns";
import { useTransfers } from "@/hooks/use-transfers";
import { ApiError } from "@/lib/api";
import { campaignAssetsApi } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";

export const totalBytes = (assets: readonly CampaignAsset[]) =>
  assets.reduce((sum, { sizeBytes }) => sum + sizeBytes, 0);

export function overDownloadLimit(assets: readonly CampaignAsset[]): boolean {
  return (
    assets.length > CAMPAIGN_DOWNLOAD_MAX_FILES ||
    totalBytes(assets) > CAMPAIGN_DOWNLOAD_MAX_MB * 1024 * 1024
  );
}

/** The files a refused ZIP blames (`details.assetIds`), by name. */
function namesAtFault(error: unknown, assets: readonly CampaignAsset[]): string[] {
  const details = error instanceof ApiError ? error.details : null;
  const ids = (details as { assetIds?: unknown } | null)?.assetIds;
  if (!Array.isArray(ids)) return [];
  return assets.filter(({ id }) => ids.includes(id)).map(({ fileName }) => fileName);
}

export function useAssetDownloads(campaignId: number) {
  const { t } = useLocale();
  const transfers = useTransfers();

  function start(assets: readonly CampaignAsset[]) {
    const [only, ...others] = assets;
    if (!only) return;
    transfers.start([
      others.length === 0
        ? {
            name: only.fileName,
            size: only.sizeBytes,
            run: (signal, onProgress) => campaignAssetsApi.download(only, { signal, onProgress }),
          }
        : {
            name: t("campaignFileZip", { count: assets.length }),
            size: totalBytes(assets),
            run: (signal, onProgress) =>
              campaignAssetsApi.downloadZip(campaignId, assets, { signal, onProgress }),
            blame: (error) => namesAtFault(error, assets),
          },
    ]);
  }

  return { transfers, start };
}

export type AssetDownloads = ReturnType<typeof useAssetDownloads>;
