"use client";

import {
  namedPeople,
  type Section,
  type TvConnectionsResponse,
} from "@hackos/shared/tv-connections";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { LinkSimpleIcon } from "@phosphor-icons/react/dist/csr/LinkSimple";
import {
  UsersThreeIcon as PeopleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/dist/csr/UsersThree";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/common/spinner";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useJitteredCallback } from "@/hooks/use-jittered-callback";
import { useLocale } from "@/lib/i18n";
import { DEFAULT_LIVE_CONFIG, getTvConnections } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { ConnectionsGraph, STEP_MS } from "./connections-graph";
import { CountUp } from "./count-up";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
import { compactNumber, TvBlock, TvMarkIcon } from "./tv-blocks";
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

const _TOP_ROWS = 6;

function Totals({ totals }: { totals: TvConnectionsResponse["totals"] }) {
  const { t } = useLocale();
  const rows = [
    [PeopleIcon, t("connectionsTotalPeople"), totals.people],
    [BuildingsIcon, t("connectionsTotalCompanies"), totals.companies],
    [LinkSimpleIcon, t("connectionsTotalLinks"), totals.connections],
  ] as const;
  return (
    <TvBlock tone="cream" className="shrink-0 border-b-[0.14em] border-(--brand-ink)">
      {rows.map(([icon, label, value]) => (
        <div
          key={label}
          className="grid grid-cols-[3em_minmax(0,1fr)] items-center gap-x-[0.8em] px-[1.5em] py-[0.5em]"
        >
          <TvMarkIcon icon={icon} label={label} />
          <CountUp
            value={value}
            format={compactNumber}
            className="font-display text-[3.6em] leading-[1.05] font-bold"
          />
        </div>
      ))}
    </TvBlock>
  );
}

/** Who the camera is on: the named people of the lit group, or the best-connected companies in the overview. */
function Spotlight({
  data,
  section,
  slot,
  rotates,
  portrait,
}: {
  data: TvConnectionsResponse;
  section: Section | null;
  slot: number;
  rotates: boolean;
  portrait: boolean;
}) {
  const { t } = useLocale();
  const rows = useMemo(() => {
    const byId = new Map(data.nodes.map((node) => [node.id, node]));
    const limit = portrait ? 5 : 7;
    const picked = section
      ? namedPeople(section).map((id) => byId.get(id))
      : data.nodes.filter((node) => node.kind === "company").sort((a, b) => b.degree - a.degree);
    return picked
      .filter((node): node is NonNullable<typeof node> => Boolean(node?.label))
      .slice(0, limit);
  }, [data.nodes, section, portrait]);
  return (
    <TvBlock tone="blue" className="flex min-h-0 flex-1 flex-col">
      <ol key={slot} className="min-h-0 flex-1 px-[1.5em] py-[0.6em]">
        {rows.map((node, index) => (
          <li
            key={node.id}
            style={{ animationDelay: `${index * 60}ms` }}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[1em] py-[0.35em] motion-safe:animate-[tv-row-in_var(--tv-motion-enter)_var(--tv-ease-out)_both]"
          >
            <span className="font-display min-w-0 text-[1.9em] font-bold">
              <MarqueeText text={node.label ?? ""} />
            </span>
            <CountUp value={node.degree} className="font-display text-[1.9em] font-bold" />
          </li>
        ))}
      </ol>
      {rotates && (
        <RotationProgress
          slot={slot}
          periodMs={STEP_MS}
          className="h-[0.35em] shrink-0 bg-(--brand-ink)/15"
        />
      )}
      <span className="sr-only">{t("modeConnections")}</span>
    </TvBlock>
  );
}

/**
 * Full-screen attendee/company connections graph (#934, #935): the graph on an ink block
 * beside the totals and whoever the camera is on.
 */
export function ConnectionsView({
  event,
  invalidation = 0,
  announcement,
}: {
  event: PublicEvent;
  invalidation?: number;
  /** Active integrated announcement; it takes the spotlight's place in the side column. */
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const { data, failed } = useTvConnections(invalidation);
  const [focus, setFocus] = useState<{
    section: Section | null;
    slot: number;
    rotates: boolean;
  }>({ section: null, slot: 0, rotates: false });
  const empty = data !== null && data.nodes.length === 0;

  return (
    <TvScreen>
      {({ portrait }) => (
        <>
          <TvHeader title={t("modeConnections")} icon={UsersThreeIcon} eventName={event.name}>
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          <TvBody className="p-0">
            <div
              className={cn(
                "grid min-h-0 flex-1",
                portrait ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_28em]",
              )}
            >
              <TvBlock tone="ink" className="relative min-h-0 min-w-0 overflow-hidden">
                {!data ? (
                  failed ? (
                    <TvEmpty text={t("connectionsUnavailable")} />
                  ) : (
                    <div
                      className="grid size-full place-items-center"
                      role="status"
                      aria-busy="true"
                    >
                      <Spinner className="size-10" />
                      <span className="sr-only">{t("loadingTvDisplay")}</span>
                    </div>
                  )
                ) : empty ? (
                  <TvEmpty text={t("connectionsEmpty")} />
                ) : (
                  <ConnectionsCanvas data={data} onStep={setFocus} />
                )}
              </TvBlock>
              <aside
                className={cn(
                  "flex min-h-0 min-w-0 flex-col border-(--brand-ink)",
                  portrait ? "grid grid-cols-2 border-t-[0.14em]" : "border-l-[0.14em]",
                )}
              >
                <Totals totals={data?.totals ?? { people: 0, companies: 0, connections: 0 }} />
                {announcement ? (
                  <div
                    data-testid="connections-announcement"
                    role="status"
                    className="min-h-0 flex-1"
                  >
                    <EmbeddedAnnouncement announcement={announcement} compact />
                  </div>
                ) : (
                  data &&
                  !empty && (
                    <Spotlight
                      data={data}
                      section={focus.section}
                      slot={focus.slot}
                      rotates={focus.rotates}
                      portrait={portrait}
                    />
                  )
                )}
                {failed && data && (
                  <p className="shrink-0 px-[1.5em] py-[0.5em] text-[1.1em]">
                    {t("tvReconnecting")}
                  </p>
                )}
              </aside>
            </div>
          </TvBody>
        </>
      )}
    </TvScreen>
  );
}
