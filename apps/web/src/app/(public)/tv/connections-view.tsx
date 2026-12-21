"use client";

import type { TvConnectionsResponse } from "@hackos/shared/tv-connections";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/common/spinner";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useJitteredCallback } from "@/hooks/use-jittered-callback";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG, getTvConnections } from "@/lib/tv";
import { ConnectionsGraph } from "./connections-graph";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { CountdownHeader } from "./live-screen";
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
export function ConnectionsCanvas({ data }: { data: TvConnectionsResponse }) {
  const { t } = useLocale();
  return (
    <ConnectionsGraph
      nodes={data.nodes}
      edges={data.edges}
      label={t("connectionsGraphLabel", {
        people: data.totals.people,
        companies: data.totals.companies,
        connections: data.totals.connections,
      })}
    />
  );
}

/**
 * Full-screen attendee/company connections graph (#934, #935).
 */
export function ConnectionsView({
  event,
  invalidation = 0,
  announcement,
}: {
  event: PublicEvent;
  invalidation?: number;
  /** Active integrated announcement, shown as a bottom-right popup over the graph. */
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const { data, failed } = useTvConnections(invalidation);

  const empty = data !== null && data.nodes.length === 0;

  return (
    // Always the dark wall look: this view paints its own flat canvas, header included.
    <TvScreen className="dark bg-background text-foreground">
      {() => (
        <>
          <TvHeader title={t("modeConnections")} icon={UsersThreeIcon} eventName={event.name}>
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          <TvBody className="relative gap-[1em] p-[1.5em]">
            {!data ? (
              failed ? (
                <TvEmpty text={t("connectionsUnavailable")} />
              ) : (
                <div className="grid flex-1 place-items-center" role="status" aria-busy="true">
                  <Spinner className="size-10" />
                  <span className="sr-only">{t("loadingTvDisplay")}</span>
                </div>
              )
            ) : empty ? (
              <TvEmpty text={t("connectionsEmpty")} />
            ) : (
              <>
                <div className="min-h-0 flex-1">
                  <ConnectionsCanvas data={data} />
                </div>
                {(data.truncated || failed) && (
                  <p className="text-muted-foreground text-[1.1em]">
                    {failed ? t("tvReconnecting") : t("connectionsTruncated")}
                  </p>
                )}
              </>
            )}
            {/* A popup, not a band: the graph owns the whole screen, so the
                notice floats over its bottom-right corner on an opaque plate. */}
            {announcement && (
              <div
                data-testid="connections-announcement"
                role="status"
                className="bg-background absolute right-[1.5em] bottom-[1.5em] z-raised w-[26em] max-w-[45%] rounded-[0.6em] shadow-[0_0.4em_1.6em_rgba(0,0,0,0.6)]"
              >
                <EmbeddedAnnouncement announcement={announcement} compact />
              </div>
            )}
          </TvBody>
        </>
      )}
    </TvScreen>
  );
}
