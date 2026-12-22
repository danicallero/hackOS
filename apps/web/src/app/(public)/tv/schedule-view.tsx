"use client";

import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { useMemo } from "react";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { agendaAt, DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import { TV_TONE } from "./tv-blocks";
import { TvEmpty, TvHeader, TvScreen } from "./tv-screen";

const TICK_MS = 20_000;
const RULE = "border-(--brand-ink)";
const FOCUS_TITLE = ["text-[5em]", "text-[3.8em]", "text-[3em]"] as const;

/** In portrait, so the list keeps the rest. */
const FOCUS_HEIGHT = ["h-[34%]", "h-[46%]", "h-[58%]"] as const;

/** Smaller when several activities share the block or the title would not fit in two lines. */
function focusTitleSize(title: string, together: number): string {
  const byLength = title.length <= 32 ? 0 : title.length <= 46 ? 1 : 2;
  return FOCUS_TITLE[Math.max(byLength, Math.min(together, FOCUS_TITLE.length) - 1)] ?? "";
}

function useScheduleTimes(timezone: string) {
  const { language } = useLocale();
  return useMemo(() => {
    const time = new Intl.DateTimeFormat(language, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    });
    const weekday = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: timezone });
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone });
    return {
      time: (iso: string) => time.format(new Date(iso)),
      /** Null today: only another day needs naming. */
      otherDay: (iso: string, now: number) =>
        date.format(new Date(iso)) === date.format(now) ? null : weekday.format(new Date(iso)),
    };
  }, [language, timezone]);
}

type Times = ReturnType<typeof useScheduleTimes>;

function FocusItem({
  item,
  now,
  running,
  together,
  times,
}: {
  item: PublicScheduleItem;
  now: number;
  running: boolean;
  /** Activities sharing the block. */
  together: number;
  times: Times;
}) {
  const start = Date.parse(item.startsAt);
  const end = Date.parse(item.endsAt);
  const day = times.otherDay(item.startsAt, now);
  return (
    <li
      className={cn(
        "flex min-h-0 flex-1 flex-col justify-center overflow-hidden border-t-[0.14em] px-[2em] first:border-t-0",
        together > 2 ? "gap-[0.2em] py-[0.2em]" : "gap-[0.8em] py-[1em]",
        RULE,
      )}
    >
      <p className="font-display text-[2.4em] leading-none font-bold tabular-nums">
        {day && <span className="mr-[0.4em] capitalize">{day}</span>}
        {times.time(item.startsAt)}
        {end > start && ` – ${times.time(item.endsAt)}`}
      </p>
      <h2
        className={cn(
          "font-display line-clamp-2 shrink-0 leading-[1.15] font-bold text-balance",
          focusTitleSize(item.title, together),
        )}
      >
        {item.title}
      </h2>
      {item.location && (
        <p className="text-[2.2em] leading-tight font-medium">
          <MarqueeText text={item.location} />
        </p>
      )}
      {running && end > start && (
        <div aria-hidden="true" className="mt-[0.6em] h-[0.7em] shrink-0 bg-(--brand-ink)/20">
          <div
            className="h-full bg-(--brand-red) transition-[width] duration-(--tv-motion-move) ease-(--tv-ease-in-out)"
            style={{ width: `${Math.min(100, ((now - start) / (end - start)) * 100)}%` }}
          />
        </div>
      )}
    </li>
  );
}

/** H42: what is on now fills one block; the rest of the programme fills the other. */
export function ScheduleView({
  schedule,
  event,
  announcement,
}: {
  schedule: PublicScheduleItem[];
  event: PublicEvent;
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const now = useNow(TICK_MS);
  const times = useScheduleTimes(event.timezone);
  const { focus, running, later } = useMemo(() => agendaAt(schedule, now), [schedule, now]);
  return (
    <TvScreen announcement={announcement}>
      {({ portrait }) => (
        <>
          <TvHeader title={t("schedule")} icon={CalendarDotsIcon} eventName={event.name}>
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          {focus.length === 0 ? (
            <div className="flex min-h-0 flex-1 p-[1.5em]">
              <TvEmpty text={t(schedule.length > 0 ? "scheduleFinished" : "scheduleEmptyDesc")} />
            </div>
          ) : (
            <div className={cn("flex min-h-0 flex-1", portrait ? "flex-col" : "flex-row")}>
              <section
                className={cn(
                  TV_TONE.blue,
                  "flex min-h-0 min-w-0 flex-col",
                  RULE,
                  later.length === 0
                    ? "flex-1"
                    : portrait
                      ? cn("shrink-0 border-b-[0.14em]", FOCUS_HEIGHT[focus.length - 1])
                      : "w-[44%] shrink-0 border-r-[0.14em]",
                )}
              >
                <p
                  className={cn(
                    TV_TONE.ink,
                    "font-display shrink-0 px-[1.15em] py-[0.35em] text-[1.75em] font-bold",
                  )}
                >
                  {t(running ? "happeningNow" : "nextShort")}
                </p>
                <ul className="flex min-h-0 flex-1 flex-col">
                  {focus.map((item) => (
                    <FocusItem
                      key={item.id}
                      item={item}
                      now={now}
                      running={running}
                      together={focus.length}
                      times={times}
                    />
                  ))}
                </ul>
              </section>
              {later.length > 0 && (
                <section className={cn(TV_TONE.cream, "min-h-0 min-w-0 flex-1")}>
                  {/* Only whole rows: the ones that do not fit collapse to nothing. */}
                  <ol className="grid h-full auto-rows-[0] grid-rows-[repeat(auto-fit,minmax(6.4em,1fr))] overflow-hidden">
                    {later.map((item) => {
                      const day = times.otherDay(item.startsAt, now);
                      return (
                        <li key={item.id} className="min-h-0 overflow-hidden">
                          <div
                            className={cn(
                              "flex h-full items-center gap-[2em] border-b-[0.14em] px-[2em]",
                              RULE,
                            )}
                          >
                            <time
                              dateTime={item.startsAt}
                              className="flex w-[9em] shrink-0 flex-col gap-[0.3em] leading-none"
                            >
                              <span className="font-display text-[3em] font-bold tabular-nums">
                                {times.time(item.startsAt)}
                              </span>
                              {day && (
                                <span className="text-[1.4em] font-semibold capitalize">{day}</span>
                              )}
                            </time>
                            <div className="min-w-0 flex-1">
                              <h3 className="font-display text-[2.6em] leading-[1.15] font-bold">
                                <MarqueeText text={item.title} />
                              </h3>
                              {item.location && (
                                <p className="text-[1.6em] leading-tight">
                                  <MarqueeText text={item.location} />
                                </p>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </TvScreen>
  );
}
