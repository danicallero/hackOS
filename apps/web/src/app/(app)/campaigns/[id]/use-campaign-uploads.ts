"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { apiErrorReason } from "@/lib/api-error-reason";
import { campaignAssetsApi, uploadRefusal } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { useTransfers } from "./use-transfers";

export function useCampaignUploads(
  { id: campaignId }: Campaign,
  { onChanged, onArchived }: { onChanged: () => void; onArchived: () => void },
) {
  const { t } = useLocale();
  const transfers = useTransfers();

  async function upload(
    file: File,
    signal: AbortSignal,
    onProgress: (bytes: number) => void,
  ): Promise<void> {
    const refusal = uploadRefusal(file);
    if (refusal) throw refusal;
    try {
      await campaignAssetsApi.upload(campaignId, file, { signal, onProgress });
    } catch (error) {
      // A canceled one can be stored already.
      if (signal.aborted) onChanged();
      if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_ARCHIVED) onArchived();
      throw error;
    }
    onChanged();
    toast.success(t("campaignFileWasUploaded"));
  }

  return {
    transfers,
    start: (files: readonly File[]) =>
      transfers.start(
        files.map((file) => ({
          name: file.name,
          size: file.size,
          run: (signal, onProgress) => upload(file, signal, onProgress),
        })),
      ),
  };
}
