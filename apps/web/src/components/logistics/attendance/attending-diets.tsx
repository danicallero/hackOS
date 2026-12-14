"use client";

import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { Button } from "@/components/ui/button";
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
      key: String(id),
      label: dietLabel(label, language),
      n,
    })),
    ...(activity.withNotes > 0
      ? [{ key: "notes", label: t("dietaryWithNotes"), n: activity.withNotes }]
      : []),
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 px-2 has-[>svg:first-child]:pl-2"
        >
          <ForkKnifeIcon aria-hidden="true" />
          {t("rsvpTabDietary")}
          <span className="sr-only">, {activity.name}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 space-y-2 p-4 text-sm">
        <h3 className="font-medium">{t("rsvpDietaryAttending", { count: activity.attending })}</h3>
        <dl className="space-y-1">
          {rows.map(({ key, label, n }) => (
            <div key={key} className="flex items-baseline justify-between gap-4">
              <dt className="min-w-0 wrap-anywhere">{label}</dt>
              <dd className="font-medium tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
