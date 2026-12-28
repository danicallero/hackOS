import { useCallback, useEffect, useRef, useState } from "react";
import { toError } from "@/lib/to-error";

/** One response of an opt-in paged list; an API without paging sends no `total`. */
export interface Page<T> {
  items: T[];
  total?: number;
  /** The query these rows answer, so a new search never appends to the previous one. */
  query?: string;
}

export type FetchPage<P> = (offset: number, limit: number, signal?: AbortSignal) => Promise<P>;

export const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const END_DISTANCE = 320;

/** Reads `count` rows from the start, so a revalidation keeps every row already on screen. */
export async function fetchWindow<T, P extends Page<T>>(
  fetchPage: FetchPage<P>,
  count: number,
  signal?: AbortSignal,
  maxPageSize = MAX_PAGE_SIZE,
): Promise<P> {
  let first: P | null = null;
  let items: T[] = [];
  for (;;) {
    const limit = Math.min(maxPageSize, count - items.length);
    const page = await fetchPage(items.length, limit, signal);
    first ??= page;
    items = [...items, ...page.items];
    if (page.total === undefined) return { ...first, items, total: undefined };
    if (page.items.length < limit) return { ...first, items, total: items.length };
    if (items.length >= Math.min(count, page.total)) return { ...first, items, total: page.total };
  }
}

interface ListResource<P> {
  data: P | null;
  setData: (updater: (current: P | null) => P | null) => void;
}

/**
 * The fetcher a resource hook reads an opt-in paged list with: it covers every row loaded
 * so far, and a new `query` starts again from the first page.
 */
export function usePageWindow<T, P extends Page<T>>(
  fetchPage: FetchPage<P>,
  query = "",
  /** The most rows the route answers with in one request. */
  maxPageSize = MAX_PAGE_SIZE,
) {
  const extent = useRef({ query, count: PAGE_SIZE });
  if (extent.current.query !== query) extent.current = { query, count: PAGE_SIZE };
  const fetcher = useCallback(
    async (signal?: AbortSignal): Promise<P> => ({
      ...(await fetchWindow<T, P>(fetchPage, extent.current.count, signal, maxPageSize)),
      query,
    }),
    [fetchPage, query, maxPageSize],
  );
  return { fetcher, fetchPage, query, extent };
}

/**
 * Infinite scroll over a `usePageWindow` list. The resource hook reading it keeps owning
 * loading, errors, caching and revalidation; this adds the following pages to it.
 */
export function useInfiniteList<T, P extends Page<T>>({
  window: { fetchPage, query, extent },
  resource: { data, setData },
  keyOf,
  exhaust = false,
}: {
  window: ReturnType<typeof usePageWindow<T, P>>;
  resource: ListResource<P>;
  keyOf: (item: T) => string | number;
  /** Load every page: for filters and orders only the app can apply. */
  exhaust?: boolean;
}) {
  const current = data && (data.query ?? "") === query ? data : null;
  if (current) extent.current.count = Math.max(PAGE_SIZE, current.items.length);
  const hasMore = current?.total !== undefined && current.items.length < current.total;

  const latestQuery = useRef(query);
  latestQuery.current = query;
  const inFlight = useRef<{ query: string } | null>(null);
  const [status, setStatus] = useState<{ query: string; loading: boolean; error: Error | null }>({
    query,
    loading: false,
    error: null,
  });
  const loadingMore = status.query === query && status.loading;
  const moreError = status.query === query ? status.error : null;

  const loadMore = useCallback(async () => {
    if (!current || !hasMore || inFlight.current?.query === query) return;
    const request = { query };
    inFlight.current = request;
    setStatus({ query, loading: true, error: null });
    const offset = current.items.length;
    let error: Error | null = null;
    try {
      const page = await fetchPage(offset, PAGE_SIZE);
      if (latestQuery.current !== query) return;
      setData((previous) => {
        if (!previous || (previous.query ?? "") !== query || previous.items.length !== offset) {
          return previous;
        }
        const seen = new Set(previous.items.map(keyOf));
        const added = page.items.filter((item) => !seen.has(keyOf(item)));
        const items = [...previous.items, ...added];
        const ended = page.items.length < PAGE_SIZE || added.length === 0;
        return { ...previous, items, total: ended ? items.length : page.total };
      });
    } catch (cause) {
      error = toError(cause);
    } finally {
      if (inFlight.current === request) inFlight.current = null;
      if (latestQuery.current === query) setStatus({ query, loading: false, error });
    }
  }, [current, hasMore, query, fetchPage, keyOf, setData]);

  useEffect(() => {
    if (exhaust && hasMore && !loadingMore && !moreError) void loadMore();
  }, [exhaust, hasMore, loadingMore, moreError, loadMore]);

  /** The automatic trigger: a failed page waits for Retry instead of looping. */
  const onEndReached = useCallback(() => {
    if (!moreError) void loadMore();
  }, [moreError, loadMore]);

  return { hasMore, loadingMore, moreError, loadMore, onEndReached };
}

/** `onEndReached` for a `ScrollView`, including content too short to scroll. */
export function useEndReached(onEndReached?: () => void) {
  const size = useRef({ content: 0, viewport: 0, offset: 0 });
  const check = () => {
    const { content, viewport, offset } = size.current;
    if (content > 0 && viewport > 0 && content - offset - viewport <= END_DISTANCE) {
      onEndReached?.();
    }
  };
  return {
    onScroll: (event: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      size.current = {
        content: contentSize.height,
        viewport: layoutMeasurement.height,
        offset: contentOffset.y,
      };
      check();
    },
    onContentSizeChange: (_width: number, height: number) => {
      size.current.content = height;
      check();
    },
    onLayout: (event: { nativeEvent: { layout: { height: number } } }) => {
      size.current.viewport = event.nativeEvent.layout.height;
      check();
    },
    scrollEventThrottle: 16,
  };
}
