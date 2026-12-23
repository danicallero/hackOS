"use client";

import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { FigureList } from "@/components/common/figure-list";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLocale } from "@/lib/i18n";
import type { RsvpSummary } from "@/lib/rsvp";
import { dietLabel } from "./diets-view";

/**
 * What catering needs for one activity: how many of everyone attending follow
 * each diet. Counts only, so it opens with the RSVPs and names nobody (H8).
 */
export function AttendingDiets({ activity }: { activity: RsvpSummary | undefined }) {
  const { t, language } = useLocale();
  if (!activity || (activity.intolerances.length === 0 && activity.withNotes === 0)) return null;
  const rows = [
    ...activity.intolerances.map(({ id, label, n }) => ({
      id: String(id),
      label: dietLabel(label, language),
      value: n,
    })),
    ...(activity.withNotes > 0
      ? [{ id: "notes", label: t("dietaryWithNotes"), value: activity.withNotes }]
      : []),
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton
          variant="ghost"
          label={`${t("rsvpTabDietary")}, ${activity.name}`}
          title={t("rsvpTabDietary")}
          className="-mb-1.5"
        >
          <ForkKnifeIcon aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t("rsvpTabDietary")}
        className="w-64 space-y-2 p-4 text-sm"
      >
        <h3 className="font-medium">{t("rsvpDietaryAttending", { count: activity.attending })}</h3>
        <FigureList size="sm" items={rows} />
      </PopoverContent>
    </Popover>
  );
}
