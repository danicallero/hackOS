"use client";

import { toActivityKind } from "@hackos/shared/activity-kinds";
import { instantToWallClock } from "@hackos/shared/event-time";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { ScheduleAgendaRow } from "@/components/public/schedule-agenda-row";
import { currentAndNext } from "@/components/public/schedule-now";
import { PUBLIC_REFRESH_JITTER_MS } from "@/hooks/refresh-jitter";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useNow } from "@/hooks/use-now";
import { apiErrorText } from "@/lib/api-error-text";
import { eventDateFormat } from "@/lib/datetime";
import { getEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { cn } from "@/lib/utils";

/** H47: the viewer's own program feed, kept live for Home. */
export function useViewerSchedule() {
  return useLiveQuery(
    logisticsApi.viewerSchedule,
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["viewer-schedule"], jitterMs: PUBLIC_REFRESH_JITTER_MS },
  );
}

function ScheduleRows({ items, live = false }: { items: PublicScheduleItem[]; live?: boolean }) {
  const { language } = useLocale();
  const clock = eventDateFormat(language, "clock");
  return (
    <ul className="-mx-3">
      {items.map((item, index) => (
        <li key={item.id}>
          <ScheduleAgendaRow
            item={{ ...item, ...resolveScheduleText(item, language) }}
            kind={toActivityKind(item.type) ?? "activity"}
            start={clock.format(new Date(item.startsAt))}
            end={clock.format(new Date(item.endsAt))}
            live={live}
            past={false}
            first={index === 0}
            last={index === items.length - 1}
            href={`/timetable?activity=${item.id}`}
          />
        </li>
      ))}
    </ul>
  );
}

/** H47: what is happening now and what comes next, with the program's own rows. */
export function ScheduleNowSection({
  schedule,
}: {
  schedule: ReturnType<typeof useViewerSchedule>;
}) {
  const { t, language } = useLocale();
  const now = useNow(30_000);
  if (schedule.error && !schedule.data)
    return (
      <ContextualError
        message={apiErrorText(schedule.error, t, t("couldNotLoadSchedule"))}
        onRetry={() => schedule.refetch()}
      />
    );
  const { live, next } = currentAndNext(schedule.data?.items ?? [], now);
  if (live.length === 0 && next.length === 0) return null;
  const zone = getEventTimeZone();
  const day = (instant: string) => instantToWallClock(instant, zone).slice(0, 10);
  const nextDay =
    next.length > 0 && day(next[0].startsAt) !== day(new Date(now).toISOString())
      ? eventDateFormat(language, "weekdayDayMonthLong").format(new Date(next[0].startsAt))
      : null;
  return (
    <div
      className={cn(
        "grid items-start gap-(--page-section-gap)",
        live.length > 0 && next.length > 0 && "lg:grid-cols-2",
      )}
    >
      {live.length > 0 && (
        <PageSection prominent title={t("scheduleNow")}>
          <ScheduleRows items={live} live />
        </PageSection>
      )}
      {next.length > 0 && (
        <PageSection
          prominent
          title={t("homeLater")}
          action={nextDay && <span className="type-meta text-muted-foreground">{nextDay}</span>}
        >
          <ScheduleRows items={next} />
        </PageSection>
      )}
    </div>
  );
}
