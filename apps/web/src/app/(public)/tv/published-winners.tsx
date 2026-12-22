"use client";
import { useEffect, useState } from "react";
import type { PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { usePublishedWinners } from "@/hooks/use-published-winners";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
import { TvBody, TvHeader, TvScreen } from "./tv-screen";

const RETRY_MS = 10_000;

/** H60: no extra manual TV mode. */
export function PublishedWinners({
  event,
  children,
}: {
  event: PublicEvent;
  children: React.ReactNode;
}) {
  const { winners, error, refetch } = usePublishedWinners("/api/tv/winners");
  const { t, language } = useLocale();
  const now = useNow(1000);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setPage((value) => value + 1), 15000);
    return () => window.clearInterval(timer);
  }, []);
  // Every failed attempt is a new `error`, which schedules the next one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refetch` changes on every render.
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(refetch, RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [error]);
  if (!winners.length) return children;
  const count = 4;
  const pages = Math.ceil(winners.length / count);
  const visible = winners.slice((page % pages) * count, ((page % pages) + 1) * count);
  return (
    <TvScreen>
      <TvHeader eventName={event.name}>
        <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
      </TvHeader>
      <TvBody className="p-0">
        <h1 className="font-display bg-(--brand-blue) border-(--brand-ink) border-b-[0.14em] px-[1em] py-[0.5em] text-[2.4em] font-bold text-balance">
          {t("winnersTabLabel")}
        </h1>
        {/* Keyed by page so each replays its reveal. */}
        <ol key={page % pages} className="grid min-h-0 flex-1 auto-rows-fr">
          {visible.map((winner, index) => (
            <li
              className={`flex min-w-0 items-center gap-[1em] border-b border-(--brand-ink)/20 px-[1em] motion-safe:animate-[tv-row-in_var(--tv-motion-enter)_var(--tv-ease-out)_both] ${winner.rank === 1 ? "bg-(--brand-yellow)" : ""}`}
              style={{ animationDelay: `${(visible.length - 1 - index) * 450}ms` }}
              key={`${winner.challengeId}-${winner.repoId}`}
            >
              <span className="font-display w-[1.5em] text-center text-[3.4em] font-bold">
                {winner.rank}
              </span>
              <div className="min-w-0 flex-1">
                <MarqueeText
                  className="text-[1.4em] opacity-70"
                  text={
                    typeof winner.challengeTitle === "string"
                      ? winner.challengeTitle
                      : winner.challengeTitle[language]
                  }
                />
                <MarqueeText
                  className="font-display text-[2.6em] font-bold"
                  text={winner.repoName}
                />
              </div>
            </li>
          ))}
        </ol>
        {pages > 1 && <RotationProgress slot={Math.floor(now / 15000)} periodMs={15000} />}
      </TvBody>
    </TvScreen>
  );
}
