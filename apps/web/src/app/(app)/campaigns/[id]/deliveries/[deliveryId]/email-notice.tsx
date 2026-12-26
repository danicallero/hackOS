"use client";

import type {
  Campaign,
  CampaignDeliveryDetail,
  CampaignScheduledSend,
} from "@hackos/shared/campaigns";
import { approverName } from "@/lib/campaign-delivery-copy";
import { authorName } from "@/lib/campaign-pieces";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useCampaignStatus } from "../../../use-campaign-status";
import { CampaignNotice, type NoticeAction } from "../../campaign-notice";
import type { EmailActions } from "./use-email-actions";
import type { EmailDraft } from "./use-email-draft";

interface NoticeProps {
  delivery: CampaignDeliveryDetail;
  draft: EmailDraft;
  actions: EmailActions;
  canWrite: boolean;
  canApprove: boolean;
  /** An approved email that this person has opened to change. */
  reopened: boolean;
  onReopen: () => void;
  /** Leaves the text as it is saved, after asking if something would be lost. */
  onDiscard: () => void;
  onSeeTheirs: () => void;
  canSchedule: boolean;
  onReschedule: () => void;
}

/** The one thing that decides what can be done now, with every way out beside it. */
export function EmailNotice({ campaign, ...props }: NoticeProps & { campaign: Campaign }) {
  if (campaign.status === "archived") return <Archived campaign={campaign} {...props} />;
  if (props.delivery.status === "canceled") return <Canceled {...props} />;
  if (props.delivery.send) return <Sent {...props} />;
  const waiting = waitingSchedule(props.delivery);
  if (waiting) return <Scheduled {...props} waiting={waiting} />;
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

const Canceled = (props: NoticeProps) => (
  <Closed {...props} title="campaignEmailIsCanceled" hint="campaignEmailCanceledHint" />
);

const Sent = (props: NoticeProps) => (
  <Closed {...props} title="campaignEmailWasSent" hint="campaignEmailWasSentHint" />
);

/** Nothing reopens it, so the way on is another email with its content. */
function Closed({
  draft,
  actions,
  canWrite,
  title,
  hint,
}: NoticeProps & { title: MessageKey; hint: MessageKey }) {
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
      {t(draft.dirty ? "campaignEmailCanceledUnsaved" : hint)}
    </CampaignNotice>
  );
}

function Scheduled({
  draft,
  actions,
  canSchedule,
  onReschedule,
  waiting,
}: NoticeProps & { waiting: CampaignScheduledSend }) {
  const { t, language } = useLocale();
  return (
    <CampaignNotice
      title={t("campaignGoesOut", {
        date: formatEventDate(waiting.schedule.at, language, "dateTime"),
      })}
      urgent={draft.dirty}
      actions={when(
        canSchedule,
        { label: t("campaignReschedule"), onClick: onReschedule },
        {
          label: t("campaignUnschedule"),
          loading: actions.pending === "unschedule",
          onClick: () => void actions.unschedule(waiting),
        },
      )}
    >
      {t(draft.dirty ? "campaignScheduledUnsaved" : "campaignScheduledHint", {
        name: authorName(waiting.author, t),
      })}
    </CampaignNotice>
  );
}

function Conflict({ delivery, draft, actions, canWrite, onSeeTheirs, onDiscard }: NoticeProps) {
  const { t } = useLocale();
  const saving = actions.pending === "save";
  return (
    <CampaignNotice
      title={t("campaignEmailConflict")}
      urgent
      actions={[
        ...when(canWrite, {
          label: t("campaignPieceKeepMine"),
          loading: saving,
          disabled: !draft.fits,
          onClick: () => void actions.save(delivery.revision),
        }),
        { label: t("campaignPieceSeeTheirs"), onClick: onSeeTheirs },
        { label: t("campaignPieceUseTheirs"), disabled: saving, onClick: onDiscard },
      ]}
    >
      {t("campaignEmailConflictHint")}
      {delivery.status === "approved" && ` ${t("campaignEmailSavingUnapproves")}`}
    </CampaignNotice>
  );
}

function Approved(props: NoticeProps) {
  const { t, language } = useLocale();
  const { delivery, draft, actions, canWrite, canApprove, reopened, onReopen, onDiscard } = props;
  if (reopened) {
    return (
      <CampaignNotice
        title={t("campaignEmailEditingApproved")}
        urgent
        actions={[{ label: t("campaignEmailKeepApproval"), onClick: onDiscard }]}
      >
        {t("campaignEmailSavingUnapproves")}
      </CampaignNotice>
    );
  }
  return (
    <CampaignNotice
      title={t("campaignEmailApprovedBy", {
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
    >
      {canWrite && !draft.dirty && t("campaignEmailEditApprovedHint")}
    </CampaignNotice>
  );
}
