"use client";

import type { Campaign, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { type ReactNode, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { Button } from "@/components/ui/button";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { campaignName } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { CancelDeliveryModal } from "../../cancel-delivery-modal";
import { DeliveryNotice, type NoticeProps } from "./delivery-notice";
import { DeliveryRecord } from "./delivery-record";

/** Whether an approved delivery is open to change, and the way back to what is saved. */
export function useReopening(
  delivery: CampaignDeliveryDetail,
  draft: { dirty: boolean; startFrom: (delivery: CampaignDeliveryDetail) => void },
  clearFailure: () => void,
) {
  useUnsavedChangesGuard(draft.dirty, { guardBrowserBack: true });
  // Of one revision: a delivery that is approved again later is locked again.
  const [revision, setRevision] = useState<number | null>(null);

  async function onDiscard() {
    if (!(await confirmDiscardUnsavedChanges(draft.dirty))) return;
    draft.startFrom(delivery);
    setRevision(null);
    clearFailure();
  }

  return {
    reopened: draft.dirty || revision === delivery.revision,
    onReopen: () => setRevision(delivery.revision),
    onDiscard: () => void onDiscard(),
  };
}

/** The page of a delivery: its state, its fields in one form, and what comes after them. */
export function DeliveryEditor({
  campaign,
  canCancel,
  readOnly,
  onStale,
  progress,
  fields,
  children,
  ...notice
}: NoticeProps & {
  campaign: Campaign;
  canCancel: boolean;
  readOnly: boolean;
  /** Reads the campaign and the delivery again. */
  onStale: () => void;
  progress?: ReactNode;
  fields: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [canceling, setCanceling] = useState(false);
  const { delivery, draft, actions } = notice;
  const canSave = !readOnly && !draft.conflict && draft.fits;
  return (
    <DeliveryRecord
      campaign={campaign}
      delivery={delivery}
      onRename={readOnly ? undefined : (name) => actions.rename(campaignName(name))}
      onPlan={!campaign.isTemplate && canCancel ? actions.plan : undefined}
      actions={
        <>
          {notice.canWrite && !campaign.isTemplate && delivery.status !== "canceled" && (
            <Button
              variant="outline"
              disabled={draft.dirty}
              loading={actions.pending === "template"}
              onClick={() => void actions.saveAsTemplate()}
            >
              <CopyIcon aria-hidden="true" />
              {t("campaignSaveAsTemplate")}
            </Button>
          )}
          {canCancel && (
            <Button variant="outline" onClick={() => setCanceling(true)}>
              <ProhibitIcon aria-hidden="true" />
              {t(DELIVERY_COPY[delivery.kind].cancel)}
            </Button>
          )}
        </>
      }
    >
      <form
        noValidate
        className="space-y-(--page-section-gap)"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave && draft.dirty) void actions.save();
        }}
      >
        <DeliveryNotice campaign={campaign} {...notice} />
        {progress}
        {actions.failure && <ContextualError message={actions.failure} />}
        {fields}
        <ContextualSaveBar
          dirty={draft.dirty}
          pending={actions.pending === "save"}
          disabled={!canSave}
          onDiscard={notice.onDiscard}
        />
      </form>
      {children}
      <CancelDeliveryModal
        delivery={canceling ? delivery : null}
        onClose={() => setCanceling(false)}
        onRefused={onStale}
      />
    </DeliveryRecord>
  );
}
