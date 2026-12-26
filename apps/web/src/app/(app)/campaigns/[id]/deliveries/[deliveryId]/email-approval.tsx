"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { EmailActions } from "./use-email-actions";
import type { EmailDraft } from "./use-email-draft";

function blockedKey(delivery: CampaignDeliveryDetail, draft: EmailDraft) {
  if (draft.dirty) return "campaignEmailApproveSaveFirst";
  if (delivery.problems.some(({ reason }) => reason === "empty")) {
    return "campaignDeliveryProblem_empty";
  }
  return delivery.problems.length > 0 ? "campaignEmailApproveFixFirst" : null;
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
    <PageSection prominent title={t("campaignEmailApproval")}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground text-pretty">
          {t(blocked ?? "campaignEmailApproveHint")}
        </p>
        <Button
          type="button"
          disabled={blocked !== null}
          loading={actions.pending === "approve"}
          onClick={() => void actions.approve()}
        >
          <SealCheckIcon aria-hidden="true" />
          {t("campaignEmailApprove")}
        </Button>
      </div>
    </PageSection>
  );
}
