"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { StatusDot } from "@/components/common/status-dot";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SponsorActivity, SponsorSlot, SponsorWorkspace } from "@/lib/sponsor-slots";
import { cn } from "@/lib/utils";
import { hourRange } from "./sponsor-hours";

/** What a company gives: a booked hour, the talk written for it, or both (H68, H69). */
export interface SponsorTalk {
  /** Named where talks of several companies are listed together. */
  company?: string;
  slot: SponsorSlot | null;
  activity: SponsorActivity | null;
}

/** A company's booked hours, then the talks still without one. */
export function companyTalks({ enterpriseId, slots, activities }: SponsorWorkspace): SponsorTalk[] {
  return [
    ...slots
      .filter((slot) => slot.claimedBy?.id === enterpriseId)
      .map((slot) => ({
        slot,
        activity: activities.find((activity) => activity.scheduleId === slot.id) ?? null,
      })),
    ...activities
      .filter((activity) => activity.scheduleId === null)
      .map((activity) => ({ slot: null, activity })),
  ];
}

export function SponsorTalks({
  talks,
  actions,
}: {
  talks: SponsorTalk[];
  actions?: (talk: SponsorTalk) => React.ReactNode;
}) {
  const { t, language } = useLocale();
  return (
    <ul className="divide-y divide-border/60">
      {talks.map((talk) => {
        const { company, slot, activity } = talk;
        const title = activity && resolveScheduleText(activity, language).title;
        const speakers = activity
          ? [...activity.speakers.map((s) => s.name), ...activity.guestSpeakers]
          : [];
        return (
          <li
            key={slot ? `slot-${slot.id}` : `talk-${activity?.id}`}
            className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-(--page-section-gap)"
          >
            <div className="min-w-0 space-y-3">
              <div className="space-y-0.5">
                {title ? (
                  <h3
                    className={cn(
                      "wrap-anywhere",
                      company ? "type-subheading" : "type-section-title",
                    )}
                  >
                    {title}
                  </h3>
                ) : (
                  <h3>
                    <StatusDot tone="warning">
                      {t(company ? "sponsorTalkMissing" : "sponsorTalkUntitled")}
                    </StatusDot>
                  </h3>
                )}
                {company && <p className="text-muted-foreground text-sm">{company}</p>}
              </div>
              <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                {slot ? (
                  <>
                    <Fact label={t("sponsorHour")}>
                      {formatEventDate(slot.startsAt, language, "weekdayDayMonthLong")},{" "}
                      {hourRange(slot, language)}
                    </Fact>
                    <Fact label={t("roomLabel")}>{slot.location ?? t("sponsorRoomPending")}</Fact>
                  </>
                ) : (
                  <Fact label={t("sponsorHour")}>
                    <StatusDot tone="warning">{t("sponsorNoHour")}</StatusDot>
                  </Fact>
                )}
                {speakers.length > 0 && (
                  <Fact label={t("scheduleSpeakersLabel")}>{speakers.join(", ")}</Fact>
                )}
              </dl>
            </div>
            {actions && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">{actions(talk)}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </>
  );
}
