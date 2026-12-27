"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { AlertModal } from "@/components/common/alert-modal";
import { Button } from "@/components/ui/button";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { DeliveryActions } from "./use-delivery-actions";

/** After the content, because what is approved is what is on screen, in that exact revision. */
export function DeliveryApproval({
  delivery,
  blocked,
  actions,
}: {
  delivery: CampaignDeliveryDetail;
  /** What to do before it can be approved. */
  blocked: MessageKey | null;
  actions: DeliveryActions;
}) {
  const { t } = useLocale();
  const copy = DELIVERY_COPY[delivery.kind];
  return (
    <div className="space-y-4">
      {blocked && <p className="text-sm text-muted-foreground text-pretty">{t(blocked)}</p>}
      <Button
        type="button"
        disabled={blocked !== null}
        loading={actions.pending === "approve"}
        onClick={() => void actions.approve()}
      >
        <SealCheckIcon aria-hidden="true" />
        {t(copy.approve)}
      </Button>
      <AlertModal
        open={actions.confirmingResult}
        onOpenChange={(open) => !open && actions.stopConfirming()}
        title={t("campaignEmailApproveResultTitle")}
        description={t(copy.approveResultDesc)}
        cancelLabel={t("cancel")}
        confirmLabel={t(copy.approve)}
        warning
        pending={actions.pending === "approve"}
        onConfirm={() => void actions.approve(true)}
      />
    </div>
  );
}
