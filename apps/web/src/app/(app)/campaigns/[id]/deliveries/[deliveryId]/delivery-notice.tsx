"use client";

import {
  type Campaign,
  type CampaignAuthor,
  type CampaignDeliveryDetail,
  type CampaignSchedule,
  isCorrectable,
} from "@hackos/shared/campaigns";
import { approverName, DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import { authorName } from "@/lib/campaign-pieces";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useCampaignStatus } from "../../../use-campaign-status";
import { CampaignNotice, type NoticeAction } from "../../campaign-notice";
import type { DeliveryActions } from "./use-delivery-actions";

export interface NoticeProps {
  delivery: CampaignDeliveryDetail;
  draft: { dirty: boolean; conflict: boolean; fits: boolean };
  actions: DeliveryActions;
  canWrite: boolean;
  canApprove: boolean;
  /** An approved one that this person has opened to change. */
  reopened: boolean;
  onReopen: () => void;
  /** Leaves the text as it is saved, after asking if something would be lost. */
  onDiscard: () => void;
  onSeeTheirs: () => void;
  /** It went out, so nothing changes it any more. */
  wentOut: boolean;
  /** It has left and nobody knows yet how it ends, so for now there is nothing to decide. */
  onItsWay?: boolean;
  /** It waits for its time. */
  waiting: { schedule: CampaignSchedule | null; author: CampaignAuthor | null } | null;
  canSchedule: boolean;
  onReschedule: () => void;
}

/** The one thing that decides what can be done now, with every way out beside it. */
export function DeliveryNotice({ campaign, ...props }: NoticeProps & { campaign: Campaign }) {
  if (campaign.status === "archived") return <Archived campaign={campaign} {...props} />;
  if (props.delivery.status === "canceled") return <Canceled {...props} />;
  if (props.wentOut) return <WentOut {...props} />;
  if (props.waiting?.schedule) {
    return <Scheduled {...props} at={props.waiting.schedule.at} author={props.waiting.author} />;
  }
  if (props.onItsWay) return null;
  if (props.draft.conflict) return <Conflict {...props} />;
  if (props.delivery.status === "approved") return <Approved {...props} />;
  return null;
}

const when = (allowed: boolean, ...actions: NoticeAction[]) => (allowed ? actions : []);

function Archived({ campaign, draft, actions, canWrite }: NoticeProps & { campaign: Campaign }) {
  const { t } = useLocale();
  const { pendingId, toggle } = useCampaignStatus();
  return (
    <CampaignNotice
      title={t("campaignIsArchived")}
      urgent={draft.dirty}
      actions={when(canWrite, {
        label: t("campaignRestore"),
        loading: pendingId !== null,
        onClick: () => {
          actions.clearFailure();
          void toggle(campaign);
        },
      })}
    >
      {t(draft.dirty ? "campaignRestoreToSave" : "campaignRestoreToEdit")}
    </CampaignNotice>
  );
}

function Canceled(props: NoticeProps) {
  const { isCanceled } = DELIVERY_COPY[props.delivery.kind];
  return <Closed {...props} title={isCanceled} />;
}

function WentOut(props: NoticeProps) {
  const { wentOut } = DELIVERY_COPY[props.delivery.kind];
  const { publication } = props.delivery;
  const title = publication && isCorrectable(publication) ? "campaignPostOnlyCorrect" : wentOut;
  return <Closed {...props} title={title} />;
}

/** Nothing reopens it, so the way on is another one with its content. */
function Closed({
  delivery,
  draft,
  actions,
  canWrite,
  title,
}: NoticeProps & { title: MessageKey }) {
  const { t } = useLocale();
  return (
    <CampaignNotice
      title={t(title)}
      urgent={draft.dirty}
      actions={when(canWrite, {
        label: t("campaignEmailCopy"),
        loading: actions.pending === "copy",
        onClick: () => void actions.copyToNew(),
      })}
    >
      {draft.dirty && t(DELIVERY_COPY[delivery.kind].canceledUnsaved)}
    </CampaignNotice>
  );
}

function Scheduled({
  delivery,
  draft,
  actions,
  canSchedule,
  onReschedule,
  at,
  author,
}: NoticeProps & { at: string; author: CampaignAuthor | null }) {
  const { t, language } = useLocale();
  return (
    <CampaignNotice
      title={t("campaignGoesOut", { date: formatEventDate(at, language, "dateTime") })}
      urgent={draft.dirty}
      actions={when(
        canSchedule,
        { label: t("campaignReschedule"), onClick: onReschedule },
        {
          label: t("campaignUnschedule"),
          loading: actions.pending === "unschedule",
          onClick: () => void actions.unschedule(),
        },
      )}
    >
      {t(draft.dirty ? "campaignScheduledUnsaved" : DELIVERY_COPY[delivery.kind].scheduledHint, {
        name: authorName(author, t),
      })}
    </CampaignNotice>
  );
}

function Conflict({ delivery, draft, actions, canWrite, onSeeTheirs, onDiscard }: NoticeProps) {
  const { t } = useLocale();
  const copy = DELIVERY_COPY[delivery.kind];
  const saving = actions.pending === "save";
  return (
    <CampaignNotice
      title={t(copy.conflict)}
      urgent
      actions={[
        ...when(canWrite, {
          label: t("campaignPieceKeepMine"),
          loading: saving,
          disabled: !draft.fits,
          onClick: () => void actions.save(delivery),
        }),
        { label: t("campaignPieceSeeTheirs"), onClick: onSeeTheirs },
        { label: t("campaignPieceUseTheirs"), disabled: saving, onClick: onDiscard },
      ]}
    >
      {t(copy.conflictHint)}
      {delivery.status === "approved" && ` ${t("campaignEmailSavingUnapproves")}`}
    </CampaignNotice>
  );
}

function Approved(props: NoticeProps) {
  const { t, language } = useLocale();
  const { delivery, actions, canWrite, canApprove, reopened, onReopen, onDiscard } = props;
  const copy = DELIVERY_COPY[delivery.kind];
  if (reopened) {
    return (
      <CampaignNotice
        title={t(copy.editingApproved)}
        urgent
        actions={[{ label: t(copy.keepApproval), onClick: onDiscard }]}
      >
        {t("campaignEmailSavingUnapproves")}
      </CampaignNotice>
    );
  }
  return (
    <CampaignNotice
      title={t(copy.approvedBy, {
        name: approverName(delivery, t),
        date: formatEventDate(delivery.approval?.at ?? delivery.updatedAt, language, "dateTime"),
      })}
      actions={[
        ...when(canWrite, { label: t("edit"), onClick: onReopen }),
        ...when(canApprove, {
          label: t("campaignEmailWithdraw"),
          loading: actions.pending === "withdraw",
          onClick: () => void actions.withdraw(),
        }),
      ]}
    ></CampaignNotice>
  );
}
