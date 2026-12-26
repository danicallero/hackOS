"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { MergeRequest, MergeValue } from "@/lib/library-merge";
import { useServerResource } from "./use-server-resource";

type Groups = readonly (readonly number[])[];

const groupsOfAtLeastTwo = (groups: Groups, keep: (id: number) => boolean): Groups =>
  groups.map((group) => group.filter(keep)).filter((group) => group.length > 1);

/**
 * H12, H16, H61: the groups a library suggests to merge, and the review that goes through them.
 * `values` is null until the library has loaded.
 */
export function useDuplicateReview(
  path: string,
  values: readonly MergeValue[] | null,
  reloadValues: () => void,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const suggestions = useServerResource(
    ["library-duplicates", path],
    async (signal) => (await api.get<{ groups: Groups }>(`${path}/duplicates`, { signal })).groups,
    { enabled },
  );
  const { refresh } = suggestions;
  const names = useMemo(
    () => values && JSON.stringify(values.map(({ id, name }) => [id, name])),
    [values],
  );
  const suggestedFor = useRef<string | null>(null);
  useEffect(() => {
    if (names === null || names === suggestedFor.current) return;
    if (suggestedFor.current !== null) refresh();
    suggestedFor.current = names;
  }, [names, refresh]);

  const alive = useMemo(() => new Set(values?.map((value) => value.id)), [values]);
  const groups = useMemo(
    () => groupsOfAtLeastTwo(suggestions.data ?? [], (id) => alive.has(id)),
    [suggestions.data, alive],
  );
  const [opened, setOpened] = useState<{ groups: Groups; position: number } | null>(null);
  const reviewing = useMemo(
    () => groupsOfAtLeastTwo(opened?.groups ?? [], (id) => alive.has(id)),
    [opened?.groups, alive],
  );
  const position = Math.min(opened?.position ?? 0, reviewing.length - 1);
  const current = reviewing[position];
  const request = useMemo<MergeRequest | null>(
    () => (current ? { ids: current, suggested: true } : null),
    [current],
  );

  function moveOn(gone: readonly number[] = []) {
    const next = groupsOfAtLeastTwo(
      reviewing.filter((group) => group !== current),
      (id) => !gone.includes(id),
    );
    setOpened(next.length > 0 ? { groups: next, position } : null);
  }
  async function dismiss() {
    if (!current) return;
    try {
      await api.post(`${path}/duplicates/dismiss`, { ids: current });
      suggestions.mutate(groups.filter((group) => group.join() !== current.join()));
      moveOn();
    } catch (error) {
      reloadValues();
      throw error;
    } finally {
      refresh();
    }
  }

  return {
    /** The first read is still running; the library waits for it so the notice never pushes it. */
    loading: suggestions.loading,
    error: suggestions.error,
    reload: suggestions.reload,
    count: groups.length,
    open: () => setOpened({ groups, position: 0 }),
    request,
    review: request
      ? {
          position,
          total: reviewing.length,
          onMove: (next: number) => setOpened({ groups: reviewing, position: next }),
          onDismiss: dismiss,
        }
      : undefined,
    onMerged: moveOn,
    close: () => setOpened(null),
  };
}
