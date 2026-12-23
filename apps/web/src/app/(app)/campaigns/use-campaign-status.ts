"use client";

import type { Campaign, CampaignStatus } from "@hackos/shared/campaigns";
import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignsApi, storeCampaign } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** docs/ui-standard.md §4: reversible, so it runs at once and offers Undo. */
export function useCampaignStatus(onChanged?: () => void) {
  const { t } = useLocale();
  const [pendingId, setPendingId] = useState<number | null>(null);

  async function change({ id }: Campaign, status: CampaignStatus, undoable = true) {
    const archiving = status === "archived";
    const action = t(archiving ? "archive" : "restore");
    setPendingId(id);
    try {
      const changed = await campaignsApi.setStatus(id, status);
      storeCampaign(changed);
      onChanged?.();
      toast.success(t(archiving ? "campaignWasArchived" : "campaignWasRestored"), {
        compactTitle: action,
        ...(undoable && {
          undo: () => void change(changed, archiving ? "active" : "archived", false),
        }),
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateCampaign")), action);
    } finally {
      setPendingId(null);
    }
  }

  return {
    pendingId,
    toggle: (campaign: Campaign) =>
      change(campaign, campaign.status === "archived" ? "active" : "archived"),
  };
}
