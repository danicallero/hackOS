import {
  CAMPAIGN_SCHEDULE_MAX_DAYS,
  type CampaignDelivery,
  type CampaignSchedule,
  type CampaignScheduledSend,
} from "@hackos/shared/campaigns";
import { fromDatetimeLocal } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";

const DAY_MS = 24 * 60 * 60 * 1000;

export const lastScheduleDay = (): Date =>
  new Date(Date.now() + CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS);

/** The schedule that still waits for its time, which is what stops the email from changing. */
export const waitingSchedule = ({
  scheduledSend,
}: Pick<CampaignDelivery, "scheduledSend">): CampaignScheduledSend | null =>
  scheduledSend?.status === "scheduled" ? scheduledSend : null;

/** The last schedule, when nobody meant what came of it. */
export const failedSchedule = ({
  scheduledSend,
}: Pick<CampaignDelivery, "scheduledSend">): CampaignScheduledSend | null =>
  scheduledSend?.error ? scheduledSend : null;

/** What was typed on the event's clock, as the instant the API wants or the reason it is not one. */
export function readSchedule(
  written: string,
  timeZone: string,
  t: Translate,
): { schedule: CampaignSchedule | null; problem: string | null } {
  const at = fromDatetimeLocal(written, timeZone);
  if (!at) return { schedule: null, problem: null };
  const wait = Date.parse(at) - Date.now();
  if (wait <= 0) return { schedule: null, problem: t("apiError_campaign_schedule_past") };
  if (wait > CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS) {
    const maxDays = CAMPAIGN_SCHEDULE_MAX_DAYS;
    return { schedule: null, problem: t("apiError_campaign_schedule_too_far", { maxDays }) };
  }
  return { schedule: { at, timeZone }, problem: null };
}
