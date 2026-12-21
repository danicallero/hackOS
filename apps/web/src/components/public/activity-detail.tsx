"use client";

import { activityKindLabelKey, toActivityKind } from "@hackos/shared/activity-kinds";
import { CalendarPlusIcon } from "@phosphor-icons/react/dist/csr/CalendarPlus";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { Markdown } from "@/components/common/markdown";
import { PageSection } from "@/components/common/page-section";
import { ScheduleLinksDetail } from "@/components/public/schedule-links";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { calendarFile } from "@/lib/calendar-file";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";

/** Rounded up: a countdown with seconds left reads "1 min", never "0 min". */
function remaining(milliseconds: number): string {
  const minutes = Math.ceil(milliseconds / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return hours ? `${days} d ${hours} h` : `${days} d`;
  if (hours) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${minutes} min`;
}

/** H45: the countdown before an activity, or that it is on and how long it has left. */
function ActivityStatus({ item }: { item: PublicScheduleItem }) {
  const { t } = useLocale();
  const now = useNow(30_000);
  const starts = Date.parse(item.startsAt);
  const ends = Date.parse(item.endsAt);
  if (now >= ends) return null;
  if (now < starts)
    return (
      <p className="font-semibold text-warning tabular-nums">
        {t("scheduleStartsInLabel")} {remaining(starts - now)}
      </p>
    );
  return (
    <p className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
      />
      <span className="font-semibold text-destructive">{t("live")}</span>
      <span className="text-muted-foreground tabular-nums">
        {t("scheduleEndsInLabel")} {remaining(ends - now)}
      </span>
    </p>
  );
}

function download(item: PublicScheduleItem) {
  const url = URL.createObjectURL(new Blob([calendarFile(item)], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `activity-${item.id}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

/** H45, H48: what an activity's panel says, flat, under its title and time. */
export function ActivityDetail({
  item,
  showResponsible,
}: {
  item: PublicScheduleItem;
  /** The API only sends staff fields to viewers entitled to them. */
  showResponsible: boolean;
}) {
  const { t } = useLocale();
  const kind = toActivityKind(item.type);
  const owners = (item.owners ?? [])
    .map((owner) => owner.freeTextName || [owner.name, owner.surname].filter(Boolean).join(" "))
    .filter(Boolean)
    .join(", ");
  return (
    <div className="space-y-(--page-section-gap) text-sm">
      <div className="space-y-2">
        <ActivityStatus item={item} />
        {item.type && (
          <p className="text-muted-foreground capitalize">
            {kind ? t(activityKindLabelKey(kind)) : item.type}
          </p>
        )}
        {item.location && (
          <p className="flex items-start gap-2 text-pretty text-muted-foreground">
            <MapPinIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {item.location}
          </p>
        )}
      </div>
      {Date.parse(item.endsAt) > Date.now() && (
        <Button type="button" variant="outline" onClick={() => download(item)}>
          <CalendarPlusIcon aria-hidden="true" />
          {t("scheduleAddToCalendar")}
        </Button>
      )}
      {item.description && <Markdown>{item.description}</Markdown>}
      <ScheduleLinksDetail item={item} />
      {showResponsible && owners && (
        <PageSection title={t("ownersLabel")}>
          <p className="text-pretty">{owners}</p>
        </PageSection>
      )}
      {showResponsible && item.contactNote && (
        <PageSection title={t("contactNoteLabel")}>
          <p className="whitespace-pre-wrap text-pretty">{item.contactNote}</p>
        </PageSection>
      )}
      {showResponsible && item.notes && (
        <PageSection title={t("internalNotesLabel")}>
          <p className="whitespace-pre-wrap text-pretty">{item.notes}</p>
        </PageSection>
      )}
    </div>
  );
}
