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
import { authorName } from "@/lib/campaign-pieces";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

export const DELIVERY_STATUS: Record<CampaignDeliveryStatus, { tone: Tone; label: MessageKey }> = {
  draft: { tone: "neutral", label: "campaignDeliveryDraft" },
  approved: { tone: "success", label: "campaignDeliveryApproved" },
  canceled: { tone: "neutral", label: "campaignDeliveryCanceled" },
};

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
