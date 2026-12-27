import type {
  CampaignDelivery,
  CampaignDeliveryKind,
  CampaignDeliveryProblem,
  CampaignDeliveryStatus,
} from "@hackos/shared/campaigns";
import type {
  EmailContentFormat,
  EmailContentWarning,
  EmailContentWarningCode,
} from "@hackos/shared/email-content";
import type { Icon } from "@phosphor-icons/react";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { authorName } from "@/lib/campaign-pieces";
import { failedSchedule, waitingSchedule } from "@/lib/campaign-schedule";
import { SEND_STATUS } from "@/lib/campaign-send-copy";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

export interface CampaignState {
  tone: Tone;
  label: MessageKey;
  /** In place of the mark of its tone. */
  icon?: Icon;
}

const DELIVERY_STATUS: Record<CampaignDeliveryStatus, CampaignState> = {
  draft: { tone: "neutral", label: "campaignDeliveryDraft" },
  approved: { tone: "success", label: "campaignDeliveryApproved" },
  canceled: { tone: "neutral", label: "campaignDeliveryCanceled" },
};

/** How far it has got, which is one thing for whoever looks at it. */
export function deliveryState(delivery: CampaignDelivery): CampaignState {
  if (delivery.send) return SEND_STATUS[delivery.send.status];
  if (waitingSchedule(delivery))
    return { tone: "info", label: "campaignScheduled", icon: ClockIcon };
  if (failedSchedule(delivery)) return { tone: "danger", label: "campaignScheduleNotSent" };
  return DELIVERY_STATUS[delivery.status];
}

export const DELIVERY_KIND: Record<CampaignDeliveryKind, MessageKey> = {
  email: "campaignDeliveryEmail",
  social: "campaignDeliverySocial",
};

/** Names of the formats themselves, the same in every language. */
export const EMAIL_FORMAT: Record<EmailContentFormat, string> = {
  markdown: "Markdown",
  html: "HTML",
};

export const deliveryProblemText = ({ reason }: CampaignDeliveryProblem, t: Translate): string =>
  t(`campaignDeliveryProblem_${reason}`);

export const emailWarningText = ({ code }: EmailContentWarning, t: Translate): string =>
  t(`campaignEmailWarning_${code satisfies EmailContentWarningCode}`);

/** Who approved it, or that their account is gone (H54). */
export const approverName = ({ approval }: CampaignDelivery, t: Translate): string =>
  authorName(approval?.by ?? null, t);
