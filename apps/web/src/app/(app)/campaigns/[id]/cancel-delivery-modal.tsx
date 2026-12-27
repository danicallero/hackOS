"use client";

import type { CampaignDelivery, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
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
  const copy = DELIVERY_COPY[delivery?.kind ?? "email"];

  async function cancel() {
    if (!delivery || pending) return;
    setPending(true);
    try {
      const canceled = await deliveriesApi.cancel(delivery);
      storeDelivery(canceled);
      onCanceled?.(canceled);
      toast.success(t(copy.wasCanceled), { compactTitle: t(copy.cancel) });
    } catch (err) {
      onRefused?.();
      toast.error(apiErrorText(err, t, t(copy.cancelFailed)), t(copy.cancel));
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
      description={t(copy.cancelDesc)}
      cancelLabel={t(copy.keep)}
      confirmLabel={t(copy.cancel)}
      destructive
      pending={pending}
      onConfirm={() => void cancel()}
    />
  );
}
