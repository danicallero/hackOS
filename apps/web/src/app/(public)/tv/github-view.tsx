"use client";

import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { FixedDigits } from "@/components/common/fixed-digits";
import type { PublicEvent } from "@/components/public/public-types";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MarqueeText } from "./marquee-text";
import { type GithubRow, PulseBlock, TV_TONE, TvBlock, useTvGithub, useTvPulse } from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";

const RULE = "border-(--brand-ink)";
const ROWS = 5;
/** One grid for the header, the leader and every row, so each number sits under its label. */
const COLUMNS = "grid-cols-[1.6em_minmax(0,1fr)_6.5em_5em_9.5em]";
const ROW = cn("grid items-center gap-x-[1em] px-[1.5em]", COLUMNS);

/** Competition ranking: tied rows share a rank, so equal counts never imply an order. */
function ranked(rows: GithubRow[]): { row: GithubRow; rank: number }[] {
  return rows.map((row) => ({
    row,
    rank: 1 + rows.filter((other) => other.commits > row.commits).length,
  }));
}

function Figures({ row, leader }: { row: GithubRow; leader?: boolean }) {
  const size = leader ? "text-[2.2em]" : "text-[1.9em]";
  const cell = cn("font-display relative justify-self-end font-bold", size);
  return (
    <>
      <FixedDigits text={String(row.commits)} className={cell} />
      <FixedDigits text={String(row.pullRequests)} className={cell} />
      <FixedDigits text={String(row.merged)} className={cell} />
    </>
  );
}

/**
 * One ranking table, projects or people: rank, name, then commits, PRs and
 * merged PRs under their own column labels. A bar behind each name shows its
 * share of the leader's commits, so the eye runs from name to number.
 */
function RankTable({
  title,
  rows,
  className,
}: {
  title: string;
  rows: GithubRow[];
  className?: string;
}) {
  const { t } = useLocale();
  const [leader, ...rest] = ranked(rows.slice(0, ROWS));
  const max = Math.max(1, leader?.row.commits ?? 1);
  const label =
    "justify-self-end text-[1.1em] font-semibold tracking-[0.04em] whitespace-nowrap uppercase";
  return (
    <TvBlock tone="cream" className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>
      <div className={cn(ROW, "shrink-0 border-b-[0.14em] py-[0.7em]", RULE)}>
        <h2 className="font-display col-span-2 text-[1.75em] font-bold">{title}</h2>
        <p className={label}>{t("githubCommits")}</p>
        <p className={label}>PRs</p>
        <p className={label}>{t("githubMerged")}</p>
      </div>
      {!leader ? (
        <p className="p-[1.5em] text-[1.4em]">{t("githubNoActivity")}</p>
      ) : (
        <>
          <div className={cn(TV_TONE.yellow, ROW, "shrink-0 border-b-[0.14em] py-[0.8em]", RULE)}>
            <span className="font-display text-[2.2em] font-bold">{leader.rank}</span>
            <span className="font-display min-w-0 text-[2.2em] font-bold">
              <MarqueeText text={leader.row.name} />
            </span>
            <Figures row={leader.row} leader />
          </div>
          <ol
            className="grid min-h-0 flex-1"
            style={{ gridTemplateRows: `repeat(${ROWS - 1}, minmax(0, 1fr))` }}
          >
            {rest.map(({ row, rank }) => (
              <li
                key={row.name}
                className={cn(ROW, "border-(--brand-ink)/20 relative border-b last:border-b-0")}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-[0.3em] left-0 bg-(--brand-blue)/35 transition-[width] duration-(--tv-motion-move) ease-(--tv-ease-in-out)"
                  style={{ width: `${(row.commits / max) * 100}%` }}
                />
                <span className="relative text-[1.75em] font-bold">{rank}</span>
                <span className="relative min-w-0 text-[1.75em] font-semibold">
                  <MarqueeText text={row.name} />
                </span>
                <Figures row={row} />
              </li>
            ))}
          </ol>
        </>
      )}
    </TvBlock>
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
          <TvHeader title={t("modeGithub")} icon={GitCommitIcon} eventName={event.name} />
          <TvBody className="p-0">
            {data ? (
              <div className={cn("flex min-h-0 flex-1", portrait ? "flex-col" : "flex-row")}>
                <div className="flex min-h-0 min-w-0 flex-[3] flex-col">
                  <RankTable
                    title={t("tvProjects")}
                    rows={data.projects}
                    className={cn("border-b-[0.14em]", RULE)}
                  />
                  <RankTable title={t("githubPeople")} rows={data.people} />
                </div>
                <aside className={cn("flex min-h-0 flex-1 flex-col border-l-[0.14em]", RULE)}>
                  <TvBlock tone="cream" className="min-h-0 flex-1">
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
            ) : (
              <TvEmpty text={t("githubNoActivity")} />
            )}
          </TvBody>
        </>
      )}
    </TvScreen>
  );
}
