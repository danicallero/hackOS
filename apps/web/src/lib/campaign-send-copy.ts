import type {
  CampaignSend,
  CampaignSendResults,
  CampaignSendStatus,
} from "@hackos/shared/campaigns";
import type { MessageKey } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

export const SEND_STATUS: Record<CampaignSendStatus, { tone: Tone; label: MessageKey }> = {
  sending: { tone: "info", label: "campaignSendSending" },
  stopped: { tone: "warning", label: "campaignSendStopped" },
  finished: { tone: "success", label: "campaignSendFinished" },
};

/** The people a send started with are the sum of these. */
export const SEND_COUNTS = [
  ["accepted", "campaignSendAccepted"],
  ["waiting", "campaignSendWaiting"],
  ["unconfirmed", "campaignSendUnconfirmed"],
  ["failed", "campaignSendFailed"],
] as const satisfies readonly (readonly [keyof CampaignSend, MessageKey])[];

/** What the mail service said afterwards about the ones it accepted, each person once. */
export const SEND_RESULTS = [
  ["delivered", "campaignResultDelivered"],
  ["bouncedTemporary", "campaignResultBouncedTemporary"],
  ["bouncedPermanent", "campaignResultBouncedPermanent"],
  ["rejected", "campaignResultRejected"],
  ["complained", "campaignResultComplained"],
  ["unreported", "campaignResultUnreported"],
] as const satisfies readonly (readonly [keyof CampaignSendResults, MessageKey])[];
