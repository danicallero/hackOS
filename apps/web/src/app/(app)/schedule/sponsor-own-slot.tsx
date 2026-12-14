"use client";

import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { plainPreview } from "@hackos/shared/markdown-edit";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StatusDot } from "@/components/common/status-dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:gap-6">
      <div className="space-y-1 sm:w-44 sm:shrink-0">
        <p className="text-muted-foreground text-sm">{scheduleDayLabel(slot.startsAt, language)}</p>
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
      <div className="min-w-0 flex-1">
        {activity && content ? (
          <div className="space-y-1">
            <h3 className="type-subheading wrap-anywhere">{content.title}</h3>
            <p className="text-muted-foreground text-sm wrap-anywhere">
              {[activity.type && scheduleTypeLabel(activity.type, t), ...speakers]
                .filter(Boolean)
                .join(", ")}
            </p>
            {content.description && (
              <p className="line-clamp-2 text-sm wrap-anywhere">
                {plainPreview(content.description)}
              </p>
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
      </div>
      <div className="flex shrink-0 items-start gap-1">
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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" disabled={busy} aria-label={t("moreActions")}>
              <DotsThreeIcon aria-hidden="true" className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-72">
            {unplaced.length > 0 && (
              <>
                <DropdownMenuLabel>
                  {activity ? t("slotChangeActivity") : t("slotChooseActivity")}
                </DropdownMenuLabel>
                {unplaced.map((option) => (
                  <DropdownMenuItem key={option.id} onSelect={() => onPlace(option.id)}>
                    <span className="min-w-0 truncate">
                      {resolveScheduleText(option, language).title}
                    </span>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
              </>
            )}
            {activity && (
              <DropdownMenuItem onSelect={onNew}>{t("sponsorNewActivity")}</DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onSelect={onRelease}>
              {t("slotRelease")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** H69: an activity of the company that no slot holds yet. */
export function SponsorUnplacedActivity({
  activity,
  onEdit,
  onDelete,
}: {
  activity: SponsorActivity;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t, language } = useLocale();
  const { title } = resolveScheduleText(activity, language);
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:gap-6">
      <p className="text-muted-foreground text-sm sm:w-44 sm:shrink-0">{t("sponsorNoSlotYet")}</p>
      <div className="min-w-0 flex-1">
        <h3 className="type-subheading wrap-anywhere">{title}</h3>
        {activity.type && (
          <p className="text-muted-foreground text-sm">{scheduleTypeLabel(activity.type, t)}</p>
        )}
      </div>
      <div className="flex shrink-0 items-start gap-1">
        <Button size="sm" variant="outline" onClick={onEdit}>
          {t("edit")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label={`${t("moreActions")}: ${title}`}>
              <DotsThreeIcon aria-hidden="true" className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              {t("deleteAction")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
