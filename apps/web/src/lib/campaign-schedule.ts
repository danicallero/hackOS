import {
  CAMPAIGN_SCHEDULE_MAX_DAYS,
  type CampaignDelivery,
  type CampaignSchedule,
  type CampaignScheduledSend,
} from "@hackos/shared/campaigns";
import { clockChangeOf, formatEventDate, fromDatetimeLocal } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const lastScheduleDay = (): Date =>
  new Date(Date.now() + CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS);

/** The schedule that still waits for its time, which is what stops the email from changing. */
export const waitingSchedule = ({
  scheduledSend,
}: Pick<CampaignDelivery, "scheduledSend">): CampaignScheduledSend | null =>
  scheduledSend?.status === "scheduled" ? scheduledSend : null;

/** The last schedule, when nobody meant what came of it. A later approval leaves it behind. */
export const failedSchedule = ({
  status,
  approval,
  scheduledSend,
}: Pick<
  CampaignDelivery,
  "status" | "approval" | "scheduledSend"
>): CampaignScheduledSend | null => {
  if (status !== "approved" || !scheduledSend?.error) return null;
  const { finishedAt } = scheduledSend;
  const isPast =
    approval !== null && finishedAt !== null && Date.parse(approval.at) > Date.parse(finishedAt);
  return isPast ? null : scheduledSend;
};

export interface WrittenSchedule {
  schedule: CampaignSchedule | null;
  problem: string | null;
  /** What a clock change made of the written time. */
  note: string | null;
}

/** What was typed on the event's clock, as the instant the API wants or the reason it is not one. */
export function readSchedule(
  written: string,
  timeZone: string,
  t: Translate,
  language: Language,
): WrittenSchedule {
  const refused = (problem: string | null) => ({ schedule: null, problem, note: null });
  const at = fromDatetimeLocal(written, timeZone);
  if (!at) return refused(null);
  const wait = Date.parse(at) - Date.now();
  if (wait <= 0) return refused(t("apiError_campaign_schedule_past"));
  if (wait > CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS) {
    const maxDays = CAMPAIGN_SCHEDULE_MAX_DAYS;
    return refused(t("apiError_campaign_schedule_too_far", { maxDays }));
  }
  const change = clockChangeOf(written, at, timeZone);
  const date = formatEventDate(at, language, "dateTime");
  return {
    schedule: { at, timeZone },
    problem: null,
    note: change && t(`campaignScheduleHour_${change}`, { date }),
  };
}

const USUAL_HOUR = "10:00";

/** What a new schedule starts from: the day somebody planned, unless it is over. */
export const plannedTime = ({ plannedOn }: Pick<CampaignDelivery, "plannedOn">, today: string) =>
  plannedOn && plannedOn >= today ? `${plannedOn}T${USUAL_HOUR}` : "";
