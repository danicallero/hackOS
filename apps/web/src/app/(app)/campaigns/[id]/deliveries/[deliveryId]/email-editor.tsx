"use client";

import type { Campaign, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { Button } from "@/components/ui/button";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { standingProblems } from "@/lib/campaign-deliveries";
import { campaignName } from "@/lib/campaigns";
import { LANGS, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { CancelDeliveryModal } from "../../cancel-delivery-modal";
import { DeliveryFiles } from "./delivery-files";
import { DeliveryRecord } from "./delivery-record";
import { EmailApproval } from "./email-approval";
import { EmailForm } from "./email-form";
import { EmailNotice } from "./email-notice";
import { EmailPreview } from "./email-preview";
import { OtherVersionPanel } from "./other-version-panel";
import { useEmailActions } from "./use-email-actions";
import { useEmailDraft } from "./use-email-draft";

/** What this person can do with the email as it is now. */
function useAccess(campaign: Campaign, delivery: CampaignDeliveryDetail, reopened: boolean) {
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const mayApprove = useCan(CAPABILITIES.CAMPAIGNS_APPROVE);
  const isOpen = campaign.status === "active" && delivery.status !== "canceled";
  const isLocked = delivery.status === "approved" && !reopened;
  return {
    canWrite,
    canApprove: mayApprove && isOpen,
    canCancel: canWrite && isOpen,
    readOnly: !canWrite || !isOpen || isLocked,
  };
}

export function EmailEditor({
  campaign,
  delivery,
  onStale,
}: {
  campaign: Campaign;
  delivery: CampaignDeliveryDetail;
  /** Reads the campaign and the delivery again. */
  onStale: () => void;
}) {
  const { t, language: uiLanguage } = useLocale();
  const draft = useEmailDraft(delivery);
  useUnsavedChangesGuard(draft.dirty, { guardBrowserBack: true });
  const actions = useEmailActions(delivery, draft, onStale);
  const [language, setLanguage] = useState<Language>(() =>
    delivery.email?.[uiLanguage]
      ? uiLanguage
      : (LANGS.find((lang) => delivery.email?.[lang]) ?? uiLanguage),
  );
  // Of one revision: an email that is approved again later is locked again.
  const [reopenedRevision, setReopenedRevision] = useState<number | null>(null);
  const reopened = draft.dirty || reopenedRevision === delivery.revision;
  const [seeingTheirs, setSeeingTheirs] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const access = useAccess(campaign, delivery, reopened);
  const { readOnly } = access;
  const problems = standingProblems(delivery, draft.content);
  const canSave = !readOnly && !draft.conflict && draft.fits;

  async function discard() {
    if (!(await confirmDiscardUnsavedChanges(draft.dirty))) return;
    draft.startFrom(delivery);
    setReopenedRevision(null);
    actions.clearFailure();
  }

  return (
    <DeliveryRecord
      campaign={campaign}
      delivery={delivery}
      onRename={readOnly ? undefined : (name) => actions.rename(campaignName(name))}
      actions={
        access.canCancel && (
          <Button variant="outline" onClick={() => setCanceling(true)}>
            <ProhibitIcon aria-hidden="true" />
            {t("campaignEmailCancel")}
          </Button>
        )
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
        <EmailNotice
          campaign={campaign}
          delivery={delivery}
          draft={draft}
          actions={actions}
          canWrite={access.canWrite}
          canApprove={access.canApprove}
          reopened={reopened}
          onReopen={() => setReopenedRevision(delivery.revision)}
          onDiscard={() => void discard()}
          onSeeTheirs={() => setSeeingTheirs(true)}
        />
        {actions.failure && !draft.conflict && <ContextualError message={actions.failure} />}
        <EmailForm
          campaignId={campaign.id}
          draft={draft}
          problems={problems}
          readOnly={readOnly}
          language={language}
          onLanguageChange={setLanguage}
        />
        <DeliveryFiles
          title={t("campaignEmailImages")}
          files={draft.content.files}
          problems={problems}
          bodies={Object.fromEntries(
            LANGS.map((lang) => [lang, draft.content.email[lang]?.body ?? ""]),
          )}
          onRemove={readOnly ? undefined : draft.detach}
        />
        <ContextualSaveBar
          dirty={draft.dirty}
          pending={actions.pending === "save"}
          disabled={!canSave}
          onDiscard={() => void discard()}
        />
      </form>
      {draft.content.email[language] && (
        <EmailPreview delivery={delivery} draft={draft.content} language={language} />
      )}
      {access.canApprove && delivery.status === "draft" && (
        <EmailApproval delivery={delivery} draft={draft} actions={actions} />
      )}
      <OtherVersionPanel delivery={delivery} open={seeingTheirs} onOpenChange={setSeeingTheirs} />
      <CancelDeliveryModal
        delivery={canceling ? delivery : null}
        onClose={() => setCanceling(false)}
        onRefused={onStale}
      />
    </DeliveryRecord>
  );
}
