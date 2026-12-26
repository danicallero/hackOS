"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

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
  ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_SCHEDULED,
  ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_IN_DOUBT,
  ERROR_REASONS.CAMPAIGN_PUBLICATION_NOT_FOUND,
];

/** What each kind of delivery does in its own way. */
export interface DeliveryTasks {
  /** Stores what is on screen over that revision. */
  save: (basedOn: number) => Promise<CampaignDeliveryDetail>;
  unschedule: () => Promise<CampaignDeliveryDetail>;
  /** Another delivery with what is on screen. */
  copy: () => Promise<CampaignDeliveryDetail>;
}

export function useDeliveryActions(
  delivery: CampaignDeliveryDetail,
  draft: {
    base: CampaignDeliveryDetail;
    startFrom: (delivery: CampaignDeliveryDetail) => void;
  },
  onStale: () => void,
  tasks: DeliveryTasks,
) {
  const { t } = useLocale();
  const router = useRouter();
  const copy = DELIVERY_COPY[delivery.kind];
  const [pending, setPending] = useState<Action | null>(null);
  const [failure, setFailure] = useState<{ action: Action; error: unknown } | null>(null);
  // Two presses of the shortcut can both arrive before the button renders as disabled.
  const running = useRef(false);
  const failed: Record<Action, MessageKey> = {
    save: copy.saveFailed,
    approve: copy.approveFailed,
    withdraw: "couldNotWithdrawCampaignEmail",
    unschedule: "couldNotUnscheduleCampaignSend",
    copy: copy.createFailed,
  };
  /** After the page has read the newer revision, "open it again" would send the person nowhere. */
  const changed: Partial<Record<Action, MessageKey>> = {
    save: copy.saveAgain,
    approve: copy.approveAgain,
  };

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

  function done(now: CampaignDeliveryDetail, message: MessageKey, title: MessageKey) {
    storeDelivery(now);
    toast.success(t(message), { compactTitle: t(title) });
  }

  const save = (basedOn = draft.base.revision) =>
    run("save", async () => done(await tasks.save(basedOn), copy.saved, "saveChanges"));

  const approve = () =>
    run("approve", async () => {
      const approved = await deliveriesApi.approve(delivery, draft.base.revision);
      done(approved, copy.wasApproved, copy.approve);
    });

  const withdraw = () =>
    run("withdraw", async () => {
      const withdrawn = await deliveriesApi.withdraw(delivery);
      done(withdrawn, "campaignEmailWasWithdrawn", "campaignEmailWithdraw");
    });

  const unschedule = () =>
    run("unschedule", async () =>
      done(await tasks.unschedule(), "campaignWasUnscheduled", "campaignUnschedule"),
    );

  /** The way out of one that nothing reopens. */
  const copyToNew = () =>
    run("copy", async () => {
      const created = await tasks.copy();
      done(created, copy.created, "campaignEmailCopy");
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
    const again = changed[action];
    if (again && apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_DELIVERY_CHANGED) {
      return t(again);
    }
    return apiErrorText(error, t, t(failed[action]));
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

export type DeliveryActions = ReturnType<typeof useDeliveryActions>;
