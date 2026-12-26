import { vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const EMPTY_PAGE = { body: {}, shared: false, dueDate: null };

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
    "sponsor-pages": enabled ? (query.instructions ?? EMPTY_PAGE) : null,
    "sponsor-activities": query.others,
  };
  return {
    data: resourceKey[0] in byKey ? byKey[resourceKey[0] as string] : query.data,
    error: null,
    refetch: query.refetch,
  };
}

export const useLiveReload = () => undefined;
