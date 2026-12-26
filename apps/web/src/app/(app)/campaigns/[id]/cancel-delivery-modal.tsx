"use client";

import type { CampaignDelivery, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** docs/ui-standard.md §4: nothing brings a canceled delivery back. */
export function CancelDeliveryModal({
  delivery,
  onClose,
  onCanceled,
  onRefused,
}: {
  /** Null while it is closed. */
  delivery: CampaignDelivery | null;
  onClose: () => void;
  onCanceled?: (delivery: CampaignDeliveryDetail) => void;
  onRefused?: () => void;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);

  async function cancel() {
    if (!delivery || pending) return;
    setPending(true);
    try {
      const canceled = await deliveriesApi.cancel(delivery);
      storeDelivery(canceled);
      onCanceled?.(canceled);
      toast.success(t("campaignEmailWasCanceled"), { compactTitle: t("campaignEmailCancel") });
    } catch (err) {
      onRefused?.();
      toast.error(apiErrorText(err, t, t("couldNotCancelCampaignEmail")), t("campaignEmailCancel"));
    } finally {
      setPending(false);
      onClose();
    }
  }

  return (
    <AlertModal
      open={delivery !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t("campaignEmailCancelTitle", { name: delivery?.name ?? "" })}
      description={t("campaignEmailCancelDesc")}
      cancelLabel={t("campaignEmailKeep")}
      confirmLabel={t("campaignEmailCancel")}
      destructive
      pending={pending}
      onConfirm={() => void cancel()}
    />
  );
}
