"use client";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useMemo } from "react";
import { api } from "@/lib/api";
import { PUBLIC_REFRESH_JITTER_MS } from "./refresh-jitter";
import { useLiveQuery } from "./use-live-query";

interface PublishedWinner {
  challengeId: number;
  challengeTitle: string | Record<string, string>;
  repoId: number;
  repoName: string;
}

const NO_WINNERS: PublishedWinner[] = [];

/**
 * H60: public screens use only the published projection. A failed read is `error`,
 * never "no winners". The answer comes by place, which no public screen tells, so the list is
 * put in order of name.
 */
export function usePublishedWinners(path: string): {
  winners: PublishedWinner[];
  error: unknown;
  loading: boolean;
  refetch: () => Promise<unknown>;
} {
  const { data, error, loading, refetch } = useLiveQuery(
    (signal) =>
      api.get<{ winners?: PublishedWinner[] }>(path, {
        cache: "no-store",
        credentials: "include",
        signal,
      }),
    REALTIME_SCOPES.PUBLIC_TV,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["public-winners", path], jitterMs: PUBLIC_REFRESH_JITTER_MS },
  );
  const winners = useMemo(
    () => data?.winners?.toSorted((a, b) => a.repoName.localeCompare(b.repoName)) ?? NO_WINNERS,
    [data],
  );
  return { winners, error, loading, refetch: () => refetch() };
}
