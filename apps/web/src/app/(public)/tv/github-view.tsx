"use client";

import type { TvPulse } from "@hackos/shared/tv-pulse";
import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { useMemo } from "react";
import { FixedDigits } from "@/components/common/fixed-digits";
import type { PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import {
  type GithubChallenge,
  type GithubProject,
  type GithubRow,
  MiniLine,
  TV_TONE,
  TvBlock,
  useTvGithub,
  useTvPulse,
} from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";

const BOARD_MIN_ROWS = 4;
const MAX_ROW_EM = "9em";
const VIEW_SECONDS = 14;
const HOURS = 12;
const MOVERS = 3;
const TAPE_EM_PER_SECOND = 3;
const TAPE_ITEM_EM = 16;
const TAPE_MIN_ITEMS = 10;
const RULE = "border-(--brand-ink)";
/** One grid for the labels and every row, so each figure sits under its label. */
const BOARD_COLUMNS = "grid-cols-[3em_minmax(0,1fr)_10em_7em_6em_7em]";
const BOARD_ROW = cn("grid items-center gap-x-[1.2em] px-[1.5em]", BOARD_COLUMNS);
const LABEL = "text-[1.4em] font-semibold tracking-[0.08em] whitespace-nowrap uppercase";

type ViewId = "projects" | "positions" | "challenges" | "index" | "people";

interface TickerRow extends GithubRow {
  key: string;
  series: number[];
  delta: number;
}

interface BoardData {
  projects: GithubProject[];
  people: GithubRow[];
  challenges: GithubChallenge[];
}

/** Competition ranking: tied rows share a rank, so equal counts never imply an order. */
function ranked<T extends GithubRow>(rows: T[]): { row: T; rank: number }[] {
  return rows.map((row) => ({
    row,
    rank: 1 + rows.filter((other) => other.commits > row.commits).length,
  }));
}

/**
 * Direction is the only thing colour says on this board: yellow up, red down,
 * a quiet "=" for flat. Everything else is ink on cream.
 */
function Chip({ delta, className }: { delta: number; className?: string }) {
  if (delta === 0)
    return (
      <span
        className={cn("font-display justify-self-end font-bold text-(--brand-ink)/60", className)}
      >
        0
      </span>
    );
  const up = delta > 0;
  return (
    <span
      className={cn(
        "font-display inline-flex items-center gap-[0.3em] justify-self-end px-[0.35em] font-bold",
        up
          ? "bg-(--brand-yellow) text-(--brand-ink) ring-[0.08em] ring-inset ring-(--brand-ink)"
          : "bg-(--brand-red) text-(--brand-cream)",
        className,
      )}
    >
      <svg viewBox="0 0 10 8" className="h-[0.6em] w-[0.75em]" aria-hidden="true">
        <polygon points={up ? "5,0 10,8 0,8" : "0,0 10,0 5,8"} fill="currentColor" />
      </svg>
      <FixedDigits text={String(Math.abs(delta))} />
    </span>
  );
}

/** Quiet header strip: the view title over a progress line that runs for the view's 14 s. */
function BoardHeader({ title, labels }: { title: string; labels?: string[] }) {
  return (
    <div className={cn(TV_TONE.blue, "shrink-0 border-b-[0.14em]", RULE)}>
      <div className={cn(BOARD_ROW, "py-[0.7em]")}>
        <h2 className="font-display col-span-2 text-[2em] font-bold">{title}</h2>
        {labels?.map((label, index) => (
          <p
            key={label}
            className={cn(LABEL, index === 0 ? "justify-self-center" : "justify-self-end")}
          >
            {label}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Always-on strip above the tape: it fills left to right over each view's turn, then starts again. */
function ViewProgress({ slot, now }: { slot: number; now: number }) {
  return (
    <div className="h-[0.35em] shrink-0 bg-(--brand-ink)/10" aria-hidden="true">
      <div
        key={slot}
        className="h-full bg-(--brand-ink)/60 motion-safe:animate-[tv-progress_linear_both]"
        style={{
          animationDuration: `${VIEW_SECONDS}s`,
          animationDelay: `-${now % (VIEW_SECONDS * 1000)}ms`,
        }}
      />
    </div>
  );
}

function rowEnter(index: number) {
  return {
    className: "motion-safe:animate-[tv-row-in_320ms_var(--tv-ease-in-out)_both]",
    style: { animationDelay: `${index * 45}ms` },
  };
}

function TickerBoard({ title, rows }: { title: string; rows: TickerRow[] }) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, 7));
  // A tie at the top has no single leader to highlight.
  const leader = shown[1]?.rank === 1 ? -1 : 0;
  return (
    <>
      <BoardHeader title={title} labels={["12 h", t("githubCommits"), "PRs", "1 h"]} />
      <ol
        className="grid min-h-0 flex-1 content-start"
        style={{
          gridTemplateRows: `repeat(${Math.max(BOARD_MIN_ROWS, shown.length)}, minmax(0, ${MAX_ROW_EM}))`,
        }}
      >
        {shown.map(({ row, rank }, index) => {
          const lead = leader === index;
          const enter = rowEnter(index);
          return (
            <li
              key={row.key}
              style={enter.style}
              className={cn(
                BOARD_ROW,
                "border-b border-(--brand-ink)/15",
                enter.className,
                lead && "bg-(--brand-yellow)",
              )}
            >
              <span
                className={cn(
                  "font-display w-[1.5em] text-center text-[2.2em] font-bold",
                  lead && "bg-(--brand-ink) text-(--brand-yellow)",
                )}
              >
                {rank}
              </span>
              <span className="font-display min-w-0 text-[2.6em] font-bold">
                <MarqueeText text={row.name} />
              </span>
              <MiniLine
                strong
                series={row.series}
                className="h-[3.4em] w-full text-(--brand-ink)"
              />
              <FixedDigits
                text={String(row.commits)}
                className="font-display justify-self-end text-[3.2em] font-bold"
              />
              <FixedDigits
                text={String(row.pullRequests)}
                className="font-display justify-self-end text-[2.2em] font-bold"
              />
              <Chip
                delta={row.delta}
                className={cn("text-[1.9em]", lead && row.delta > 0 && "bg-(--brand-cream)")}
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Rank of each project at every hour of the trend, from what the ranking already sends. */
function rankHistory(projects: GithubProject[]) {
  const totals = projects.map((project) =>
    Array.from(
      { length: HOURS },
      (_, hour) =>
        project.commits - project.series.slice(hour + 1).reduce((sum, value) => sum + value, 0),
    ),
  );
  return projects.map((project, index) => ({
    project,
    ranks: Array.from({ length: HOURS }, (_, hour) => {
      const mine = totals[index]?.[hour] ?? 0;
      return (
        1 +
        totals.filter((other, otherIndex) => {
          const theirs = other[hour] ?? 0;
          return otherIndex !== index && (theirs > mine || (theirs === mine && otherIndex < index));
        }).length
      );
    }),
  }));
}

function PositionsBoard({ projects }: { projects: GithubProject[] }) {
  const { t } = useLocale();
  const lines = rankHistory(projects.slice(0, 8));
  const count = lines.length;
  const y = (rank: number) => ((Math.min(rank, count) - 0.5) / count) * 100;
  const finalRank = (ranks: number[]) => ranks[HOURS - 1] ?? 0;
  const gained = (ranks: number[]) => (ranks[0] ?? 0) - finalRank(ranks);
  const ordered = [...lines].sort((a, b) => finalRank(a.ranks) - finalRank(b.ranks));
  return (
    <>
      <BoardHeader title={t("tvViewPositions")} labels={[]} />
      <div className="flex min-h-0 flex-1 px-[1.5em] py-[1.2em]">
        <div className="relative min-w-0 flex-1">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {Array.from({ length: count }, (_, index) => (
              <line
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed rank gridlines.
                key={index}
                x1="0"
                x2="100"
                y1={y(index + 1)}
                y2={y(index + 1)}
                stroke="var(--brand-ink)"
                strokeOpacity="0.1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {lines.map((line) => {
              const leader = finalRank(line.ranks) === 1;
              const climbed = gained(line.ranks) >= 2;
              return (
                <polyline
                  key={line.project.name}
                  points={line.ranks
                    .map((rank, hour) => `${(hour / (HOURS - 1)) * 100},${y(rank)}`)
                    .join(" ")}
                  fill="none"
                  stroke={leader ? "var(--brand-red)" : "var(--brand-ink)"}
                  strokeOpacity={leader || climbed ? 1 : 0.5}
                  strokeWidth={leader ? 7 : climbed ? 5 : 4}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
        </div>
        <ol
          className="grid w-[22em] shrink-0 pl-[1.5em]"
          style={{ gridTemplateRows: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {ordered.map((line) => (
            <li
              key={line.project.name}
              className="font-display flex min-w-0 items-center gap-[0.6em] text-[1.9em] font-bold"
            >
              <span className="opacity-70">{finalRank(line.ranks)}</span>
              <span className="min-w-0 flex-1">
                <MarqueeText text={line.project.name} />
              </span>
              {gained(line.ranks) !== 0 && (
                <Chip delta={gained(line.ranks)} className="text-[0.9em]" />
              )}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function IndexBoard({ pulse, projects }: { pulse: TvPulse | null; projects: GithubProject[] }) {
  const { t } = useLocale();
  const totals = pulse?.totals ?? { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 };
  const running = useMemo(() => {
    let sum = 0;
    return (pulse?.buckets ?? []).map((bucket) => {
      sum += bucket.commits;
      return sum;
    });
  }, [pulse]);
  const hourDelta = projects.reduce((sum, project) => sum + project.delta, 0);
  const figures: [string, number][] = [
    [t("githubPullRequests"), totals.pullRequests],
    [t("tvMergedPullRequests"), totals.merged],
    [t("tvActiveTeams"), totals.activeTeams],
  ];
  return (
    <>
      <BoardHeader title={t("tvViewIndex")} labels={[]} />
      <div className="grid shrink-0 grid-cols-[auto_1fr] items-end gap-x-[3em] px-[1.5em] pt-[1em]">
        <div>
          <p className={cn(LABEL, "opacity-70")}>{t("githubCommits")}</p>
          <div className="flex items-center gap-[1em]">
            <FixedDigits
              text={String(totals.commits)}
              className="font-display text-[7em] leading-[1.05] font-bold"
            />
            <div className="flex flex-col items-start gap-[0.2em]">
              <span className={cn(LABEL, "opacity-70")}>1 h</span>
              <Chip delta={hourDelta} className="text-[2em]" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-x-[1em] pb-[0.6em]">
          {figures.map(([label, value]) => (
            <div key={label}>
              <p className={cn(LABEL, "opacity-70")}>{label}</p>
              <FixedDigits
                text={String(value)}
                className="font-display text-[4em] leading-[1.1] font-bold"
              />
            </div>
          ))}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 pt-[1.5em]">
        <MiniLine
          series={running.length > 1 ? running : [0, 0]}
          className="absolute inset-0 size-full text-(--brand-ink)"
        />
      </div>
    </>
  );
}

function PeopleBoard({ rows }: { rows: GithubRow[] }) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, 7));
  const leader = shown[1]?.rank === 1 ? -1 : 0;
  const columns = "grid-cols-[3em_minmax(0,1fr)_9em_6em_11em]";
  return (
    <>
      <div className={cn(TV_TONE.blue, "shrink-0 border-b-[0.14em]", RULE)}>
        <div className={cn("grid items-center gap-x-[1.2em] px-[1.5em] py-[0.7em]", columns)}>
          <h2 className="font-display col-span-2 text-[2em] font-bold">{t("githubPeople")}</h2>
          {[t("githubCommits"), "PRs", t("tvMergedPullRequests")].map((label) => (
            <p key={label} className={cn(LABEL, "justify-self-end")}>
              {label}
            </p>
          ))}
        </div>
      </div>
      <ol
        className="grid min-h-0 flex-1 content-start"
        style={{
          gridTemplateRows: `repeat(${Math.max(BOARD_MIN_ROWS, shown.length)}, minmax(0, ${MAX_ROW_EM}))`,
        }}
      >
        {shown.map(({ row, rank }, index) => {
          const lead = leader === index;
          const enter = rowEnter(index);
          return (
            <li
              key={row.name}
              style={enter.style}
              className={cn(
                "grid items-center gap-x-[1.2em] border-b border-(--brand-ink)/15 px-[1.5em]",
                columns,
                enter.className,
                lead && "bg-(--brand-yellow)",
              )}
            >
              <span
                className={cn(
                  "font-display w-[1.5em] text-center text-[2.2em] font-bold",
                  lead && "bg-(--brand-ink) text-(--brand-yellow)",
                )}
              >
                {rank}
              </span>
              <span className="font-display min-w-0 text-[2.6em] font-bold">
                <MarqueeText text={row.name} />
              </span>
              {[row.commits, row.pullRequests, row.merged].map((value, column) => (
                <FixedDigits
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional columns.
                  key={column}
                  text={String(value)}
                  className="font-display justify-self-end text-[2.6em] font-bold"
                />
              ))}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function challengeRows(challenges: GithubChallenge[]): TickerRow[] {
  return challenges.map((challenge) => ({
    key: String(challenge.id),
    name: challenge.title,
    series: challenge.series,
    commits: challenge.commits,
    pullRequests: challenge.pullRequests,
    merged: 0,
    delta: challenge.delta,
  }));
}

function projectRows(projects: GithubProject[]): TickerRow[] {
  return projects.map((project) => ({ ...project, key: project.name }));
}

/** Views with data only, so the rotation never shows an empty board. */
function availableViews(data: BoardData): ViewId[] {
  const views: ViewId[] = [];
  if (data.projects.length > 0) views.push("projects");
  if (data.projects.length >= 3) views.push("positions");
  if (data.challenges.filter((challenge) => challenge.commits > 0).length >= 2)
    views.push("challenges");
  views.push("index");
  if (data.people.length > 0) views.push("people");
  return views;
}

function RotatingBoard({
  data,
  pulse,
  current,
}: {
  data: BoardData;
  pulse: TvPulse | null;
  current: ViewId;
}) {
  const { t } = useLocale();
  return (
    <TvBlock tone="cream" className="flex min-h-0 min-w-0 flex-col">
      <div key={current} className="flex min-h-0 flex-1 flex-col">
        {current === "projects" && (
          <TickerBoard title={t("tvProjects")} rows={projectRows(data.projects)} />
        )}
        {current === "challenges" && (
          <TickerBoard title={t("tvViewChallenges")} rows={challengeRows(data.challenges)} />
        )}
        {current === "positions" && <PositionsBoard projects={data.projects} />}
        {current === "index" && <IndexBoard pulse={pulse} projects={data.projects} />}
        {current === "people" && <PeopleBoard rows={data.people} />}
      </div>
    </TvBlock>
  );
}

function MoversBlock({
  title,
  rows,
  tone,
}: {
  title: string;
  rows: GithubProject[];
  tone: "yellow" | "red";
}) {
  const { t } = useLocale();
  return (
    <TvBlock tone="cream" className={cn("shrink-0 border-b-[0.14em]", RULE)}>
      <h2
        className={cn(
          LABEL,
          "px-[1.5em] py-[0.5em]",
          tone === "yellow"
            ? "bg-(--brand-yellow) text-(--brand-ink)"
            : "bg-(--brand-red) text-(--brand-cream)",
        )}
      >
        {title}
      </h2>
      <ol className="px-[1.5em] py-[0.4em]">
        {rows.length === 0 && (
          <li className="font-display py-[0.4em] text-[1.9em] font-bold text-(--brand-ink)/60">
            {t("tvNoMovers")}
          </li>
        )}
        {rows.map((row) => (
          <li
            key={row.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[1em] py-[0.4em]"
          >
            <span className="font-display min-w-0 text-[1.9em] font-bold">
              <MarqueeText text={row.name} />
            </span>
            <Chip delta={row.delta} className="text-[1.6em]" />
          </li>
        ))}
      </ol>
    </TvBlock>
  );
}

/** Commits per hour across every ranked project, the current hour marked by the day's direction. */
function VolumeBlock({ projects }: { projects: GithubProject[] }) {
  const { t } = useLocale();
  const hours = Array.from({ length: HOURS }, (_, hour) =>
    projects.reduce((sum, project) => sum + (project.series[hour] ?? 0), 0),
  );
  const max = Math.max(1, ...hours);
  const total = projects.reduce((sum, project) => sum + project.delta, 0);
  return (
    <TvBlock tone="cream" className="flex min-h-0 flex-1 flex-col px-[1.5em] py-[0.8em]">
      <h2 className={LABEL}>{t("tvVolume")}</h2>
      <div className="flex min-h-0 flex-1 items-end gap-[0.3em] pt-[0.6em]" aria-hidden="true">
        {hours.map((value, hour) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: one bar per hour slot.
            key={hour}
            className={cn(
              "min-h-[0.2em] flex-1",
              hour === HOURS - 1
                ? total < 0
                  ? "border-[0.15em] border-(--brand-red) bg-(--brand-ink)"
                  : "border-[0.15em] border-(--brand-yellow) bg-(--brand-ink)"
                : "bg-(--brand-ink)/55",
            )}
            style={{ height: `${(value / max) * 100}%` }}
          />
        ))}
      </div>
    </TvBlock>
  );
}

/** The tape under the board: movers first, every project as name, commits and hourly change. */
function Tape({ rows }: { rows: GithubProject[] }) {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const copies = Math.max(1, Math.ceil(TAPE_MIN_ITEMS / sorted.length));
  const half = Array.from({ length: copies }, (_, copy) => copy).flatMap((copy) =>
    sorted.map((row) => ({ row, key: `${row.name}-${copy}` })),
  );
  const seconds = (half.length * TAPE_ITEM_EM) / TAPE_EM_PER_SECOND;
  const list = (suffix: string) =>
    half.map(({ row, key }) => (
      <li
        key={`${key}-${suffix}`}
        aria-hidden={suffix === "b" ? true : undefined}
        className="flex shrink-0 items-center gap-[0.6em] text-[1.8em] font-bold whitespace-nowrap"
      >
        <span className="font-display">{row.name}</span>
        <span className="font-display opacity-70">{row.commits}</span>
        <Chip delta={row.delta} className="text-[0.9em]" />
      </li>
    ));
  return (
    <div
      className={cn(
        TV_TONE.blue,
        "relative flex shrink-0 items-center overflow-hidden border-t-[0.14em] py-[0.8em]",
        RULE,
      )}
    >
      <ul
        className="flex w-max gap-[2.5em] px-[1.5em] motion-safe:animate-[tv-ticker_1s_linear_infinite]"
        style={{ animationDuration: `${seconds}s` }}
      >
        {list("a")}
        {list("b")}
      </ul>
    </div>
  );
}

export function GithubView({
  event,
  invalidation = 0,
}: {
  event: PublicEvent;
  invalidation?: number;
}) {
  const { t } = useLocale();
  const data = useTvGithub(invalidation);
  const pulse = useTvPulse(invalidation);
  const now = useNow(1000);
  const views = data ? availableViews(data) : [];
  // Wall-clock driven, so every screen in the venue shows the same view at the same moment, each for the same time.
  const slot = Math.floor(now / (VIEW_SECONDS * 1000));
  const current = views[slot % Math.max(1, views.length)] ?? "index";
  const up = (data?.projects ?? [])
    .filter((project) => project.delta > 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, MOVERS);
  const down = (data?.projects ?? [])
    .filter((project) => project.delta < 0)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, MOVERS);
  return (
    <TvScreen>
      {({ portrait }) => (
        <>
          <TvHeader
            title={portrait ? undefined : t("modeGithub")}
            icon={GitCommitIcon}
            eventName={event.name}
          >
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          <TvBody className="p-0">
            {data ? (
              <>
                <div
                  className={cn(
                    "grid min-h-0 flex-1",
                    portrait ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_28em]",
                  )}
                >
                  <RotatingBoard data={data} pulse={pulse} current={current} />
                  <aside
                    className={cn(
                      "flex min-h-0 min-w-0 flex-col",
                      portrait ? "grid grid-cols-2 border-t-[0.14em]" : "border-l-[0.14em]",
                      RULE,
                    )}
                  >
                    <MoversBlock title={t("tvRising")} rows={up} tone="yellow" />
                    <MoversBlock title={t("tvFalling")} rows={down} tone="red" />
                    {!portrait && <VolumeBlock projects={data.projects} />}
                  </aside>
                </div>
                <ViewProgress slot={slot} now={now} />
                <Tape rows={data.projects} />
              </>
            ) : (
              <TvEmpty text={t("githubNoActivity")} />
            )}
          </TvBody>
        </>
      )}
    </TvScreen>
  );
}
