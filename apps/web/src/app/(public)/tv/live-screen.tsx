"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  PublicAnnouncement,
  PublicEvent,
  PublicSponsor,
} from "@/components/public/public-types";
import { EventPhaseDisplay, EventTimer, useEventPhase } from "@/components/public/timer";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  type LiveScreenConfig,
  resolveTimer,
  SCHEDULE_ROW_MAX_EM,
  SCHEDULE_ROW_MIN_EM,
  scheduleRows,
  type TvVenueConfig,
  upcomingWindow,
} from "@/lib/tv";
import { cn } from "@/lib/utils";
import { ConnectionsCanvas, useTvConnections } from "./connections-view";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
import { SponsorInkMark } from "./sponsor-mark";
import {
  KpiTile,
  ProjectRanking,
  PulseBlock,
  seriesOf,
  TV_TONE,
  TvBlock,
  TvLabel,
  useTvGithub,
  useTvPulse,
} from "./tv-blocks";
import { TvHeader, TvHeaderCountdown, TvScreen } from "./tv-screen";
import { ViewTransition } from "./view-transition";
import { WifiQr } from "./wifi-qr";

export { EmbeddedAnnouncement };

/** H42 */

const SCHEDULE_TICK_MS = 20_000;

export function ScheduleBlock({
  schedule,
  visible,
  timezone,
  grow,
  large = false,
  fill = false,
  showHeading = true,
}: {
  schedule: PublicScheduleItem[];
  visible: number;
  timezone: string;
  grow: boolean;
  /** Read from further away than the live column. */
  large?: boolean;
  /** Adds rows past `visible` while there is room for them. */
  fill?: boolean;
  /** The top bar already names a dedicated schedule screen. */
  showHeading?: boolean;
}) {
  const { language, t } = useLocale();
  const now = useNow(SCHEDULE_TICK_MS);

  // Equal computed row heights fill the block and keep the scroll offset exact without measuring
  // rows.
  const viewportRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ rows: visible, rowHeight: 0 });
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () => {
      const em = Number.parseFloat(getComputedStyle(element).fontSize) || 16;
      const next = scheduleRows(element.clientHeight / em, visible, fill);
      setLayout({ rows: next.rows, rowHeight: next.rowEm * em });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, fill]);
  const { rows, rowHeight } = layout;

  const { ordered, startIndex, firstUpcomingIndex } = useMemo(
    // Extra rows only add what comes later, never pull finished activities back in.
    () => upcomingWindow(schedule, now, Math.min(rows, visible)),
    [schedule, now, rows, visible],
  );

  const timeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: timezone,
      }),
    [language, timezone],
  );
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(language, { weekday: "short", timeZone: timezone }),
    [language, timezone],
  );

  return (
    <section className={cn("flex min-h-0 flex-col gap-[0.75em]", grow && "flex-1")}>
      {showHeading && <TvLabel className="shrink-0">{t("schedule")}</TvLabel>}
      {ordered.length === 0 ? (
        <p className="text-[1.5em] opacity-70">{t("scheduleEmptyDesc")}</p>
      ) : (
        <div
          ref={viewportRef}
          className={cn("min-h-0 overflow-hidden", grow && "flex-1")}
          style={grow ? undefined : { height: `${visible * SCHEDULE_ROW_MAX_EM}em` }}
        >
          <div
            className="overflow-hidden"
            style={rowHeight ? { height: rows * rowHeight } : undefined}
          >
            {/* Nobody can scroll a TV, so it scrolls itself to what has not finished. */}
            <ol
              className="transition-transform duration-(--motion-base) ease-(--ease-out)"
              style={{ transform: `translateY(-${startIndex * rowHeight}px)` }}
            >
              {ordered.map((item, index) => {
                const done = firstUpcomingIndex === -1 || index < firstUpcomingIndex;
                const isNext = index === firstUpcomingIndex;
                const startsAt = new Date(item.startsAt);
                const day = dayFormat.format(startsAt);
                return (
                  <li
                    key={item.id}
                    style={{ height: rowHeight || `${SCHEDULE_ROW_MIN_EM}em` }}
                    className={cn(
                      "border-(--brand-ink)/15 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[0.9em] border-b pr-[0.4em] pl-[0.9em] transition-opacity duration-(--motion-base)",
                      isNext && "shadow-[inset_0.4em_0_0_var(--brand-red)]",
                      done && "opacity-30",
                    )}
                  >
                    <time
                      dateTime={item.startsAt}
                      className={cn(
                        "flex flex-col items-start leading-none whitespace-nowrap tabular-nums",
                        large ? "w-[7.4em]" : "w-[4.6em]",
                      )}
                    >
                      <span
                        className={cn(
                          "font-display font-bold",
                          large ? "text-[2.4em]" : "text-[1.5em]",
                        )}
                      >
                        {timeFormat.format(startsAt)}
                      </span>
                      <span
                        className={cn(
                          "mt-[0.3em] tracking-[0.08em] uppercase opacity-70",
                          large ? "text-[1.1em]" : "text-[0.8em]",
                        )}
                      >
                        {day}
                      </span>
                    </time>
                    <div className="flex min-w-0 flex-col">
                      <span
                        className={cn(
                          "font-display min-w-0 leading-[1.15] font-bold",
                          large ? "text-[2.4em]" : "text-[1.4em]",
                        )}
                      >
                        <MarqueeText text={item.title} />
                      </span>
                      {item.location && (
                        <span
                          className={cn("opacity-70", large ? "text-[1.4em]" : "text-[0.95em]")}
                        >
                          <MarqueeText text={item.location} />
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}

/** Null when there is no window to measure. */
function hackingProgress(event: PublicEvent | null, now: number): number | null {
  const start = event?.hackingStartsAt ? Date.parse(event.hackingStartsAt) : null;
  const end = event?.hackingEndsAt ? Date.parse(event.hackingEndsAt) : null;
  if (start === null || end === null || end <= start) return null;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

const SEGMENTS = 24;

const SEGMENT_SIZE = "0.8em";

/** The red marker keeps moving so the wall shows time passing between jumps. */
function SegmentBar({ progress, label }: { progress: number; label: string }) {
  const current = Math.min(SEGMENTS - 1, Math.floor(progress * SEGMENTS));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(progress * 100)}
      className="relative flex shrink-0 justify-between px-[2em] pt-[0.75em] pb-[0.7em]"
    >
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional segments.
          key={index}
          className={cn(
            "size-[0.8em] shrink-0 transition-colors duration-(--tv-motion-update) ease-(--tv-ease-in-out)",
            index < current && "bg-(--brand-ink)",
            index > current && "bg-(--brand-ink)/45",
          )}
        />
      ))}
      <span
        className="pointer-events-none absolute bottom-[0.7em] block size-[0.8em] transition-[left] duration-(--tv-motion-move) ease-(--tv-ease-in-out)"
        style={{
          left: `calc(2em + (100% - 4em - ${SEGMENT_SIZE}) * ${current / (SEGMENTS - 1)})`,
        }}
      >
        <span
          key={current}
          className="block size-full bg-(--brand-red) motion-safe:animate-[tv-hop_900ms_ease-out]"
        />
      </span>
    </div>
  );
}

export function CountdownHeader({
  config,
  event,
}: {
  config: LiveScreenConfig;
  event: PublicEvent | null;
}) {
  const { t } = useLocale();
  const phase = useEventPhase(event);
  const resolved = resolveTimer(config, event);
  const now = useNow(30_000);
  const showProgress = config.timer.target === "auto" || config.timer.target === "hackingEndsAt";
  const progress =
    showProgress && phase.kind !== "hacking-starts-in" ? hackingProgress(event, now) : null;
  // Nothing left to count: a dead "--:--:--" would stay up for the rest of the event.
  if (resolved.kind === "phase" && phase.kind === "none") return null;
  const label =
    config.timer.label ??
    (resolved.kind === "fixed" || phase.kind === "none" || phase.kind === "hacking-remaining"
      ? t("timeRemaining")
      : phase.label);
  const digits = "block font-display text-[3em] leading-[1.1] font-bold";
  return (
    <TvHeaderCountdown>
      <div className="flex flex-1 items-end justify-between gap-[1.5em] px-[2em] pt-[0.6em] pb-0">
        <p className="font-display text-[1.5em] font-bold whitespace-nowrap">{label}</p>
        {resolved.kind === "fixed" ? (
          <EventTimer endsAt={resolved.endsAt} className={digits} fixedCells />
        ) : (
          <EventPhaseDisplay phase={phase} className={digits} labelClassName="sr-only" fixedCells />
        )}
      </div>
      {progress !== null && <SegmentBar progress={progress} label={t("hackingWindow")} />}
    </TvHeaderCountdown>
  );
}

/** In em so the speed scales with the wall. */
const TICKER_EM_PER_SECOND = 2.5;
const TICKER_ITEM_EM = 13;
/** Enough copies per half to cover a wide wall with few sponsors. */
const TICKER_MIN_ITEMS = 12;

export function SponsorStrip({
  sponsors,
  compact = false,
}: {
  sponsors: PublicSponsor[];
  compact?: boolean;
}) {
  const { t } = useLocale();
  if (sponsors.length === 0) return null;
  const repeats = Math.max(1, Math.ceil(TICKER_MIN_ITEMS / sponsors.length));
  const half = Array.from({ length: repeats }, (_, copy) => copy).flatMap((copy) =>
    sponsors.map((sponsor) => ({ sponsor, key: `${sponsor.enterpriseId}-${copy}` })),
  );
  const seconds = (half.length * TICKER_ITEM_EM) / TICKER_EM_PER_SECOND;
  const row = (suffix: string) =>
    half.map(({ sponsor, key }) => (
      <li
        key={`${key}-${suffix}`}
        aria-hidden={suffix === "b" ? true : undefined}
        className={cn("flex shrink-0", compact ? "h-[2.2em] w-[7em]" : "h-[3.2em] w-[10em]")}
      >
        <SponsorInkMark sponsor={sponsor} />
      </li>
    ));
  return (
    <div className={cn(TV_TONE.ink, "flex min-w-0 flex-1 items-stretch")}>
      <h2
        className={cn(
          TV_TONE.yellow,
          "font-display flex shrink-0 items-center px-[1.5em] text-[1.4em] font-bold",
        )}
      >
        {t("sponsors")}
      </h2>
      <div
        className={cn(
          "relative flex min-w-0 flex-1 items-center overflow-hidden",
          compact ? "py-[0.5em]" : "py-[0.9em]",
        )}
      >
        <ul
          className="flex w-max gap-[3em] px-[1.5em] motion-safe:animate-[tv-ticker_1s_linear_infinite]"
          style={{ animationDuration: `${seconds}s` }}
        >
          {row("a")}
          {row("b")}
        </ul>
      </div>
    </div>
  );
}

export function WifiBlock({
  venue,
  showPassword,
  showQr,
}: {
  venue: TvVenueConfig | null;
  showPassword: boolean;
  showQr: boolean;
}) {
  const wifi = venue?.wifi;
  if (!wifi) return null;
  return (
    <div
      className={cn(TV_TONE.ink, "flex shrink-0 items-stretch gap-[1.2em] px-[1.4em] py-[0.4em]")}
    >
      <div className="flex min-w-0 flex-col justify-between gap-[0.4em]">
        <p className="text-[1.3em] font-bold whitespace-nowrap">{wifi.ssid}</p>
        {showPassword && wifi.password && (
          <p className="font-mono text-[1.3em] font-bold whitespace-nowrap">{wifi.password}</p>
        )}
      </div>
      {showQr && <WifiQr wifi={wifi} size="4.2em" className="shrink-0 self-end p-[0.3em]" />}
    </div>
  );
}

const STAGE_MS = 14_000;

/** Views with no data are skipped. */
export function LiveStage({
  invalidation,
  pulse,
}: {
  invalidation: number;
  pulse: React.ReactNode;
}) {
  const { data } = useTvConnections(invalidation);
  const views = useMemo(() => {
    const list: Array<{ id: string; tone: "ink" | "cream"; body: React.ReactNode }> = [];
    if (data && data.nodes.length > 0)
      list.push({ id: "graph", tone: "ink", body: <ConnectionsCanvas data={data} /> });
    list.push({ id: "pulse", tone: "cream", body: pulse });
    return list;
  }, [data, pulse]);
  const slot = Math.floor(useNow(1000) / STAGE_MS);
  const view = views[slot % views.length];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewTransition viewKey={view.id}>
        <TvBlock tone={view.tone} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {view.body}
        </TvBlock>
      </ViewTransition>
      {views.length > 1 && <RotationProgress slot={slot} periodMs={STAGE_MS} />}
    </div>
  );
}

export function ScheduleColumn({
  schedule,
  visible,
  timezone,
  fill,
  stagger,
}: {
  schedule: PublicScheduleItem[];
  visible: number;
  timezone: string;
  fill?: boolean;
  stagger?: number;
}) {
  const { t } = useLocale();
  return (
    <>
      <TvBlock tone="ink" stagger={stagger} className="shrink-0 px-[1.5em] py-[0.7em]">
        <h2 className="font-display text-[1.75em] font-bold">{t("schedule")}</h2>
      </TvBlock>
      <TvBlock tone="cream" className="flex min-h-0 flex-[1.3] flex-col px-[1.5em] py-[0.5em]">
        <ScheduleBlock
          schedule={schedule}
          visible={visible}
          timezone={timezone}
          grow
          fill={fill}
          showHeading={false}
        />
      </TvBlock>
    </>
  );
}

export function LiveScreen({
  config,
  event,
  schedule,
  sponsors,
  venue,
  announcement,
  invalidation = 0,
  fill = false,
}: {
  config: LiveScreenConfig;
  event: PublicEvent;
  schedule: PublicScheduleItem[];
  sponsors: PublicSponsor[];
  venue: TvVenueConfig | null;
  announcement?: PublicAnnouncement;
  /** Bumped by the public TV stream. */
  invalidation?: number;
  fill?: boolean;
}) {
  const { t, language } = useLocale();
  const pulse = useTvPulse(invalidation);
  const github = useTvGithub(invalidation);
  const showWifi = config.wifi.show && Boolean(venue?.wifi);
  const buckets = pulse?.buckets ?? [];
  const totals = pulse?.totals ?? { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 };
  const rule = "border-(--brand-ink)";
  const cell = "border-r-[0.14em] border-(--brand-ink)";
  return (
    <TvScreen fill={fill}>
      {({ portrait }) => (
        <>
          <TvHeader eventName={event.name}>
            {config.timer.show && <CountdownHeader config={config} event={event} />}
          </TvHeader>
          <div className={cn("flex min-h-0 flex-1", portrait ? "flex-col" : "flex-row")}>
            <div className="flex min-h-0 min-w-0 flex-[3] flex-col">
              <div
                className={cn(
                  "grid shrink-0 border-b-[0.14em]",
                  rule,
                  portrait ? "grid-cols-2" : "grid-cols-4",
                )}
              >
                <KpiTile
                  tone="blue"
                  stagger={0}
                  label={t("githubCommits")}
                  value={totals.commits}
                  series={seriesOf(buckets, "commits")}
                  className={cell}
                />
                <KpiTile
                  tone="red"
                  stagger={1}
                  label={t("githubPullRequests")}
                  value={totals.pullRequests}
                  series={seriesOf(buckets, "pullRequests")}
                  className={cell}
                />
                <KpiTile
                  tone="ink"
                  stagger={2}
                  label={t("tvMergedPullRequests")}
                  value={totals.merged}
                  series={seriesOf(buckets, "merged")}
                  className={cell}
                />
                <KpiTile
                  tone="cream"
                  stagger={3}
                  label={t("tvActiveTeams")}
                  value={totals.activeTeams}
                  series={seriesOf(buckets, "projects")}
                />
              </div>
              <LiveStage
                invalidation={invalidation}
                pulse={
                  <PulseBlock
                    buckets={buckets}
                    title={t("tvPulseTitle")}
                    legend={t("tvPulseLegend")}
                    language={language}
                    timezone={event.timezone}
                  />
                }
              />
            </div>
            <aside
              className={cn(
                "flex min-h-0 flex-col",
                portrait ? "flex-1 border-t-[0.14em]" : "w-[32%] shrink-0 border-l-[0.14em]",
                rule,
              )}
            >
              <TvBlock tone="ink" stagger={4} className="shrink-0 px-[1.5em] py-[0.7em]">
                <h2 className="font-display text-[1.75em] font-bold">{t("tvTopProjects")}</h2>
              </TvBlock>
              <TvBlock
                tone="cream"
                stagger={5}
                className={cn("min-h-0 flex-1 border-b-[0.14em]", rule)}
              >
                {github && github.projects.length > 0 ? (
                  <ProjectRanking rows={github.projects} limit={3} />
                ) : (
                  <p className="p-[1.5em] text-[1.4em]">{t("githubNoActivity")}</p>
                )}
              </TvBlock>
              {config.schedule.show && (
                <ScheduleColumn
                  schedule={schedule}
                  visible={config.schedule.upcoming}
                  timezone={event.timezone}
                  stagger={6}
                />
              )}
              {announcement && <EmbeddedAnnouncement announcement={announcement} compact />}
            </aside>
          </div>
          {(config.sponsors.show || showWifi) && (
            <footer className={cn("flex shrink-0 items-stretch border-t-[0.14em]", rule)}>
              {config.sponsors.show && <SponsorStrip sponsors={sponsors} />}
              {showWifi && (
                <WifiBlock
                  venue={venue}
                  showPassword={config.wifi.showPassword}
                  showQr={config.wifi.showQr}
                />
              )}
            </footer>
          )}
        </>
      )}
    </TvScreen>
  );
}
