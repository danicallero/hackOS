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
  PulseBlock,
  TV_TONE,
  TvBlock,
  useTvGithub,
  useTvPulse,
} from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";

const BOARD_ROWS = 7;
const BOARD_MIN_ROWS = 5;
const PEOPLE_ROWS = 3;
const TAPE_EM_PER_SECOND = 3;
const TAPE_ITEM_EM = 16;
const TAPE_MIN_ITEMS = 10;
/** One grid for the labels and every row, so each figure sits under its label. */
const BOARD_COLUMNS = "grid-cols-[2em_minmax(0,1fr)_11em_5.5em_6.5em]";
const BOARD_ROW = cn("grid items-center gap-x-[1.2em] px-[1.5em]", BOARD_COLUMNS);

/** Competition ranking: tied rows share a rank, so equal counts never imply an order. */
function ranked<T extends GithubRow>(rows: T[]): { row: T; rank: number }[] {
  return rows.map((row) => ({
    row,
    rank: 1 + rows.filter((other) => other.commits > row.commits).length,
  }));
}

function Arrow({ delta, className }: { delta: number; className?: string }) {
  if (delta === 0) return <span className={cn("opacity-50", className)}>=</span>;
  return (
    <svg
      viewBox="0 0 10 8"
      className={cn("inline-block h-[0.6em] w-[0.75em]", className)}
      aria-hidden="true"
    >
      <polygon points={delta > 0 ? "5,0 10,8 0,8" : "0,0 10,0 5,8"} fill="currentColor" />
    </svg>
  );
}

/** The price change of the board: commits this hour against the hour before. */
function Change({ delta, className }: { delta: number; className?: string }) {
  const tone =
    delta > 0 ? "text-(--brand-yellow)" : delta < 0 ? "text-[#ff7a59]" : "text-(--brand-cream)/50";
  return (
    <span
      className={cn(
        "font-display flex items-center justify-self-end gap-[0.3em] font-bold",
        tone,
        className,
      )}
    >
      <Arrow delta={delta} />
      <FixedDigits text={String(Math.abs(delta))} />
    </span>
  );
}

interface TickerRow extends GithubRow {
  key: string;
  series: number[];
  delta: number;
}

const VIEW_SECONDS = 14;
const HOURS = 12;

type ViewId = "projects" | "positions" | "challenges" | "index" | "people";

function ViewMarks({ views, current }: { views: ViewId[]; current: ViewId }) {
  return (
    <span className="ml-[1em] inline-flex gap-[0.35em]" aria-hidden="true">
      {views.map((view) => (
        <span
          key={view}
          className={cn(
            "inline-block size-[0.45em] transition-colors duration-(--tv-motion-update)",
            view === current ? "bg-(--brand-red)" : "bg-(--brand-cream)/30",
          )}
        />
      ))}
    </span>
  );
}

function BoardTitle({
  title,
  views,
  current,
}: {
  title: string;
  views: ViewId[];
  current: ViewId;
}) {
  return (
    <h2 className="font-display col-span-2 flex items-center text-[1.75em] font-bold">
      {title}
      <ViewMarks views={views} current={current} />
    </h2>
  );
}

function TickerBoard({
  title,
  rows,
  views,
  current,
}: {
  title: string;
  rows: TickerRow[];
  views: ViewId[];
  current: ViewId;
}) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, BOARD_ROWS));
  // A tie at the top has no single leader to highlight.
  const leader = shown[1]?.rank === 1 ? -1 : 0;
  const label =
    "text-[1.1em] font-semibold tracking-[0.06em] whitespace-nowrap uppercase opacity-60";
  return (
    <>
      <div
        className={cn(BOARD_ROW, "shrink-0 border-b-[0.14em] border-(--brand-cream)/30 py-[0.7em]")}
      >
        <BoardTitle title={title} views={views} current={current} />
        <p className={cn(label, "justify-self-center")}>12 h</p>
        <p className={cn(label, "justify-self-end")}>{t("githubCommits")}</p>
        <p className={cn(label, "justify-self-end")}>1 h</p>
      </div>
      <ol
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateRows: `repeat(${Math.max(BOARD_MIN_ROWS, shown.length)}, minmax(0, 1fr))`,
        }}
      >
        {shown.map(({ row, rank }, index) => (
          <li
            key={row.key}
            className={cn(
              BOARD_ROW,
              "border-b border-(--brand-cream)/15 last:border-b-0",
              leader === index && "bg-(--brand-yellow) text-(--brand-ink)",
            )}
          >
            <span className="font-display text-[1.9em] font-bold">{rank}</span>
            <span className="font-display min-w-0 text-[2em] font-bold">
              <MarqueeText text={row.name} />
            </span>
            <MiniLine
              series={row.series}
              className={cn(
                "h-[2.4em] w-full",
                leader === index ? "text-(--brand-ink)" : "text-(--brand-blue)",
              )}
            />
            <FixedDigits
              text={String(row.commits)}
              className="font-display justify-self-end text-[2.3em] font-bold"
            />
            <Change
              delta={row.delta}
              className={cn("text-[1.8em]", leader === index && "text-(--brand-ink)")}
            />
          </li>
        ))}
      </ol>
    </>
  );
}

/** Rank of each project at every hour of the trend, from what the ranking already sends. */
function rankHistory(projects: GithubProject[]) {
  const totals = projects.map((project) => {
    const after = Array.from({ length: HOURS }, (_, hour) =>
      project.series.slice(hour + 1).reduce((sum, value) => sum + value, 0),
    );
    return { project, totals: after.map((later) => project.commits - later) };
  });
  return totals.map(({ project }, index) => ({
    project,
    ranks: Array.from({ length: HOURS }, (_, hour) => {
      const mine = totals[index]?.totals[hour] ?? 0;
      return (
        1 +
        totals.filter(
          (other, otherIndex) =>
            otherIndex !== index &&
            ((other.totals[hour] ?? 0) > mine ||
              ((other.totals[hour] ?? 0) === mine && otherIndex < index)),
        ).length
      );
    }),
  }));
}

/** Bump chart: one line per project showing its place at each of the last 12 hours. */
function PositionsBoard({
  projects,
  views,
  current,
}: {
  projects: GithubProject[];
  views: ViewId[];
  current: ViewId;
}) {
  const { t } = useLocale();
  const lines = rankHistory(projects.slice(0, 8)).map((line) => ({
    ...line,
    ranks: line.ranks.map((rank) => Math.min(rank, 8)),
  }));
  const count = lines.length;
  const y = (rank: number) => ((rank - 0.5) / count) * 100;
  const ordered = [...lines].sort((a, b) => (a.ranks[HOURS - 1] ?? 0) - (b.ranks[HOURS - 1] ?? 0));
  return (
    <>
      <div
        className={cn(BOARD_ROW, "shrink-0 border-b-[0.14em] border-(--brand-cream)/30 py-[0.7em]")}
      >
        <BoardTitle title={t("tvViewPositions")} views={views} current={current} />
        <p className="col-span-3 justify-self-end text-[1.1em] font-semibold tracking-[0.06em] uppercase opacity-60">
          12 h
        </p>
      </div>
      <div className="flex min-h-0 flex-1 px-[1.5em] py-[1.2em]">
        <div className="relative min-w-0 flex-1">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {lines.map((line, index) => {
              const first = ordered[0]?.project.name === line.project.name;
              const points = line.ranks.map(
                (rank, hour) => `${(hour / (HOURS - 1)) * 100},${y(rank)}`,
              );
              return (
                <polyline
                  key={line.project.name}
                  points={points.join(" ")}
                  fill="none"
                  stroke={
                    first
                      ? "var(--brand-red)"
                      : index % 2
                        ? "var(--brand-blue)"
                        : "var(--brand-cream)"
                  }
                  strokeOpacity={first ? 1 : 0.7}
                  strokeWidth={first ? 6 : 3.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
        </div>
        <ol
          className="grid w-[15em] shrink-0 pl-[1.5em]"
          style={{ gridTemplateRows: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {ordered.map((line) => (
            <li
              key={line.project.name}
              className="font-display flex min-w-0 items-center gap-[0.6em] text-[1.6em] font-bold"
            >
              <span className="opacity-60">{line.ranks[HOURS - 1]}</span>
              <span className="min-w-0 flex-1">
                <MarqueeText text={line.project.name} />
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

/** The index: every commit of the event as one running total, with the headline figures above it. */
function IndexBoard({
  pulse,
  views,
  current,
}: {
  pulse: TvPulse | null;
  views: ViewId[];
  current: ViewId;
}) {
  const { t } = useLocale();
  const totals = pulse?.totals ?? { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 };
  const running = useMemo(() => {
    let sum = 0;
    return (pulse?.buckets ?? []).map((bucket) => {
      sum += bucket.commits;
      return sum;
    });
  }, [pulse]);
  const figures: [string, number][] = [
    [t("githubCommits"), totals.commits],
    [t("githubPullRequests"), totals.pullRequests],
    [t("tvMergedPullRequests"), totals.merged],
    [t("tvActiveTeams"), totals.activeTeams],
  ];
  return (
    <>
      <div
        className={cn(BOARD_ROW, "shrink-0 border-b-[0.14em] border-(--brand-cream)/30 py-[0.7em]")}
      >
        <BoardTitle title={t("tvViewIndex")} views={views} current={current} />
      </div>
      <div className="grid shrink-0 grid-cols-4 gap-x-[1em] px-[1.5em] pt-[1.2em]">
        {figures.map(([label, value]) => (
          <div key={label}>
            <p className="text-[1.1em] font-semibold tracking-[0.06em] whitespace-nowrap uppercase opacity-60">
              {label}
            </p>
            <FixedDigits
              text={String(value)}
              className="font-display text-[3.6em] leading-[1.1] font-bold"
            />
          </div>
        ))}
      </div>
      <div className="relative min-h-0 flex-1">
        <MiniLine
          series={running.length > 1 ? running : [0, 0]}
          className="absolute inset-0 size-full text-(--brand-blue)"
        />
      </div>
    </>
  );
}

function PeopleBoard({
  rows,
  views,
  current,
}: {
  rows: GithubRow[];
  views: ViewId[];
  current: ViewId;
}) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, BOARD_ROWS));
  const label =
    "justify-self-end text-[1.1em] font-semibold tracking-[0.06em] whitespace-nowrap uppercase opacity-60";
  const columns = "grid-cols-[2em_minmax(0,1fr)_6em_6em_8em]";
  return (
    <>
      <div
        className={cn(
          "grid items-center gap-x-[1.2em] px-[1.5em] shrink-0 border-b-[0.14em] border-(--brand-cream)/30 py-[0.7em]",
          columns,
        )}
      >
        <BoardTitle title={t("githubPeople")} views={views} current={current} />
        <p className={label}>{t("githubCommits")}</p>
        <p className={label}>PRs</p>
        <p className={label}>{t("githubMerged")}</p>
      </div>
      <ol
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateRows: `repeat(${Math.max(BOARD_MIN_ROWS, shown.length)}, minmax(0, 1fr))`,
        }}
      >
        {shown.map(({ row, rank }) => (
          <li
            key={row.name}
            className={cn(
              "grid items-center gap-x-[1.2em] px-[1.5em] border-b border-(--brand-cream)/15 last:border-b-0",
              columns,
            )}
          >
            <span className="font-display text-[1.9em] font-bold">{rank}</span>
            <span className="font-display min-w-0 text-[2em] font-bold">
              <MarqueeText text={row.name} />
            </span>
            {[row.commits, row.pullRequests, row.merged].map((value, index) => (
              <FixedDigits
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional columns.
                key={index}
                text={String(value)}
                className="font-display justify-self-end text-[2.1em] font-bold"
              />
            ))}
          </li>
        ))}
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
    pullRequests: 0,
    merged: 0,
    delta: challenge.delta,
  }));
}

function projectRows(projects: GithubProject[]): TickerRow[] {
  return projects.map((project) => ({ ...project, key: project.name }));
}

/** Views with data only, so the indicator and the rotation never show an empty board. */
function availableViews(data: {
  projects: GithubProject[];
  people: GithubRow[];
  challenges: GithubChallenge[];
}): ViewId[] {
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
}: {
  data: { projects: GithubProject[]; people: GithubRow[]; challenges: GithubChallenge[] };
  pulse: TvPulse | null;
}) {
  const { t } = useLocale();
  const now = useNow(1000);
  const views = availableViews(data);
  // Wall-clock driven, so every screen in the venue shows the same view at the same moment.
  const current = views[Math.floor(now / (VIEW_SECONDS * 1000)) % views.length] ?? "index";
  return (
    <TvBlock tone="ink" className="flex min-h-0 min-w-0 flex-[2.2] flex-col">
      <div
        key={current}
        className="flex min-h-0 flex-1 flex-col motion-safe:animate-[tv-view-in_var(--tv-motion-scene)_var(--tv-ease-in-out)]"
      >
        {current === "projects" && (
          <TickerBoard
            title={t("tvProjects")}
            rows={projectRows(data.projects)}
            views={views}
            current={current}
          />
        )}
        {current === "challenges" && (
          <TickerBoard
            title={t("tvViewChallenges")}
            rows={challengeRows(data.challenges)}
            views={views}
            current={current}
          />
        )}
        {current === "positions" && (
          <PositionsBoard projects={data.projects} views={views} current={current} />
        )}
        {current === "index" && <IndexBoard pulse={pulse} views={views} current={current} />}
        {current === "people" && <PeopleBoard rows={data.people} views={views} current={current} />}
      </div>
    </TvBlock>
  );
}

function RisingTile({ rows }: { rows: GithubProject[] }) {
  const { t } = useLocale();
  const top = rows.reduce<GithubProject | null>(
    (best, row) => (row.delta > (best?.delta ?? 0) ? row : best),
    null,
  );
  if (!top) return null;
  return (
    <TvBlock tone="yellow" className="flex shrink-0 flex-col gap-[0.3em] px-[1.5em] py-[1em]">
      <p className="text-[1.1em] font-semibold tracking-[0.06em] uppercase">{t("tvRising")}</p>
      <div className="flex items-baseline justify-between gap-[1em]">
        <span className="font-display min-w-0 text-[2.4em] leading-[1.15] font-bold">
          <MarqueeText text={top.name} />
        </span>
        <Change delta={top.delta} className="text-[2.4em] text-(--brand-ink)" />
      </div>
    </TvBlock>
  );
}

function PeopleList({ rows }: { rows: GithubRow[] }) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, PEOPLE_ROWS));
  return (
    <TvBlock tone="cream" className="flex shrink-0 flex-col">
      <h2 className="font-display border-b-[0.14em] border-(--brand-ink) px-[1.5em] py-[0.6em] text-[1.5em] font-bold">
        {t("githubPeople")}
      </h2>
      <ol>
        {shown.map(({ row, rank }) => (
          <li
            key={row.name}
            className="grid grid-cols-[1.6em_minmax(0,1fr)_auto] items-center gap-x-[1em] border-b border-(--brand-ink)/20 px-[1.5em] py-[0.5em] last:border-b-0"
          >
            <span className="text-[1.5em] font-bold">{rank}</span>
            <span className="min-w-0 text-[1.5em] font-semibold">
              <MarqueeText text={row.name} />
            </span>
            <FixedDigits
              text={String(row.commits)}
              className="font-display text-[1.7em] font-bold"
            />
          </li>
        ))}
      </ol>
    </TvBlock>
  );
}

/** The tape under the board: every project as name, commits and hourly change, passing continuously. */
function Tape({ rows }: { rows: GithubProject[] }) {
  if (rows.length === 0) return null;
  const copies = Math.max(1, Math.ceil(TAPE_MIN_ITEMS / rows.length));
  const half = Array.from({ length: copies }, (_, copy) => copy).flatMap((copy) =>
    rows.map((row) => ({ row, key: `${row.name}-${copy}` })),
  );
  const seconds = (half.length * TAPE_ITEM_EM) / TAPE_EM_PER_SECOND;
  const list = (suffix: string) =>
    half.map(({ row, key }) => (
      <li
        key={`${key}-${suffix}`}
        aria-hidden={suffix === "b" ? true : undefined}
        className="flex shrink-0 items-center gap-[0.6em] text-[1.5em] font-bold whitespace-nowrap"
      >
        <span className="font-display">{row.name}</span>
        <span className="font-display opacity-70">{row.commits}</span>
        <Change delta={row.delta} className="text-[1em]" />
      </li>
    ));
  return (
    <div
      className={cn(
        TV_TONE.ink,
        "relative flex shrink-0 items-center overflow-hidden border-t-[0.14em] border-(--brand-cream)/30 py-[0.8em]",
      )}
    >
      <ul
        className="flex w-max gap-[3em] px-[1.5em] motion-safe:animate-[tv-ticker_1s_linear_infinite]"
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
  const { t, language } = useLocale();
  const data = useTvGithub(invalidation);
  const pulse = useTvPulse(invalidation);
  return (
    <TvScreen>
      {({ portrait }) => (
        <>
          <TvHeader title={t("modeGithub")} icon={GitCommitIcon} eventName={event.name}>
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          <TvBody className="p-0">
            {data ? (
              <>
                <div className={cn("flex min-h-0 flex-1", portrait ? "flex-col" : "flex-row")}>
                  <RotatingBoard data={data} pulse={pulse} />
                  <aside className="flex min-h-0 min-w-0 flex-1 flex-col border-l-[0.14em] border-(--brand-ink)">
                    <RisingTile rows={data.projects} />
                    <PeopleList rows={data.people} />
                    <TvBlock
                      tone="cream"
                      className="min-h-0 flex-1 border-t-[0.14em] border-(--brand-ink)"
                    >
                      <PulseBlock
                        buckets={pulse?.buckets ?? []}
                        title={t("tvPulseTitle")}
                        legend={t("tvPulseLegend")}
                        language={language}
                        timezone={event.timezone}
                      />
                    </TvBlock>
                  </aside>
                </div>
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
