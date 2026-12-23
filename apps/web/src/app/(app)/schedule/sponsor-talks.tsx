"use client";

import { resolveLocation, resolveScheduleText } from "@hackos/shared/localized-text";
import { Property, PropertyList } from "@/components/common/property-list";
import { StatusBadge } from "@/components/common/status-badge";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SponsorTalk } from "@/lib/sponsor-talks";
import { cn } from "@/lib/utils";
import { hourRange } from "./sponsor-hours";

export function SponsorTalks({
  talks,
  actions,
}: {
  talks: SponsorTalk[];
  actions?: (talk: SponsorTalk) => React.ReactNode;
}) {
  const { t, language } = useLocale();
  return (
    <ul className="divide-y divide-border">
      {talks.map((talk) => {
        const { company, slot, activity } = talk;
        const title = activity && resolveScheduleText(activity, language).title;
        const speakers = activity
          ? [...activity.speakers.map((s) => s.name), ...activity.guestSpeakers]
          : [];
        return (
          <li
            key={slot ? `slot-${slot.id}` : `talk-${activity?.id}`}
            className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-(--space-within-section)"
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
                    <StatusBadge tone="warning">
                      {t(company ? "sponsorTalkMissing" : "sponsorTalkUntitled")}
                    </StatusBadge>
                  </h3>
                )}
                {company && <p className="text-muted-foreground text-sm">{company.name}</p>}
              </div>
              <PropertyList
                compact
                fold={false}
                title={title || t("sponsorTalkUntitled")}
                className="text-sm"
              >
                <Property label={t("sponsorHour")}>
                  {slot ? (
                    `${formatEventDate(slot.startsAt, language, "weekdayDayMonthLong")}, ${hourRange(slot, language)}`
                  ) : (
                    <StatusBadge tone="warning">{t("sponsorNoHour")}</StatusBadge>
                  )}
                </Property>
                {slot && (
                  <Property label={t("roomLabel")}>
                    {resolveLocation(slot, language) ?? t("sponsorRoomPending")}
                  </Property>
                )}
                {speakers.length > 0 && (
                  <Property label={t("scheduleSpeakersLabel")}>{speakers.join(", ")}</Property>
                )}
              </PropertyList>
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
