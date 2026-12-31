"use client";

import type { Campaign, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { standingProblems } from "@/lib/campaign-deliveries";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { recipientsKey } from "@/lib/campaign-sends";
import { LANGS, type MessageKey, useLocale } from "@/lib/i18n";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useCan } from "@/lib/session";
import { DeliveryApproval } from "./delivery-approval";
import { DeliveryEditor, useReopening } from "./delivery-editor";
import { DeliveryFiles } from "./delivery-files";
import { EmailAudience } from "./email-audience";
import { EmailForm } from "./email-form";
import { EmailPreview } from "./email-preview";
import { EmailSend } from "./email-send";
import { EmailTestPanel } from "./email-test-panel";
import { OtherVersionPanel } from "./other-version-panel";
import { SendProgress } from "./send-progress";
import { type SendMoment, SendReview } from "./send-review";
import { useEmailActions } from "./use-email-actions";
import { type EmailDraft, useEmailDraft } from "./use-email-draft";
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
    // A template is copied, never sent.
    canApprove: mayApprove && isOpen && !campaign.isTemplate,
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

function approvalBlocked(delivery: CampaignDeliveryDetail, draft: EmailDraft): MessageKey | null {
  if (draft.dirty) return "campaignEmailApproveSaveFirst";
  const reasons = delivery.problems
    .map(({ reason }) => reason)
    // The approver can accept it, and the API asks for that.
    .filter((reason) => reason !== "result_not_public");
  if (reasons.includes("empty")) return "campaignDeliveryProblem_empty";
  if (reasons.length === 1 && reasons[0] === "audience_missing") {
    return "campaignDeliveryProblem_audience_missing";
  }
  return reasons.length > 0 ? "campaignEmailApproveFixFirst" : null;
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
  const actions = useEmailActions(delivery, draft, onStale);
  const [language, setLanguage] = useState<Language>(() =>
    delivery.email?.[uiLanguage]
      ? uiLanguage
      : (LANGS.find((lang) => delivery.email?.[lang]) ?? uiLanguage),
  );
  const reopening = useReopening(delivery, draft, actions.clearFailure);
  const [seeingTheirs, setSeeingTheirs] = useState(false);
  const [testing, setTesting] = useState(false);
  const [reviewing, setReviewing] = useState<SendMoment | null>(null);
  const waiting = waitingSchedule(delivery);
  useScheduleWatch(waiting?.schedule.at, onStale);
  const access = useAccess(campaign, delivery, reopening.reopened);
  const { readOnly } = access;
  const mayReview = access.canSend || access.canSchedule;
  // Closed for good: it does not open again by itself if what was scheduled fails later.
  if (reviewing && !mayReview) setReviewing(null);
  const problems = standingProblems(delivery, draft.content);

  function review(moment: SendMoment) {
    expireServerStatePrefix(recipientsKey(delivery.id));
    setReviewing(moment);
  }

  // Nobody is writing it, so it is read as it arrives.
  const isSettled = readOnly && !draft.dirty;
  const preview = draft.content.email[language] && (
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
  );

  return (
    <DeliveryEditor
      {...reopening}
      campaign={campaign}
      delivery={delivery}
      draft={draft}
      actions={actions}
      canWrite={access.canWrite}
      canApprove={access.canApprove}
      canCancel={access.canCancel}
      canSchedule={access.canSchedule}
      readOnly={readOnly}
      wentOut={delivery.send !== null}
      waiting={waiting}
      onReschedule={() => review("later")}
      onSeeTheirs={() => setSeeingTheirs(true)}
      onStale={onStale}
      progress={access.canSeeSend && <SendProgress delivery={delivery} canStop={access.canStop} />}
      fields={
        <>
          <EmailForm
            campaignId={campaign.id}
            draft={draft}
            problems={problems}
            readOnly={readOnly}
            language={language}
            onLanguageChange={setLanguage}
          />
          {isSettled && preview}
          <DeliveryFiles
            title={t("campaignEmailImages")}
            files={
              isSettled
                ? draft.content.files.filter(({ id }) =>
                    problems.some(({ assetId }) => assetId === id),
                  )
                : draft.content.files
            }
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
        </>
      }
    >
      {!isSettled && preview}
      {access.canApprove && delivery.status === "draft" && (
        <DeliveryApproval
          delivery={delivery}
          blocked={approvalBlocked(delivery, draft)}
          actions={actions}
        />
      )}
      {access.canSend && <EmailSend delivery={delivery} onReview={review} />}
      {reviewing && mayReview && (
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
    </DeliveryEditor>
  );
}
