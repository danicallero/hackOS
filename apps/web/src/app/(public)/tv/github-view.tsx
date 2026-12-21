"use client";

import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { FixedDigits } from "@/components/common/fixed-digits";
import type { PublicEvent } from "@/components/public/public-types";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import {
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

function Board({ rows }: { rows: GithubProject[] }) {
  const { t } = useLocale();
  const shown = ranked(rows.slice(0, BOARD_ROWS));
  // A tie at the top has no single leader to highlight.
  const leader = shown[1]?.rank === 1 ? -1 : 0;
  const label =
    "text-[1.1em] font-semibold tracking-[0.06em] whitespace-nowrap uppercase opacity-60";
  return (
    <TvBlock tone="ink" className="flex min-h-0 min-w-0 flex-[2.2] flex-col">
      <div
        className={cn(BOARD_ROW, "shrink-0 border-b-[0.14em] border-(--brand-cream)/30 py-[0.7em]")}
      >
        <h2 className="font-display col-span-2 text-[1.75em] font-bold">{t("tvProjects")}</h2>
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
            key={row.name}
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
                  <Board rows={data.projects} />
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
