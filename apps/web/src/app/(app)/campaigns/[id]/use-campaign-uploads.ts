"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorReason } from "@/lib/api-error-reason";
import { campaignAssetsApi, uploadRefusal } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { useTransfers } from "./use-transfers";

/** Kept by the campaign page, so changing its view does not cancel an upload. */
export function useCampaignUploads(
  { id: campaignId }: Campaign,
  { onUploaded, onArchived }: { onUploaded: () => void; onArchived: () => void },
) {
  const { t } = useLocale();
  const transfers = useTransfers();
  useUnsavedChangesGuard(transfers.busy, { guardBrowserBack: true });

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
      if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_ARCHIVED) onArchived();
      throw error;
    }
    onUploaded();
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
