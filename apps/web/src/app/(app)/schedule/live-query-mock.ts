import { vi } from "vitest";

/** Stands in for `@/hooks/use-live-query`, answering each sponsor read model by its key. */
export const query = {
  data: null as unknown,
  instructions: null as unknown,
  others: null as unknown,
  /** Each company's workspace, by id, where a test acts for several. */
  companies: null as Record<number, unknown> | null,
  refetch: vi.fn(),
};

export function useLiveQuery(
  _fetcher: unknown,
  _scope: unknown,
  _events: unknown,
  { resourceKey }: { resourceKey: (string | number)[] },
) {
  const byKey: Record<string, unknown> = {
    "sponsor-pages": query.instructions,
    "sponsor-activities": query.others,
  };
  const company = query.companies && resourceKey[0] === "sponsor-slots" ? resourceKey[1] : null;
  return {
    data:
      company !== null && query.companies
        ? query.companies[company as number]
        : resourceKey[0] in byKey
          ? byKey[resourceKey[0] as string]
          : query.data,
    error: null,
    refetch: query.refetch,
  };
}
