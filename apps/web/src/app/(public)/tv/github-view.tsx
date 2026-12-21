"use client";

import type { TvPulse } from "@hackos/shared/tv-pulse";
import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { GitPullRequestIcon } from "@phosphor-icons/react/dist/csr/GitPullRequest";
import { useRef } from "react";
import { FixedDigits } from "@/components/common/fixed-digits";
import type { PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";
import { useFlipList } from "./flip-list";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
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

type ViewId = "projects" | "heat" | "challenges" | "hourly" | "people";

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
          : "bg-(--brand-cream) text-(--brand-ink) ring-[0.08em] ring-inset ring-(--brand-ink)",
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
/** The commit mark stands in for the word wherever a column or a change counts commits. */
function CommitMark({ label }: { label: string }) {
  return (
    <>
      <GitCommitIcon className="size-[2.2em]" weight="bold" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  );
}

function PullRequestMark({ label }: { label: string }) {
  return (
    <>
      <GitPullRequestIcon className="size-[2.2em]" weight="bold" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  );
}

function BoardHeader({ title, labels }: { title: string; labels?: React.ReactNode[] }) {
  return (
    <div className={cn(TV_TONE.blue, "shrink-0 border-b-[0.14em]", RULE)}>
      <div className={cn(BOARD_ROW, "py-[0.7em]")}>
        <h2 className="font-display col-span-2 text-[2em] font-bold">{title}</h2>
        {labels?.map((label, index) => (
          <p
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed column positions.
            key={index}
            className={cn(LABEL, index === 0 ? "justify-self-center" : "justify-self-end")}
          >
            {label}
          </p>
        ))}
      </div>
    </div>
  );
}

function rowEnter(index: number) {
  return {
    className: "motion-safe:animate-[tv-row-in_var(--tv-motion-enter)_var(--tv-ease-out)_both]",
    style: { animationDelay: `${index * 40}ms` },
  };
}

function TickerBoard({ title, rows }: { title: string; rows: TickerRow[] }) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, 7));
  const listRef = useRef<HTMLOListElement>(null);
  useFlipList(listRef, shown.map(({ row }) => row.key).join("|"));
  // A tie at the top has no single leader to highlight.
  const leader = shown[1]?.rank === 1 ? -1 : 0;
  return (
    <>
      <BoardHeader
        title={title}
        labels={[
          "12 h",
          <CommitMark key="c" label={t("githubCommits")} />,
          <PullRequestMark key="p" label="PRs" />,
          "vs 1 h",
        ]}
      />
      <ol
        ref={listRef}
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
              data-flip-key={row.key}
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
              <CountUp
                value={row.commits}
                className="font-display justify-self-end text-[3.2em] font-bold"
              />
              <CountUp
                value={row.pullRequests}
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

/** Consecutive active hours up to now: how long a project has been working without a break. */
function streak(series: number[]) {
  // The hour in progress may not have a commit yet; it must not break a run that is still alive.
  let hour = series.length - ((series.at(-1) ?? 0) > 0 ? 1 : 2);
  let hours = (series.at(-1) ?? 0) > 0 ? 1 : 0;
  for (; hour >= 0 && (series[hour] ?? 0) > 0; hour -= 1) hours += 1;
  return hours;
}

/** GitHub's own contribution greens, so the grid reads as a commit graph at a glance. */
const HEAT_GREENS = ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"];

function heatColor(value: number, max: number) {
  if (value <= 0) return HEAT_GREENS[0];
  const level = Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
  return HEAT_GREENS[level];
}

/**
 * Projects by hour, shade is commits: it survives ties and empty hours and shows
 * who is working right now, which a rank chart over so few commits does not.
 */
function HeatmapBoard({ projects }: { projects: GithubProject[] }) {
  const { t } = useLocale();
  const rows = projects.slice(0, 8);
  const max = Math.max(1, ...rows.flatMap((project) => project.series));
  return (
    <>
      <BoardHeader title={t("tvViewHeat")} labels={[]} />
      <ol
        className="grid min-h-0 flex-1 content-start"
        style={{
          gridTemplateRows: `repeat(${Math.max(BOARD_MIN_ROWS, rows.length)}, minmax(0, ${MAX_ROW_EM}))`,
        }}
      >
        {rows.map((project, index) => {
          const enter = rowEnter(index);
          return (
            <li
              key={project.name}
              style={enter.style}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto_5em] items-center gap-x-[1.5em] border-b border-(--brand-ink)/15 px-[1.5em]",
                enter.className,
              )}
            >
              <span className="font-display min-w-0 text-[2.2em] font-bold">
                <MarqueeText text={project.name} />
              </span>
              <span
                className="grid gap-[0.3em]"
                style={{ gridTemplateColumns: `repeat(${HOURS}, 1.9em)` }}
                aria-hidden="true"
              >
                {project.series.map((value, hour) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: one cell per hour slot.
                    key={hour}
                    className={cn(
                      "aspect-square",
                      hour === HOURS - 1 &&
                        "ring-[0.15em] ring-(--brand-yellow) ring-offset-[0.1em] ring-offset-(--brand-ink)",
                    )}
                    style={{ backgroundColor: heatColor(value, max) }}
                  />
                ))}
              </span>
              <FixedDigits
                text={`${streak(project.series)} h`}
                className="font-display justify-self-end text-[2em] font-bold"
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}

const clock = (language: string, iso: string) =>
  new Date(iso).toLocaleTimeString(language, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

/** The pulse as one stacked bar per slot, the current slot in yellow, with the three figures that matter above. */
function HourlyBoard({ pulse }: { pulse: TvPulse | null }) {
  const { t, language } = useLocale();
  const buckets = pulse?.buckets ?? [];
  const peak = buckets.reduce<TvPulse["buckets"][number] | null>(
    (best, bucket) => (bucket.commits > (best?.commits ?? 0) ? bucket : best),
    null,
  );
  const last = buckets.at(-1);
  const totals = pulse?.totals ?? { commits: 0, pullRequests: 0, merged: 0, activeTeams: 0 };
  const share =
    totals.pullRequests > 0 ? Math.round((totals.merged / totals.pullRequests) * 100) : 0;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.commits + bucket.pullRequests));
  const figures: [string, string][] = [
    [t("tvBusiestHour"), peak ? clock(language, peak.startsAt) : "-"],
    [t("tvActiveNow"), String(last?.projects ?? 0)],
    [t("tvMergedPullRequests"), `${share}%`],
  ];
  return (
    <>
      <BoardHeader title={t("tvViewHourly")} labels={[]} />
      <div className="grid shrink-0 grid-cols-3 gap-x-[2em] px-[1.5em] pt-[1em]">
        {figures.map(([label, value]) => (
          <div key={label}>
            <p className={cn(LABEL, "opacity-70")}>{label}</p>
            <FixedDigits
              text={value}
              className="font-display text-[4.5em] leading-[1.1] font-bold"
            />
          </div>
        ))}
      </div>
      <div
        className="flex min-h-0 flex-1 items-end gap-[0.4em] px-[1.5em] py-[1.5em]"
        aria-hidden="true"
      >
        {buckets.map((bucket, index) => {
          const current = index === buckets.length - 1;
          return (
            <div key={bucket.startsAt} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              <span
                className={cn(
                  "block bg-(--brand-blue) transition-[height] duration-(--tv-motion-move) ease-(--tv-ease-in-out)",
                )}
                style={{ height: `${(bucket.pullRequests / max) * 100}%` }}
              />
              <span
                className={cn(
                  "block transition-[height] duration-(--tv-motion-move) ease-(--tv-ease-in-out)",
                  current
                    ? "bg-(--brand-yellow) ring-[0.1em] ring-(--brand-ink) ring-inset"
                    : "bg-(--brand-ink)",
                )}
                style={{ height: `${(bucket.commits / max) * 100}%` }}
              />
            </div>
          );
        })}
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
          {[
            <CommitMark key="c" label={t("githubCommits")} />,
            <PullRequestMark key="p" label="PRs" />,
            t("tvMergedPullRequests"),
          ].map((label, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed column positions.
            <p key={index} className={cn(LABEL, "justify-self-end")}>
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
  if (data.projects.length >= 2) views.push("heat");
  views.push("hourly");
  if (data.challenges.filter((challenge) => challenge.commits > 0).length >= 2)
    views.push("challenges");
  if (data.people.length >= 5) views.push("people");
  return views;
}

function RotatingBoard({
  data,
  pulse,
  current,
  slot,
}: {
  data: BoardData;
  pulse: TvPulse | null;
  current: ViewId;
  slot: number;
}) {
  const { t } = useLocale();
  return (
    <TvBlock tone="cream" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div key={current} className="flex min-h-0 flex-1 flex-col">
        {current === "projects" && (
          <TickerBoard title={t("tvProjects")} rows={projectRows(data.projects)} />
        )}
        {current === "challenges" && (
          <TickerBoard title={t("tvViewChallenges")} rows={challengeRows(data.challenges)} />
        )}
        {current === "heat" && <HeatmapBoard projects={data.projects} />}
        {current === "hourly" && <HourlyBoard pulse={pulse} />}
        {current === "people" && <PeopleBoard rows={data.people} />}
      </div>
      <RotationProgress slot={slot} periodMs={VIEW_SECONDS * 1000} />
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
  tone: "yellow" | "ink";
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
            : "bg-(--brand-ink) text-(--brand-cream)",
        )}
      >
        <span className="flex items-center justify-between gap-[1em]">
          {title}
          <CommitMark label={t("githubCommits")} />
        </span>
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

/** The same commits and PRs per slot as the hour-by-hour view, kept beside every other view. */
function VolumeBlock({ pulse }: { pulse: TvPulse | null }) {
  const { t } = useLocale();
  const slots = pulse?.buckets ?? [];
  const max = Math.max(1, ...slots.map((slot) => slot.commits + slot.pullRequests));
  return (
    <TvBlock tone="cream" className="flex min-h-0 flex-1 flex-col px-[1.5em] py-[0.8em]">
      <h2 className={LABEL}>{t("tvVolume")}</h2>
      <div className="flex min-h-0 flex-1 items-end gap-[0.3em] pt-[0.6em]" aria-hidden="true">
        {slots.map((slot, index) => (
          <div key={slot.startsAt} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <span
              className="block bg-(--brand-blue) transition-[height] duration-(--tv-motion-move) ease-(--tv-ease-in-out)"
              style={{ height: `${(slot.pullRequests / max) * 100}%` }}
            />
            <span
              className={cn(
                "block min-h-[0.2em] transition-[height] duration-(--tv-motion-move) ease-(--tv-ease-in-out)",
                index === slots.length - 1 ? "bg-(--brand-yellow)" : "bg-(--brand-ink)",
              )}
              style={{ height: `${(slot.commits / max) * 100}%` }}
            />
          </div>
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
  const current = views[slot % Math.max(1, views.length)] ?? "hourly";
  const projects = data?.projects ?? [];
  const up = projects
    .filter((project) => project.delta > 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, MOVERS);
  const down = projects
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
                  <RotatingBoard data={data} pulse={pulse} current={current} slot={slot} />
                  <aside
                    className={cn(
                      "flex min-h-0 min-w-0 flex-col",
                      portrait ? "grid grid-cols-2 border-t-[0.14em]" : "border-l-[0.14em]",
                      RULE,
                    )}
                  >
                    <MoversBlock title={t("tvRising")} rows={up} tone="yellow" />
                    <MoversBlock title={t("tvFalling")} rows={down} tone="ink" />
                    {!portrait && <VolumeBlock pulse={pulse} />}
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
