"use client";

import type { TvConnectionsResponse } from "@hackos/shared/tv-connections";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/common/spinner";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useJitteredCallback } from "@/hooks/use-jittered-callback";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG, getTvConnections } from "@/lib/tv";
import { ConnectionsGraph, STEP_MS } from "./connections-graph";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { CountdownHeader } from "./live-screen";
import { RotationProgress } from "./rotation-progress";
import { compactNumber, TvBlock } from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";

/** Poll window; each cycle waits a random time inside it so screens drift apart. */
export const CONNECTIONS_POLL_MIN_MS = 15_000;
export const CONNECTIONS_POLL_MAX_MS = 30_000;
/** SSE invalidations spread over this window and never refetch more often than the floor. */
const INVALIDATION_JITTER_MS = 3_000;
const MIN_REFETCH_MS = 5_000;

/**
 * The graph snapshot, shared by the full-screen mode and the live screen's
 * panel. Keeps the last good snapshot when a poll fails, so an unattended wall
 * never goes blank; `invalidation` changes whenever the public TV stream
 * signals a change.
 */
export function useTvConnections(invalidation = 0) {
  const [data, setData] = useState<TvConnectionsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const lastFetch = useRef(0);

  const load = useCallback(async () => {
    lastFetch.current = Date.now();
    try {
      const next = await getTvConnections();
      setData(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const cycle = () => {
      const delay =
        CONNECTIONS_POLL_MIN_MS +
        Math.random() * (CONNECTIONS_POLL_MAX_MS - CONNECTIONS_POLL_MIN_MS);
      timer = setTimeout(async () => {
        await load();
        if (!cancelled) cycle();
      }, delay);
    };
    void load();
    cycle();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load]);

  const refreshSoon = useJitteredCallback(() => {
    if (Date.now() - lastFetch.current >= MIN_REFETCH_MS) void load();
  }, INVALIDATION_JITTER_MS);
  const firstInvalidation = useRef(invalidation);
  useEffect(() => {
    if (invalidation !== firstInvalidation.current) refreshSoon();
  }, [invalidation, refreshSoon]);

  return { data, failed };
}

/** The graph itself with its accessible label, for any block that has a box for it. */
export function ConnectionsCanvas({
  data,
  onStep,
}: {
  data: TvConnectionsResponse;
  onStep?: Parameters<typeof ConnectionsGraph>[0]["onStep"];
}) {
  const { t } = useLocale();
  return (
    <ConnectionsGraph
      nodes={data.nodes}
      edges={data.edges}
      onStep={onStep}
      label={t("connectionsGraphLabel", {
        people: data.totals.people,
        companies: data.totals.companies,
        connections: data.totals.connections,
      })}
    />
  );
}

/** What the marks mean and how many of each there are: the graph itself carries no text. */
function Legend({ totals }: { totals: TvConnectionsResponse["totals"] }) {
  const { t } = useLocale();
  const rows = [
    [
      <span key="p" className="size-[0.9em] rounded-full bg-(--brand-blue)" />,
      t("connectionsTotalPeople"),
      totals.people,
    ],
    [
      <span
        key="c"
        className="h-[0.9em] w-[1.5em] border-[0.14em] border-(--brand-ink) bg-(--brand-cream)"
      />,
      t("connectionsTotalCompanies"),
      totals.companies,
    ],
    [
      <span key="l" className="h-[0.18em] w-[1.5em] bg-(--brand-blue)" />,
      t("connectionsTotalLinks"),
      totals.connections,
    ],
  ] as const;
  return (
    <ul className="absolute bottom-[1.5em] left-[1.5em] flex gap-[2em] border-[0.14em] border-(--brand-ink) bg-(--brand-cream) px-[1.2em] py-[0.7em] text-(--brand-ink)">
      {rows.map(([swatch, label, value]) => (
        <li key={label} className="flex items-center gap-[0.6em] text-[1.5em] font-semibold">
          {swatch}
          <span>{label}</span>
          <span className="font-display font-bold">{compactNumber(value)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Full-screen attendee/company connections graph (#934, #935): the graph owns the
 * screen, with a legend for what the marks are and a strip for the tour's turn.
 */
export function ConnectionsView({
  event,
  invalidation = 0,
  announcement,
}: {
  event: PublicEvent;
  invalidation?: number;
  /** Active integrated announcement, shown as a bottom-right plate over the graph. */
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const { data, failed } = useTvConnections(invalidation);
  const [focus, setFocus] = useState({ slot: 0, rotates: false });
  const onStep = useCallback(
    (next: { slot: number; rotates: boolean }) =>
      setFocus((current) =>
        current.slot === next.slot && current.rotates === next.rotates ? current : next,
      ),
    [],
  );
  const empty = data !== null && data.nodes.length === 0;

  return (
    <TvScreen>
      <TvHeader title={t("modeConnections")} icon={UsersThreeIcon} eventName={event.name}>
        <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
      </TvHeader>
      <TvBody className="p-0">
        <TvBlock
          tone="ink"
          className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        >
          <div className="relative min-h-0 flex-1">
            {!data ? (
              failed ? (
                <TvEmpty text={t("connectionsUnavailable")} />
              ) : (
                <div className="grid size-full place-items-center" role="status" aria-busy="true">
                  <Spinner className="size-10" />
                  <span className="sr-only">{t("loadingTvDisplay")}</span>
                </div>
              )
            ) : empty ? (
              <div className="grid size-full place-content-center justify-items-center gap-[1.2em] text-center text-(--brand-cream)">
                <UsersThreeIcon
                  aria-hidden="true"
                  weight="duotone"
                  className="size-[8em] text-(--brand-blue)"
                />
                <p className="font-display text-[3.4em] leading-[1.1] font-bold">
                  {t("connectionsEmpty")}
                </p>
              </div>
            ) : (
              <>
                <ConnectionsCanvas data={data} onStep={onStep} />
                <Legend totals={data.totals} />
              </>
            )}
            {failed && data && (
              <p className="absolute top-[1em] right-[1.5em] text-[1.1em] text-(--brand-cream)">
                {t("tvReconnecting")}
              </p>
            )}
            {announcement && (
              <div
                data-testid="connections-announcement"
                role="status"
                className="z-raised absolute right-[1.5em] bottom-[1.5em] w-[26em] max-w-[45%] border-[0.14em] border-(--brand-ink) bg-(--brand-cream) text-(--brand-ink)"
              >
                <EmbeddedAnnouncement announcement={announcement} compact />
              </div>
            )}
          </div>
          {focus.rotates && (
            <RotationProgress
              slot={focus.slot}
              periodMs={STEP_MS}
              className="h-[0.35em] shrink-0 bg-(--brand-cream)/15"
            />
          )}
        </TvBlock>
      </TvBody>
    </TvScreen>
  );
}
