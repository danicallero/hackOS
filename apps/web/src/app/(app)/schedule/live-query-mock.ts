import { vi } from "vitest";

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
  { resourceKey }: { resourceKey: string[] },
) {
  const byKey: Record<string, unknown> = {
    "sponsor-pages": query.instructions,
    "sponsor-activities": query.others,
  };
  return {
    data: resourceKey[0] in byKey ? byKey[resourceKey[0] as string] : query.data,
    error: null,
    refetch: query.refetch,
  };
}
