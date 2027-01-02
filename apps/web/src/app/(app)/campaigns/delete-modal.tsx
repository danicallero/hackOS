"use client";

import type { CampaignAsset, CampaignDelivery, CampaignPiece } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignAssetsApi } from "@/lib/campaign-assets";
import { deliveriesApi } from "@/lib/campaign-deliveries";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { piecesApi } from "@/lib/campaign-pieces";
import { campaignsApi, forgetCampaign } from "@/lib/campaigns";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const IN_USE: readonly (string | null)[] = [
  ERROR_REASONS.CAMPAIGN_ASSET_IN_USE,
  ERROR_REASONS.CAMPAIGN_PIECE_IN_USE,
];

export interface Deletion {
  name: string;
  request: () => Promise<void>;
  copy: { description: MessageKey; done: MessageKey; failed: MessageKey };
  /** Offered when something else uses it, while it is not archived already. */
  archive?: () => void;
}

export const assetDeletion = (asset: CampaignAsset, archive: () => void): Deletion => ({
  name: asset.fileName,
  request: () => campaignAssetsApi.remove(asset),
  copy: {
    description: "campaignFileDeleteDesc",
    done: "campaignFileWasDeleted",
    failed: "couldNotDeleteCampaignFile",
  },
  ...(asset.status === "active" && { archive }),
});

export const pieceDeletion = (piece: CampaignPiece, archive: () => void): Deletion => ({
  name: piece.name,
  request: () => piecesApi.remove(piece.campaignId, piece.id),
  copy: {
    description: "campaignPieceDeleteDesc",
    done: "campaignPieceWasDeleted",
    failed: "couldNotDeleteCampaignPiece",
  },
  ...(piece.status === "active" && { archive }),
});

export const deliveryDeletion = (delivery: CampaignDelivery): Deletion => ({
  name: delivery.name,
  request: () => deliveriesApi.remove(delivery),
  copy: {
    description: "campaignDeliveryDeleteDesc",
    done: DELIVERY_COPY[delivery.kind].wasDeleted,
    failed: DELIVERY_COPY[delivery.kind].deleteFailed,
  },
});

export const templateDeletion = ({ id, name }: { id: number; name: string }): Deletion => ({
  name,
  request: () => campaignsApi.remove(id),
  copy: {
    description: "campaignTemplateDeleteDesc",
    done: "campaignTemplateWasDeleted",
    failed: "couldNotDeleteCampaignTemplate",
  },
});

/** docs/ui-standard.md §4: nothing brings it back. */
export function DeleteModal({
  deletion,
  onClose,
  onDeleted,
}: {
  /** Null while it is closed. */
  deletion: Deletion | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);

  async function remove({ request, copy, archive }: Deletion) {
    setPending(true);
    try {
      await request();
      forgetCampaign();
      toast.success(t(copy.done));
      onDeleted();
    } catch (error) {
      toast.error(apiErrorText(error, t, t(copy.failed)), {
        compactTitle: t("deleteAction"),
        ...(archive &&
          IN_USE.includes(apiErrorReason(error)) && {
            action: { label: t("archive"), onClick: archive },
          }),
      });
    } finally {
      setPending(false);
      onClose();
    }
  }

  return (
    <AlertModal
      open={deletion !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t("campaignFileDeleteTitle", { name: deletion?.name ?? "" })}
      description={deletion ? t(deletion.copy.description) : undefined}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      destructive
      pending={pending}
      onConfirm={() => deletion && void remove(deletion)}
    />
  );
}
