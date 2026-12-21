"use client";

import type { TvPulse } from "@hackos/shared/tv-pulse";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";
import { MarqueeText } from "./marquee-text";

/**
 * Brand blocks shared by the venue screens (H41, H42): flat edition colors with
 * a heavy outline, Arvo for figures and headings. The colors are fixed brand
 * values, not theme tokens: a wall reads as the event in light and dark alike.
 */
export type TvTone = "ink" | "yellow" | "red" | "blue" | "cream";

export const TV_TONE: Record<TvTone, string> = {
  ink: "bg-(--brand-ink) text-(--brand-cream)",
  yellow: "bg-(--brand-yellow) text-(--brand-ink)",
  red: "bg-(--brand-red) text-(--brand-cream)",
  blue: "bg-(--brand-blue) text-(--brand-ink)",
  cream: "bg-(--brand-cream) text-(--brand-ink)",
};

/** Heavy outline every block shares, so adjacent blocks read as one mosaic. */
export const TV_OUTLINE = "border-[0.14em] border-(--brand-ink)";

const PULSE_REFRESH_MS = 15_000;

/**
 * The public activity pulse. Keeps the last good snapshot when a poll fails:
 * an unattended wall never blanks because of one dropped request.
 */
export function useTvPulse(invalidation = 0): TvPulse | null {
  const [pulse, setPulse] = useState<TvPulse | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a bumped counter is the refetch trigger.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<TvPulse>("/api/tv/pulse", { credentials: "omit" })
        .then((next) => !cancelled && setPulse(next))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, PULSE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [invalidation]);
  return pulse;
}

/** Heading in the display face, the label every block opens with. */
export function TvLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn("text-[1.2em] font-semibold tracking-[0.12em] uppercase opacity-90", className)}
    >
      {children}
    </p>
  );
}

/**
 * A flat colour block. It draws no outline of its own: a boundary between two
 * neighbours is drawn once, by the parent's divider, never twice.
 */
export function TvBlock({
  tone = "cream",
  className,
  stagger,
  children,
}: {
  tone?: TvTone;
  className?: string;
  /** Position in the entrance sequence of a view; blocks without one just arrive with the view. */
  stagger?: number;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(TV_TONE[tone], "min-w-0", className)}
      data-stagger={stagger === undefined ? undefined : ""}
      style={stagger === undefined ? undefined : ({ "--i": stagger } as React.CSSProperties)}
    >
      {children}
    </section>
  );
}

/** The single divider weight every screen uses. */
export const TV_RULE = "border-(--brand-ink)";

/** Thousands grouped for a wall: 12400 → 12.4k, so the figure stays one glance wide. */
/** A Phosphor mark standing in for a word, with the word kept for screen readers. */
export function TvMarkIcon({ icon: Icon, label }: { icon: PhosphorIcon; label: string }) {
  return (
    <>
      <Icon className="size-[2.2em]" weight="bold" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  );
}

export function compactNumber(value: number): string {
  if (value >= 10_000) return `${Math.round(value / 100) / 10}k`;
  return String(value);
}

type PulseKey = "commits" | "pullRequests" | "merged" | "projects";

/**
 * Decorative line of one real per-slot series, in the tile's own text colour so
 * it reads on every tone while staying behind the figure.
 */
export function MiniLine({
  series,
  className,
  strong,
}: {
  series: number[];
  className?: string;
  strong?: boolean;
}) {
  if (series.length === 0) return null;
  const max = Math.max(1, ...series);
  const step = 100 / Math.max(1, series.length - 1);
  const coords = series.map((value, index) => [index * step, 46 - (value / max) * 42] as const);
  // Horizontal-tangent cubic segments: a rounded line that never overshoots the data.
  const line = coords
    .map(([x, y], index) => {
      const previous = coords[index - 1];
      if (!previous) return `M${x},${y}`;
      const mid = (previous[0] + x) / 2;
      return `C${mid},${previous[1]} ${mid},${y} ${x},${y}`;
    })
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 50"
      preserveAspectRatio="none"
      className={cn("text-current", className)}
      aria-hidden="true"
    >
      <path d={`${line} L100,50 L0,50 Z`} fill="currentColor" fillOpacity={strong ? 0.28 : 0.14} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeOpacity={strong ? 1 : 0.5}
        strokeWidth="3.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function KpiTile({
  tone,
  label,
  value,
  series,
  className,
  stagger,
}: {
  tone: TvTone;
  stagger?: number;
  label: string;
  value: number;
  series: number[];
  className?: string;
}) {
  return (
    <TvBlock
      tone={tone}
      stagger={stagger}
      className={cn(
        "relative flex min-h-[11em] flex-col overflow-hidden px-[1.5em] py-[1em]",
        className,
      )}
    >
      <MiniLine series={series} className="absolute inset-x-0 bottom-0 h-[85%] w-full" />
      <TvLabel className="relative text-[1.1em] tracking-[0.06em] whitespace-nowrap opacity-100">
        {label}
      </TvLabel>
      <CountUp
        value={value}
        format={compactNumber}
        className="font-display relative text-[4.5em] leading-[1.05] font-bold"
      />
    </TvBlock>
  );
}

export const seriesOf = (buckets: TvPulse["buckets"], key: PulseKey) =>
  buckets.map((bucket) => bucket[key]);

/**
 * Cumulative area over time with the current bucket marked. `now` is the
 * fraction of the window already gone, so the line stops where the event is.
 */
export function PulseChart({
  buckets,
  className,
}: {
  buckets: TvPulse["buckets"];
  className?: string;
}) {
  const totals = buckets.map((bucket) => bucket.commits + bucket.pullRequests);
  const max = Math.max(1, ...totals);
  const width = 100;
  const barWidth = width / Math.max(1, buckets.length);
  const lastActive = totals.reduce((last, value, index) => (value > 0 ? index : last), -1);
  return (
    <svg
      viewBox={`0 0 ${width} 40`}
      preserveAspectRatio="none"
      className={cn("h-full w-full", className)}
      aria-hidden="true"
    >
      {[10, 20, 30].map((y) => (
        <line
          key={y}
          x1="0"
          x2={width}
          y1={y}
          y2={y}
          stroke="currentColor"
          strokeOpacity="0.15"
          strokeWidth="1"
          strokeDasharray="1.5 2"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {totals.map((value, index) => {
        const height = (value / max) * 40;
        return (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: buckets are fixed positional slots.
            key={index}
            x={index * barWidth + barWidth * 0.12}
            y={40 - height}
            width={barWidth * 0.76}
            height={height}
            className={index === lastActive ? "fill-(--brand-red)" : "fill-(--brand-ink)"}
            fillOpacity={index === lastActive ? 1 : 0.85}
          />
        );
      })}
    </svg>
  );
}

export interface GithubRow {
  name: string;
  commits: number;
  pullRequests: number;
  merged: number;
}
export interface GithubProject extends GithubRow {
  /** Commits per hour for the last 12 hours, oldest first. */
  series: number[];
  /** Commits in the last hour minus the hour before. */
  delta: number;
}
export interface GithubChallenge {
  id: number;
  title: string;
  projects: number;
  commits: number;
  pullRequests: number;
  series: number[];
  delta: number;
}
export interface GithubActivity {
  challenges: GithubChallenge[];
  projects: GithubProject[];
  people: GithubRow[];
}

/** The public commit and PR ranking; keeps the last good one when a poll fails. */
export function useTvGithub(invalidation = 0): GithubActivity | null {
  const [data, setData] = useState<GithubActivity | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a bumped counter is the refetch trigger.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<GithubActivity>("/api/tv/github", { credentials: "omit" })
        .then((next) => !cancelled && setData(next))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, PULSE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [invalidation]);
  return data;
}

/** Projects ranked by commits: rank, name, a bar against the leader, the count. */
export function ProjectRanking({ rows, limit }: { rows: GithubRow[]; limit: number }) {
  const shown = rows.slice(0, limit);
  const max = Math.max(1, ...shown.map((row) => row.commits));
  return (
    <ol className="flex h-full min-h-0 flex-col">
      {shown.map((row, index) => (
        <li
          key={row.name}
          className="border-(--brand-ink)/20 flex min-h-0 flex-1 flex-col justify-center gap-[0.35em] border-b px-[1.5em] last:border-b-0"
        >
          <div className="flex items-baseline gap-[0.8em]">
            <span className="font-display w-[1em] text-[1.75em] font-bold">{index + 1}</span>
            <span className="min-w-0 flex-1 text-[1.75em] font-semibold">
              <MarqueeText text={row.name} />
            </span>
            <CountUp value={row.commits} className="font-display text-[1.9em] font-bold" />
          </div>
          <div className="h-[0.5em] bg-(--brand-ink)/10">
            <div
              className={cn("h-full", index === 0 ? "bg-(--brand-red)" : "bg-(--brand-ink)")}
              style={{ width: `${(row.commits / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

const axisFormat = (language: string, timezone?: string) =>
  new Intl.DateTimeFormat(language, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  });

/** Activity per time slot: the bars, the two ends of the time axis and what a bar counts. */
export function PulseBlock({
  buckets,
  title,
  legend,
  language,
  timezone,
}: {
  buckets: TvPulse["buckets"];
  title: string;
  legend: string;
  language: string;
  timezone?: string;
}) {
  const format = axisFormat(language, timezone);
  const first = buckets[0];
  const last = buckets[buckets.length - 1];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-baseline justify-between gap-[1em] border-b-[0.14em] border-(--brand-ink) px-[1.5em] py-[0.7em]">
        <h2 className="font-display text-[1.75em] font-bold">{title}</h2>
        <p className="text-[1.1em] font-semibold tracking-[0.04em] whitespace-nowrap uppercase">
          {legend}
        </p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-[0.6em] p-[1.5em]">
        <div className="min-h-0 flex-1">
          <PulseChart buckets={buckets} />
        </div>
        {first && last && (
          <div className="flex justify-between text-[1.2em] tabular-nums">
            <time dateTime={first.startsAt}>{format.format(new Date(first.startsAt))}</time>
            <time dateTime={last.startsAt}>{format.format(new Date(last.startsAt))}</time>
          </div>
        )}
      </div>
    </div>
  );
}
