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
    <ul className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 divide-y divide-border sm:grid-cols-[max-content_minmax(0,1fr)_auto]">
      {talks.map((talk) => {
        const { company, slot, activity } = talk;
        const title = activity && resolveScheduleText(activity, language).title;
        const speakers = activity
          ? [...activity.speakers.map((s) => s.name), ...activity.guestSpeakers]
          : [];
        return (
          <li
            key={slot ? `slot-${slot.id}` : `talk-${activity?.id}`}
            className="col-span-full grid grid-cols-subgrid items-start gap-y-3 py-5 first:pt-0 last:pb-0"
          >
            <div className="col-span-2 grid min-w-0 grid-cols-subgrid gap-y-3">
              <div className="col-span-2 min-w-0 space-y-0.5">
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
                className="col-span-2 grid grid-cols-subgrid text-sm [&>dl]:col-span-2 [&>dl]:grid-cols-subgrid"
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
              <div className="flex flex-wrap items-center gap-2 max-sm:col-span-2 sm:justify-end">
                {actions(talk)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
