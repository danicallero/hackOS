"use client";

import type {
  Campaign,
  CampaignAsset,
  CampaignPiece,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignAssetsApi } from "@/lib/campaign-assets";
import { piecesApi, storePiece } from "@/lib/campaign-pieces";
import { campaignsApi, storeCampaign } from "@/lib/campaigns";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** docs/ui-standard.md §4: reversible, so it runs at once and offers Undo. */
function useArchiving<T extends { id: number; status: CampaignStatus }>({
  request,
  copy,
}: {
  request: (record: T, status: CampaignStatus) => Promise<T>;
  copy: { archived: MessageKey; restored: MessageKey; failed: MessageKey };
}) {
  const { t } = useLocale();
  const [pendingId, setPendingId] = useState<number | null>(null);

  async function change(record: T, status: CampaignStatus, undoable = true) {
    const archiving = status === "archived";
    const action = t(archiving ? "archive" : "restore");
    setPendingId(record.id);
    try {
      const changed = await request(record, status);
      toast.success(t(archiving ? copy.archived : copy.restored), {
        compactTitle: action,
        ...(undoable && {
          undo: () => void change(changed, archiving ? "active" : "archived", false),
        }),
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t(copy.failed)), action);
    } finally {
      setPendingId(null);
    }
  }

  return {
    pendingId,
    toggle: (record: T) => change(record, record.status === "archived" ? "active" : "archived"),
  };
}

/** From a row, which only knows which one it is. */
export function useCampaignStatusOf(onChanged: () => void) {
  const { t } = useLocale();
  const { pendingId, toggle } = useCampaignStatus(onChanged);
  return {
    pendingId,
    toggle: async (id: number, action: "archive" | "restore") => {
      try {
        await toggle(await campaignsApi.get(id));
      } catch (error) {
        toast.error(apiErrorText(error, t, t("couldNotUpdateCampaign")), t(action));
      }
    },
  };
}

export function useCampaignStatus(onChanged?: () => void) {
  return useArchiving<Campaign>({
    request: async ({ id }, status) => {
      const changed = await campaignsApi.setStatus(id, status);
      storeCampaign(changed);
      onChanged?.();
      return changed;
    },
    copy: {
      archived: "campaignWasArchived",
      restored: "campaignWasRestored",
      failed: "couldNotUpdateCampaign",
    },
  });
}

export function usePieceStatus(onChanged?: () => void) {
  return useArchiving<CampaignPiece>({
    request: async ({ campaignId, id }, status) => {
      const changed = await piecesApi.setStatus(campaignId, id, status);
      storePiece(changed);
      onChanged?.();
      return changed;
    },
    copy: {
      archived: "campaignPieceWasArchived",
      restored: "campaignPieceWasRestored",
      failed: "couldNotUpdateCampaignPiece",
    },
  });
}

export function useAssetStatus(onChanged: () => void) {
  return useArchiving<CampaignAsset>({
    request: async (asset, status) => {
      const changed = await campaignAssetsApi.setStatus(asset, status);
      onChanged();
      return changed;
    },
    copy: {
      archived: "campaignFileWasArchived",
      restored: "campaignFileWasRestored",
      failed: "couldNotUpdateCampaignFile",
    },
  });
}
