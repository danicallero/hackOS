import { useMemo } from "react";
import { useHeldList } from "@/hooks/use-held-list";
import {
  compareScheduleItems,
  filterScheduleItems,
  type SponsorshipState,
  sponsorshipStates,
} from "./schedule-model";

/** The programme under the toolbar's search and filters, in time order (H59). */
export function useScheduleList(
  items: Parameters<typeof filterScheduleItems>[0] | null,
  {
    sponsorFilter,
    ...filters
  }: Parameters<typeof filterScheduleItems>[1] & { sponsorFilter: ReadonlySet<SponsorshipState> },
) {
  const { query, audienceFilter, everyoneFilter, kindFilter } = filters;
  const filtered = useMemo(
    () =>
      items
        ? filterScheduleItems(items, { query, audienceFilter, everyoneFilter, kindFilter }).filter(
            (item) =>
              sponsorFilter.size === 0 ||
              sponsorshipStates(item).some((state) => sponsorFilter.has(state)),
          )
        : [],
    [items, query, audienceFilter, everyoneFilter, kindFilter, sponsorFilter],
  );
  // H55: a cell edit that stops matching the filters keeps its row.
  const held = useHeldList(filtered, (item) => item.id, {
    scope: JSON.stringify([
      query,
      [...audienceFilter],
      everyoneFilter,
      [...kindFilter],
      [...sponsorFilter],
    ]),
    source: items ?? [],
  });
  return useMemo(() => [...held.items].sort(compareScheduleItems), [held.items]);
}
