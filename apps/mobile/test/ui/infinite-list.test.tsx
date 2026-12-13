import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useCallback, useEffect, useState } from "react";
import {
  type FetchPage,
  fetchWindow,
  type Page,
  useInfiniteList,
  usePageWindow,
} from "@/lib/use-infinite-list";

type Row = { id: number };
const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: from + index }));
const paged =
  (total: number) =>
  async (offset: number, limit: number): Promise<Page<Row>> => ({
    items: rows(offset, Math.max(0, Math.min(limit, total - offset))),
    total,
  });
const keyOf = (row: Row) => row.id;

function useResource(fetcher: () => Promise<Page<Row>>) {
  const [data, setData] = useState<Page<Row> | null>(null);
  const load = useCallback(async () => setData(await fetcher()), [fetcher]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, setData, load };
}

function useList({
  fetchPage,
  query,
  exhaust,
}: {
  fetchPage: FetchPage<Page<Row>>;
  query?: string;
  exhaust?: boolean;
}) {
  const pages = usePageWindow(fetchPage, query);
  const resource = useResource(pages.fetcher);
  const list = useInfiniteList({ window: pages, resource, keyOf, exhaust });
  return { ...resource, ...list };
}

function renderList(
  fetchPage: (offset: number, limit: number) => Promise<Page<Row>>,
  initial: { query?: string; exhaust?: boolean } = {},
) {
  return renderHook(
    (props: { query?: string; exhaust?: boolean }) => useList({ fetchPage, ...props }),
    { initialProps: initial },
  );
}

describe("useInfiniteList (H50, H63, H65)", () => {
  it("appends pages once each and stops at the total", async () => {
    const fetchPage = jest.fn(paged(120));
    const { result } = await renderList(fetchPage);
    await waitFor(() => expect(result.current.data?.items).toHaveLength(50));
    await act(async () => {
      void result.current.loadMore();
      void result.current.loadMore();
    });
    await waitFor(() => expect(result.current.data?.items).toHaveLength(100));
    await act(async () => result.current.loadMore());
    await act(async () => result.current.loadMore());
    expect(result.current.data?.items).toHaveLength(120);
    expect(result.current.hasMore).toBe(false);
    expect(fetchPage.mock.calls.map(([offset]) => offset)).toEqual([0, 50, 100]);
  });

  it("starts again for a new query and ignores the older page", async () => {
    let release: (page: Page<Row>) => void = () => {};
    const slow = new Promise<Page<Row>>((resolve) => {
      release = resolve;
    });
    const sources = {
      a: (offset: number, limit: number) => (offset === 50 ? slow : paged(120)(offset, limit)),
      b: paged(1),
    };
    const { result, rerender } = await renderHook(
      ({ q }: { q: "a" | "b" }) => useList({ fetchPage: sources[q], query: q }),
      { initialProps: { q: "a" as "a" | "b" } },
    );
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(async () => {
      void result.current.loadMore();
    });
    await rerender({ q: "b" });
    await waitFor(() => expect(result.current.data?.query).toBe("b"));
    await act(async () => release({ items: rows(50, 50), total: 120 }));
    expect(result.current.data?.items).toEqual([{ id: 0 }]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("drains every page while a local filter needs them", async () => {
    const { result } = await renderList(paged(130), { exhaust: true });
    await waitFor(() => expect(result.current.data?.items).toHaveLength(130));
  });

  it("takes an API without paging as the whole list", async () => {
    const fetchPage = jest.fn(async () => ({ items: rows(0, 80) }));
    const { result } = await renderList(fetchPage);
    await waitFor(() => expect(result.current.data?.items).toHaveLength(80));
    await act(async () => result.current.loadMore());
    expect(result.current.hasMore).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("keeps the failed page retryable without looping", async () => {
    let failing = true;
    const fetchPage = jest.fn(async (offset: number, limit: number) => {
      if (offset > 0 && failing) throw new Error("down");
      return paged(60)(offset, limit);
    });
    const { result } = await renderList(fetchPage);
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(async () => result.current.onEndReached());
    expect(result.current.moreError?.message).toBe("down");
    await act(async () => result.current.onEndReached());
    expect(fetchPage).toHaveBeenCalledTimes(2);
    failing = false;
    await act(async () => result.current.loadMore());
    expect(result.current.data?.items).toHaveLength(60);
  });

  it("revalidates every loaded row, in pages the API accepts", async () => {
    const fetchPage = jest.fn(paged(500));
    const page = await fetchWindow(fetchPage, 250);
    expect(page.items).toHaveLength(250);
    expect(fetchPage.mock.calls.map(([offset, limit]) => [offset, limit])).toEqual([
      [0, 200],
      [200, 50],
    ]);
  });
});
