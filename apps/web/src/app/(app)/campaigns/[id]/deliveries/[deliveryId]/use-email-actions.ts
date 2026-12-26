"use client";

import type { CampaignDeliveryDetail, CampaignScheduledSend } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { audienceFits } from "@/lib/campaign-audience";
import {
  deliveriesApi,
  type EmailDraftContent,
  emailChanges,
  storeDelivery,
} from "@/lib/campaign-deliveries";
import { sendsApi } from "@/lib/campaign-sends";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EmailDraft } from "./use-email-draft";

type Action = "save" | "approve" | "withdraw" | "unschedule" | "copy";

/** What the page answers by reading the records again: a notice then says how to go on. */
export const CHANGED_ELSEWHERE: readonly (string | null)[] = [
  ERROR_REASONS.CAMPAIGN_ARCHIVED,
  ERROR_REASONS.CAMPAIGN_DELIVERY_CHANGED,
  ERROR_REASONS.CAMPAIGN_DELIVERY_CANCELED,
  ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_READY,
  ERROR_REASONS.CAMPAIGN_DELIVERY_SENT,
  ERROR_REASONS.CAMPAIGN_DELIVERY_SCHEDULED,
  ERROR_REASONS.CAMPAIGN_SEND_NOT_SCHEDULED,
  ERROR_REASONS.CAMPAIGN_SCHEDULED_SEND_NOT_FOUND,
];

const FAILED: Record<Action, MessageKey> = {
  save: "couldNotSaveCampaignEmail",
  approve: "couldNotApproveCampaignEmail",
  withdraw: "couldNotWithdrawCampaignEmail",
  unschedule: "couldNotUnscheduleCampaignSend",
  copy: "couldNotCreateCampaignEmail",
};

/** After the page has read the newer revision, "open it again" would send the person nowhere. */
const CHANGED: Partial<Record<Action, MessageKey>> = {
  save: "campaignEmailSaveAgain",
  approve: "campaignEmailApproveAgain",
};

export function useEmailActions(
  delivery: CampaignDeliveryDetail,
  draft: EmailDraft,
  onStale: () => void,
) {
  const { t } = useLocale();
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [failure, setFailure] = useState<{ action: Action; error: unknown } | null>(null);
  // Two presses of the shortcut can both arrive before the button renders as disabled.
  const running = useRef(false);
  // A retry goes on with the copy that was already created.
  const copy = useRef<CampaignDeliveryDetail | null>(null);

  function refused(error: unknown) {
    if (CHANGED_ELSEWHERE.includes(apiErrorReason(error))) onStale();
  }

  async function run(action: Action, task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setPending(action);
    setFailure(null);
    try {
      await task();
    } catch (error) {
      refused(error);
      setFailure({ action, error });
    } finally {
      running.current = false;
      setPending(null);
    }
  }

  function done(changed: CampaignDeliveryDetail, message: MessageKey, title: MessageKey) {
    storeDelivery(changed);
    toast.success(t(message), { compactTitle: t(title) });
  }

  const save = (basedOn = draft.base.revision) =>
    run("save", async () => {
      const sent = draft.content;
      const saved = await deliveriesApi.save(delivery, basedOn, draft.changes());
      draft.saved(saved, sent);
      done(saved, "campaignEmailSaved", "saveChanges");
    });

  const approve = () =>
    run("approve", async () => {
      const approved = await deliveriesApi.approve(delivery, draft.base.revision);
      done(approved, "campaignEmailWasApproved", "campaignEmailApprove");
    });

  const withdraw = () =>
    run("withdraw", async () => {
      const withdrawn = await deliveriesApi.withdraw(delivery);
      done(withdrawn, "campaignEmailWasWithdrawn", "campaignEmailWithdraw");
    });

  const unschedule = (waiting: CampaignScheduledSend) =>
    run("unschedule", async () => {
      const scheduledSend = await sendsApi.unschedule(delivery, waiting);
      done({ ...delivery, scheduledSend }, "campaignWasUnscheduled", "campaignUnschedule");
    });

  /** The way out of a canceled email: another one with what is on screen. */
  const copyToNew = () =>
    run("copy", async () => {
      const content: EmailDraftContent = draft.content;
      copy.current ??= await deliveriesApi.createEmail(
        delivery.campaignId,
        delivery.name,
        content.files,
      );
      const changes = emailChanges(
        { email: {}, files: content.files, audience: null },
        audienceFits(content.audience) ? content : { ...content, audience: null },
      );
      const created =
        Object.keys(changes).length > 0
          ? await deliveriesApi.save(copy.current, copy.current.revision, changes)
          : copy.current;
      done(created, "campaignEmailCreated", "campaignEmailCopy");
      // The text is in the copy: leaving must not ask about unsaved changes.
      flushSync(() => draft.startFrom(delivery));
      router.push(`/campaigns/${created.campaignId}/deliveries/${created.id}`);
    });

  async function rename(name: string) {
    try {
      storeDelivery(await deliveriesApi.rename(delivery, draft.base.revision, name));
    } catch (error) {
      refused(error);
      throw error;
    }
  }

  function failureText(): string | null {
    if (!failure) return null;
    const { action, error } = failure;
    const changed = CHANGED[action];
    if (changed && apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_DELIVERY_CHANGED) {
      return t(changed);
    }
    return apiErrorText(error, t, t(FAILED[action]));
  }

  return {
    pending,
    failure: failureText(),
    clearFailure: () => setFailure(null),
    save,
    approve,
    withdraw,
    unschedule,
    copyToNew,
    rename,
  };
}

export type EmailActions = ReturnType<typeof useEmailActions>;
