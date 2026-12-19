"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneStageIcon } from "@phosphor-icons/react/dist/csr/MicrophoneStage";
import { Markdown } from "@/components/common/markdown";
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
  detailed = false,
  plain = false,
}: {
  talks: SponsorTalk[];
  /** Also shows each talk's description, for reading another company's (H71). */
  detailed?: boolean;
  /** Facts as text alone, where the page around already says what they are (H73). */
  plain?: boolean;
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
            className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
          >
            <div className="min-w-0 space-y-1.5">
              {title ? (
                <h3
                  className={cn(
                    "wrap-anywhere",
                    company ? "type-subheading" : "font-display text-xl leading-snug",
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
              {company && <Fact icon={plain ? undefined : BuildingsIcon}>{company}</Fact>}
              {slot ? (
                <>
                  <Fact icon={plain ? undefined : ClockIcon}>
                    {formatEventDate(slot.startsAt, language, "weekdayDayMonthLong")},{" "}
                    {hourRange(slot, language)}
                  </Fact>
                  <Fact icon={plain ? undefined : MapPinIcon}>
                    {slot.location ?? t("sponsorRoomPending")}
                  </Fact>
                </>
              ) : (
                <StatusDot tone="warning">{t("sponsorNoHour")}</StatusDot>
              )}
              {speakers.length > 0 && (
                <Fact icon={plain ? undefined : MicrophoneStageIcon}>{speakers.join(", ")}</Fact>
              )}
              {detailed && activity && (
                <Markdown className="text-sm">
                  {resolveScheduleText(activity, language).description ?? ""}
                </Markdown>
              )}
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

function Fact({ icon: Icon, children }: { icon?: typeof ClockIcon; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      {Icon && <Icon aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}
