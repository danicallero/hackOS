"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { AlertModal } from "@/components/common/alert-modal";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { EmailActions } from "./use-email-actions";
import type { EmailDraft } from "./use-email-draft";

function blockedKey(delivery: CampaignDeliveryDetail, draft: EmailDraft) {
  if (draft.dirty) return "campaignEmailApproveSaveFirst";
  if (delivery.problems.some(({ reason }) => reason === "empty")) {
    return "campaignDeliveryProblem_empty";
  }
  // The approver can accept it, and the API asks for that.
  const isBlocked = delivery.problems.some(({ reason }) => reason !== "result_not_public");
  return isBlocked ? "campaignEmailApproveFixFirst" : null;
}

/** After the preview, because what is approved is what is on screen, in that exact revision. */
export function EmailApproval({
  delivery,
  draft,
  actions,
}: {
  delivery: CampaignDeliveryDetail;
  draft: EmailDraft;
  actions: EmailActions;
}) {
  const { t } = useLocale();
  const blocked = blockedKey(delivery, draft);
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
        {t("campaignEmailApprove")}
      </Button>
      <AlertModal
        open={actions.confirmingResult}
        onOpenChange={(open) => !open && actions.stopConfirming()}
        title={t("campaignEmailApproveResultTitle")}
        description={t("campaignEmailApproveResultDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("campaignEmailApprove")}
        warning
        pending={actions.pending === "approve"}
        onConfirm={() => void actions.approve(true)}
      />
    </div>
  );
}
