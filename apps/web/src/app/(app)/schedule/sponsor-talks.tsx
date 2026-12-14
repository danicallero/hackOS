"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneStageIcon } from "@phosphor-icons/react/dist/csr/MicrophoneStage";
import { StatusDot } from "@/components/common/status-dot";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SponsorActivity, SponsorSlot } from "@/lib/sponsor-slots";
import { hourRange } from "./sponsor-hours";

/** What the company gives: a booked hour, the talk written for it, or both (H68, H69). */
export interface SponsorTalk {
  slot: SponsorSlot | null;
  activity: SponsorActivity | null;
}

export function SponsorTalks({
  talks,
  busy,
  onEdit,
  onCancel,
  onDelete,
}: {
  talks: SponsorTalk[];
  busy: boolean;
  onEdit: (talk: SponsorTalk) => void;
  onCancel: (slot: SponsorSlot) => void;
  onDelete: (activity: SponsorActivity) => void;
}) {
  const { t, language } = useLocale();
  return (
    <ul className="divide-y divide-border/60">
      {talks.map(({ slot, activity }) => {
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
                <h3 className="font-display text-xl leading-snug wrap-anywhere">{title}</h3>
              ) : (
                <h3>
                  <StatusDot tone="warning">{t("sponsorTalkUntitled")}</StatusDot>
                </h3>
              )}
              {slot ? (
                <>
                  <Fact icon={ClockIcon}>
                    {formatEventDate(slot.startsAt, language, "weekdayDayMonthLong")},{" "}
                    {hourRange(slot, language)}
                  </Fact>
                  <Fact icon={MapPinIcon}>{slot.location ?? t("sponsorRoomPending")}</Fact>
                </>
              ) : (
                <StatusDot tone="warning">{t("sponsorNoHour")}</StatusDot>
              )}
              {speakers.length > 0 && <Fact icon={MicrophoneStageIcon}>{speakers.join(", ")}</Fact>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant={slot && activity ? "outline" : "default"}
                disabled={busy}
                onClick={() => onEdit({ slot, activity })}
              >
                {t(!slot ? "sponsorChooseHour" : activity ? "sponsorTalkEdit" : "sponsorTalkWrite")}
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => (slot ? onCancel(slot) : activity && onDelete(activity))}
              >
                {t(slot ? "sponsorCancelBooking" : "deleteAction")}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Fact({ icon: Icon, children }: { icon: typeof ClockIcon; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <Icon aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}
