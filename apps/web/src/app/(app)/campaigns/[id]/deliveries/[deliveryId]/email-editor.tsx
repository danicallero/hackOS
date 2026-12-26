"use client";

import type { Campaign, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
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
import { waitingSchedule } from "@/lib/campaign-schedule";
import { recipientsKey } from "@/lib/campaign-sends";
import { campaignName } from "@/lib/campaigns";
import { LANGS, useLocale } from "@/lib/i18n";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useCan } from "@/lib/session";
import { CancelDeliveryModal } from "../../cancel-delivery-modal";
import { DeliveryFiles } from "./delivery-files";
import { DeliveryRecord } from "./delivery-record";
import { EmailApproval } from "./email-approval";
import { EmailAudience } from "./email-audience";
import { EmailForm } from "./email-form";
import { EmailNotice } from "./email-notice";
import { EmailPreview } from "./email-preview";
import { EmailSend } from "./email-send";
import { EmailTestPanel } from "./email-test-panel";
import { OtherVersionPanel } from "./other-version-panel";
import { SendProgress } from "./send-progress";
import { type SendMoment, SendReview } from "./send-review";
import { useEmailActions } from "./use-email-actions";
import { useEmailDraft } from "./use-email-draft";
import { useScheduleWatch } from "./use-schedule-watch";

/** What this person can do with the email as it is now. */
function useAccess(campaign: Campaign, delivery: CampaignDeliveryDetail, reopened: boolean) {
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const mayApprove = useCan(CAPABILITIES.CAMPAIGNS_APPROVE);
  const maySend = useCan(CAPABILITIES.CAMPAIGNS_SEND);
  const isActive = campaign.status === "active";
  const isUnsent = isActive && delivery.status !== "canceled" && !delivery.send;
  const isWaiting = waitingSchedule(delivery) !== null;
  const isOpen = isUnsent && !isWaiting;
  const isLocked = delivery.status === "approved" && !reopened;
  return {
    canWrite,
    canApprove: mayApprove && isOpen,
    canCancel: canWrite && isOpen,
    canTest: canWrite && isUnsent,
    canSend: maySend && isOpen && isLocked,
    canSchedule: maySend && isUnsent && isWaiting,
    canSeeSend: maySend && delivery.send !== null,
    canStop: maySend && isActive,
    isUnsent,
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
  const [testing, setTesting] = useState(false);
  const [reviewing, setReviewing] = useState<SendMoment | null>(null);
  useScheduleWatch(delivery, onStale);
  const access = useAccess(campaign, delivery, reopened);
  const { readOnly } = access;
  const problems = standingProblems(delivery, draft.content);
  const canSave = !readOnly && !draft.conflict && draft.fits;

  function review(moment: SendMoment) {
    expireServerStatePrefix(recipientsKey(delivery.id));
    setReviewing(moment);
  }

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
          canSchedule={access.canSchedule}
          onReschedule={() => review("later")}
        />
        {access.canSeeSend && <SendProgress delivery={delivery} canStop={access.canStop} />}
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
        <EmailAudience
          campaignId={campaign.id}
          audience={draft.content.audience}
          problems={problems}
          showsReach={access.isUnsent}
          onChange={readOnly ? undefined : draft.aimAt}
        />
        <ContextualSaveBar
          dirty={draft.dirty}
          pending={actions.pending === "save"}
          disabled={!canSave}
          onDiscard={() => void discard()}
        />
      </form>
      {draft.content.email[language] && (
        <EmailPreview
          delivery={delivery}
          draft={draft.content}
          language={language}
          action={
            access.canTest &&
            LANGS.some((lang) => delivery.email?.[lang]) && (
              <Button type="button" variant="outline" onClick={() => setTesting(true)}>
                <PaperPlaneTiltIcon aria-hidden="true" />
                {t("campaignEmailTest")}
              </Button>
            )
          }
        />
      )}
      {access.canApprove && delivery.status === "draft" && (
        <EmailApproval delivery={delivery} draft={draft} actions={actions} />
      )}
      {access.canSend && <EmailSend delivery={delivery} onReview={review} />}
      {reviewing && (access.canSend || access.canSchedule) && (
        <SendReview
          delivery={delivery}
          moment={reviewing}
          onClose={() => setReviewing(null)}
          onStale={onStale}
        />
      )}
      {access.canTest && (
        <EmailTestPanel
          delivery={delivery}
          unsaved={draft.dirty}
          open={testing}
          onOpenChange={setTesting}
        />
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
