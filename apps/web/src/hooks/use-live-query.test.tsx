import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const stream = vi.hoisted(() => ({
  onEvent: undefined as undefined | ((e: unknown) => void),
  connected: true,
  hasConnected: true,
}));
vi.mock("@/lib/use-event-source", () => ({
  useEventSource: (_scope: string, opts: { onEvent: (e: unknown) => void }) => {
    stream.onEvent = opts.onEvent;
    return { connected: stream.connected, hasConnected: stream.hasConnected };
  },
}));

import { ApiError } from "@/lib/api";
import { invalidateServerState, resetServerStateForTests } from "@/lib/server-state";
import { setupReactRoot } from "@/test/react-root";
import { useLiveQuery } from "./use-live-query";

type Result = ReturnType<typeof useLiveQuery<{ n: number }>>;

describe("useLiveQuery stale data (#1012)", () => {
  let container: HTMLDivElement;
  let root: Root;
  let result: Result;
  const fetcher = vi.fn<() => Promise<{ n: number }>>();

  function Harness() {
    result = useLiveQuery(fetcher, "scope", ["changed"], { resourceKey: ["stale-test"] });
    return null;
  }

  async function settle(ms = 0) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  async function mountLoaded() {
    fetcher.mockResolvedValueOnce({ n: 1 });
    await act(async () => {
      root.render(createElement(Harness));
    });
    await settle();
    expect(result.data).toEqual({ n: 1 });
  }

  async function emitEvent() {
    await act(async () => {
      stream.onEvent?.({});
    });
    await settle(200);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    resetServerStateForTests();
    fetcher.mockReset();
    stream.connected = true;
    stream.hasConnected = true;
    container = document.createElement("div");
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it("keeps the data, flips stale on, and backs off until a read succeeds", async () => {
    await mountLoaded();
    const rateLimited = new ApiError(429, "rate_limited", "Slow down");

    fetcher.mockRejectedValueOnce(rateLimited);
    await emitEvent();
    expect(result.data).toEqual({ n: 1 });
    expect(result.stale).toBe(true);
    expect(result.error).toBeNull();

    // First retry after 5 s fails again; the next waits 10 s.
    fetcher.mockRejectedValueOnce(rateLimited);
    await settle(5_000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    fetcher.mockResolvedValueOnce({ n: 2 });
    await settle(9_000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    await settle(1_000);
    expect(fetcher).toHaveBeenCalledTimes(4);

    expect(result.data).toEqual({ n: 2 });
    expect(result.stale).toBe(false);
    expect(result.error).toBeNull();
  });

  it("paints a first read slower than the gap between events, and keeps refreshing (H55)", async () => {
    let n = 0;
    fetcher.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ n: ++n }), 400)),
    );
    await act(async () => {
      root.render(createElement(Harness));
    });
    for (let elapsed = 0; elapsed < 5_000; elapsed += 100) {
      await act(async () => stream.onEvent?.({}));
      await settle(100);
      if (elapsed === 500) expect(result.data).toEqual({ n: 1 });
    }
    expect(result.loading).toBe(false);
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(6);
  });

  it("surfaces a 404 over loaded data and does not retry it", async () => {
    await mountLoaded();
    fetcher.mockRejectedValueOnce(new ApiError(404, "not_found", "gone"));
    await emitEvent();
    expect(result.error).toBeInstanceOf(ApiError);
    expect(result.stale).toBe(false);
    await settle(60_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reports a failed first read as an error, not as stale", async () => {
    fetcher.mockRejectedValueOnce(new ApiError(500, "boom", "boom"));
    await act(async () => {
      root.render(createElement(Harness));
    });
    await settle();
    expect(result.data).toBeNull();
    expect(result.error).toBeInstanceOf(ApiError);
    expect(result.stale).toBe(false);
  });

  it("exposes whether the stream has connected before", async () => {
    stream.connected = false;
    stream.hasConnected = false;
    fetcher.mockResolvedValueOnce({ n: 1 });
    await act(async () => {
      root.render(createElement(Harness));
    });
    await settle();
    expect(result.connected).toBe(false);
    expect(result.hasConnected).toBe(false);

    stream.connected = false;
    stream.hasConnected = true;
    await act(async () => {
      root.render(createElement(Harness));
    });
    expect(result.connected).toBe(false);
    expect(result.hasConnected).toBe(true);
  });
});

describe("a read that starts or ends late (#2120)", () => {
  const dom = setupReactRoot();
  const rooms = new Map<string, Result>();
  const reads: number[] = [];
  const versions: Record<number, number> = {};

  function Room({ id, name = "view" }: { id: number; name?: string }) {
    rooms.set(
      name,
      useLiveQuery(
        async () => {
          reads.push(id);
          return { n: id * 100 + (versions[id] ?? 0) };
        },
        "scope",
        [],
        { resourceKey: ["late-room", id] },
      ),
    );
    return null;
  }
  const show = (node: ReactNode) => act(async () => dom.root.render(node));

  beforeEach(() => {
    resetServerStateForTests();
    reads.length = 0;
    for (const id of Object.keys(versions)) delete versions[Number(id)];
    stream.connected = true;
  });

  it("never shows or stores one room's data as another's", async () => {
    await show(<Room id={1} />);
    const refetchFirst = rooms.get("view")!.refetch;
    await show(<Room id={2} />);
    versions[1] = 1;
    await act(async () => refetchFirst());
    expect(rooms.get("view")?.data).toEqual({ n: 200 });
    await show(<Room id={1} />);
    expect(rooms.get("view")?.data).toEqual({ n: 101 });
    expect(reads).toEqual([1, 2, 1]);
  });

  it("reaches the view opened after the one that started it closed", async () => {
    await show(<Room key="old" id={1} />);
    const refetchClosed = rooms.get("view")!.refetch;
    await show(<Room key="new" id={1} />);
    versions[1] = 1;
    await act(async () => refetchClosed());
    expect(rooms.get("view")?.data).toEqual({ n: 101 });
  });

  it("reads an invalidated key once for every open view", async () => {
    await show(
      <>
        <Room id={1} name="list" />
        <Room id={1} name="detail" />
      </>,
    );
    reads.length = 0;
    versions[1] = 1;
    await act(async () => invalidateServerState(["late-room", 1]));
    expect(rooms.get("list")?.data).toEqual({ n: 101 });
    expect(rooms.get("detail")?.data).toEqual({ n: 101 });
    expect(reads).toEqual([1]);
  });

  it("does not read twice when whoever invalidates also refetches", async () => {
    await show(<Room id={1} />);
    reads.length = 0;
    await act(async () => {
      invalidateServerState(["late-room", 1]);
      await rooms.get("view")!.refetch();
    });
    expect(reads).toEqual([1]);
  });
});
