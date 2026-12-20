import { vi } from "vitest";

const EMPTY_PAGE = { body: {}, shared: false, dueDate: null };

/** Stands in for `@/hooks/use-live-query`, answering each sponsor read model by its key. */
export const query = {
  data: null as unknown,
  instructions: null as unknown,
  others: null as unknown,
  refetch: vi.fn(),
};

export function useLiveQuery(
  _fetcher: unknown,
  _scope: unknown,
  _events: unknown,
  { resourceKey, enabled = true }: { resourceKey: string[]; enabled?: boolean },
) {
  const byKey: Record<string, unknown> = {
    // The API always answers with a page; an unset one has an empty body.
    "sponsor-pages": enabled ? (query.instructions ?? EMPTY_PAGE) : null,
    "sponsor-activities": query.others,
  };
  return {
    data: resourceKey[0] in byKey ? byKey[resourceKey[0] as string] : query.data,
    error: null,
    refetch: query.refetch,
  };
}
