"use client";

import { scheduleTypeMeta } from "@hackos/shared/display-labels";
import { CalendarPlusIcon } from "@phosphor-icons/react/dist/csr/CalendarPlus";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { Dot } from "@/components/common/dot";
import { Markdown } from "@/components/common/markdown";
import { PageSection } from "@/components/common/page-section";
import { ScheduleLinksDetail } from "@/components/public/schedule-links";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { calendarFile } from "@/lib/calendar-file";
import { saveBlob } from "@/lib/download";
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
      <Dot tone="danger" className="size-2 animate-pulse motion-reduce:animate-none" />
      <span className="font-semibold text-destructive">{t("live")}</span>
      <span className="text-muted-foreground tabular-nums">
        {t("scheduleEndsInLabel")} {remaining(ends - now)}
      </span>
    </p>
  );
}

function download(item: PublicScheduleItem) {
  saveBlob(new Blob([calendarFile(item)], { type: "text/calendar" }), `activity-${item.id}.ics`);
}

/** H45, H48 */
export function ActivityDetail({
  item,
  showResponsible,
}: {
  item: PublicScheduleItem;
  /** The API only sends staff fields to viewers entitled to them. */
  showResponsible: boolean;
}) {
  const { t } = useLocale();
  const owners = (item.owners ?? [])
    .map((owner) => owner.freeTextName || [owner.name, owner.surname].filter(Boolean).join(" "))
    .filter(Boolean)
    .join(", ");
  return (
    <div className="space-y-(--space-within-section) text-sm">
      <div className="space-y-2">
        <ActivityStatus item={item} />
        {scheduleTypeMeta(item.type, t) && (
          <p className="text-muted-foreground">{scheduleTypeMeta(item.type, t)}</p>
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
