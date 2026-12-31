"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMounted } from "@/hooks/use-mounted";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, type HiddenFact, storeDelivery } from "@/lib/campaign-deliveries";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { outgoingApi } from "@/lib/campaign-outgoing";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type Action = "save" | "approve" | "withdraw" | "unschedule" | "copy" | "template";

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

const HIDDEN: Partial<Record<string, HiddenFact>> = {
  [ERROR_REASONS.CAMPAIGN_RESULT_NOT_PUBLIC]: "result",
  [ERROR_REASONS.CAMPAIGN_COMPANY_NOT_PUBLIC]: "company",
};

/** What the API no longer accepts, as the notice says it. */
interface Lost {
  message: MessageKey;
  params?: Record<string, string | number>;
}

/** What each kind of delivery does in its own way. */
export interface DeliveryTasks {
  /** Stores what is on screen over that one, which is newer than the draft's after a conflict. */
  save: (onto: CampaignDeliveryDetail) => Promise<CampaignDeliveryDetail>;
  unschedule: () => Promise<CampaignDeliveryDetail>;
  /** Another delivery with what is on screen. */
  copy: () => Promise<{ created: CampaignDeliveryDetail; lost?: Lost }>;
}

export function useDeliveryActions(
  delivery: CampaignDeliveryDetail,
  draft: {
    base: CampaignDeliveryDetail;
    conflict: boolean;
    startFrom: (delivery: CampaignDeliveryDetail) => void;
  },
  onStale: () => void,
  tasks: DeliveryTasks,
) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const copy = DELIVERY_COPY[delivery.kind];
  const [pending, setPending] = useState<Action | null>(null);
  const [failure, setFailure] = useState<{ action: Action; error: unknown } | null>(null);
  // Two presses of the shortcut can both arrive before the button renders as disabled.
  const running = useRef(false);
  const [confirming, setConfirming] = useState<HiddenFact | null>(null);
  const confirmed = useRef<HiddenFact[]>([]);
  const failed: Record<Action, MessageKey> = {
    save: copy.saveFailed,
    approve: copy.approveFailed,
    withdraw: "couldNotWithdrawCampaignEmail",
    unschedule: "couldNotUnscheduleCampaignSend",
    copy: copy.createFailed,
    template: "couldNotSaveCampaignTemplate",
  };
  /** After the page has read the newer revision, "open it again" would send the person nowhere. */
  const changed: Partial<Record<Action, MessageKey>> = {
    save: copy.saveAgain,
    approve: copy.approveAgain,
  };

  function refused(error: unknown) {
    if (CHANGED_ELSEWHERE.includes(apiErrorReason(error))) onStale();
  }

  /** Whether it was done. */
  async function run(action: Action, task: () => Promise<void>): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setPending(action);
    setFailure(null);
    try {
      await task();
      return true;
    } catch (error) {
      refused(error);
      setFailure({ action, error });
      return false;
    } finally {
      running.current = false;
      setPending(null);
    }
  }

  function done(now: CampaignDeliveryDetail, message: MessageKey, title: MessageKey) {
    storeDelivery(now);
    toast.success(t(message), { compactTitle: t(title) });
  }

  const save = (onto = draft.base) =>
    run("save", async () => done(await tasks.save(onto), copy.saved, "saveChanges"));

  /** The API asks for one hidden fact at a time, so what is already accepted goes with the next. */
  const approve = (accepted?: HiddenFact) =>
    run("approve", async () => {
      confirmed.current = accepted ? [...confirmed.current, accepted] : [];
      try {
        const { revision } = draft.base;
        const approved = await deliveriesApi.approve(delivery, revision, confirmed.current);
        setConfirming(null);
        done(approved, copy.wasApproved, copy.approve);
      } catch (error) {
        const hidden = HIDDEN[apiErrorReason(error) ?? ""] ?? null;
        setConfirming(hidden);
        if (!hidden) throw error;
      }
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

  /** One that was to go out at once and still waits. */
  const holdBack = () =>
    run("unschedule", async () =>
      done(await tasks.unschedule(), "campaignPublicationHeldBack", "campaignPublicationHoldBack"),
    );

  /** The way out of one that nothing reopens. */
  const copyToNew = () =>
    run("copy", async () => {
      const { created, lost } = await tasks.copy();
      if (lost) {
        storeDelivery(created);
        toast.warning(t(lost.message, lost.params), { compactTitle: t("campaignEmailCopy") });
      } else {
        done(created, copy.created, "campaignEmailCopy");
      }
      if (!mounted.current) return;
      // The text is in the copy: leaving must not ask about unsaved changes.
      flushSync(() => draft.startFrom(delivery));
      router.push(`/campaigns/${created.campaignId}/deliveries/${created.id}`);
    });

  async function plan(day: string | null) {
    try {
      storeDelivery(await deliveriesApi.plan(delivery, day));
    } catch (error) {
      refused(error);
      throw error;
    }
  }

  /** What is saved, as something to start others from. */
  const saveAsTemplate = () =>
    run("template", async () => {
      const { kind, name, campaignId, id } = delivery;
      const copyFrom = { campaignId, deliveryId: id };
      const template = await outgoingApi.create({ kind, name, copyFrom, isTemplate: true });
      done(template, "campaignSavedAsTemplate", "campaignSaveAsTemplate");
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
      // The notice of the conflict already says it, with every way out.
      return draft.conflict ? null : t(again);
    }
    return apiErrorText(error, t, t(failed[action]));
  }

  return {
    pending,
    failure: failureText(),
    confirming,
    stopConfirming: () => setConfirming(null),
    clearFailure: () => setFailure(null),
    save,
    approve,
    withdraw,
    unschedule,
    holdBack,
    copyToNew,
    saveAsTemplate,
    plan,
    rename,
  };
}

export type DeliveryActions = ReturnType<typeof useDeliveryActions>;
