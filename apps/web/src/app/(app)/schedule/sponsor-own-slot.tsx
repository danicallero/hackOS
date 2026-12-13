"use client";

import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StatusDot } from "@/components/common/status-dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import type { SponsorActivity, SponsorSlot } from "@/lib/sponsor-slots";
import { scheduleDayLabel, scheduleTimeOfDay } from "./schedule-model";

/** H68/H69: a slot the company holds, with what goes into it. */
export function SponsorOwnSlot({
  slot,
  activity,
  unplaced,
  busy,
  onPlace,
  onNew,
  onEdit,
  onRelease,
}: {
  slot: SponsorSlot;
  activity: SponsorActivity | undefined;
  unplaced: SponsorActivity[];
  busy: boolean;
  onPlace: (activityId: number) => void;
  onNew: () => void;
  onEdit: (activity: SponsorActivity) => void;
  onRelease: () => void;
}) {
  const { t, language } = useLocale();
  const content = activity && resolveScheduleText(activity, language);
  const speakers = activity
    ? [...activity.speakers.map((s) => s.name), ...activity.guestSpeakers]
    : [];

  return (
    <Surface padding="none" className="overflow-hidden">
      <div className="flex flex-col sm:flex-row">
        <div className="space-y-1 border-b p-4 sm:w-52 sm:shrink-0 sm:border-r sm:border-b-0">
          <p className="text-muted-foreground text-sm">
            {scheduleDayLabel(slot.startsAt, language)}
          </p>
          <p className="text-2xl font-semibold whitespace-nowrap tabular-nums">
            {scheduleTimeOfDay(slot.startsAt, language)}–{scheduleTimeOfDay(slot.endsAt, language)}
          </p>
          {slot.location && (
            <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
              <MapPinIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{slot.location}</span>
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-4">
          {activity && content ? (
            <div className="space-y-1">
              <h3 className="type-subheading wrap-anywhere">{content.title}</h3>
              <p className="text-muted-foreground text-sm wrap-anywhere">
                {[activity.type && scheduleTypeLabel(activity.type, t), ...speakers]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {content.description && (
                <p className="line-clamp-2 text-sm wrap-anywhere">{content.description}</p>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              {slot.content && (
                <h3 className="type-subheading wrap-anywhere">
                  {resolveScheduleText(slot.content, language).title}
                </h3>
              )}
              <StatusDot tone="warning">{t("sponsorSlotPending")}</StatusDot>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {activity ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onEdit(activity)}>
                {t("edit")}
              </Button>
            ) : (
              <Button size="sm" disabled={busy} onClick={onNew}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("sponsorNewActivity")}
              </Button>
            )}
            {(activity || unplaced.length > 0) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" disabled={busy}>
                    {activity ? t("slotChangeActivity") : t("slotChooseActivity")}
                    <CaretDownIcon aria-hidden="true" className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-w-72">
                  {unplaced.map((option) => (
                    <DropdownMenuItem key={option.id} onSelect={() => onPlace(option.id)}>
                      <span className="min-w-0 truncate">
                        {resolveScheduleText(option, language).title}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  {activity && (
                    <DropdownMenuItem onSelect={onNew}>
                      <PlusIcon aria-hidden="true" className="size-4" />
                      {t("sponsorNewActivity")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive"
              disabled={busy}
              onClick={onRelease}
            >
              {t("slotRelease")}
            </Button>
          </div>
        </div>
      </div>
    </Surface>
  );
}
