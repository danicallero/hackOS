import { afterEach, describe, expect, it, vi } from "vitest";
import {
  expireServerState,
  expireServerStatePrefix,
  invalidateAllServerState,
  invalidateServerState,
  peekServerState,
  readServerState,
  resetServerStateForTests,
  revalidateServerState,
  setServerStateIdentity,
  writeServerState,
} from "./server-state";

afterEach(resetServerStateForTests);

describe("browser server state (#720)", () => {
  it("coalesces concurrent reads for one identity and resource", async () => {
    setServerStateIdentity(7);
    const fetcher = vi.fn(async () => ({ version: 1 }));

    await expect(
      Promise.all([
        readServerState(["judging", "room-view", 3], fetcher),
        readServerState(["judging", "room-view", 3], fetcher),
      ]),
    ).resolves.toEqual([{ version: 1 }, { version: 1 }]);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([
    ["another account signs in", () => setServerStateIdentity(8)],
    ["the edition changes", invalidateAllServerState],
  ])("aborts the read in flight and keeps nothing of it when %s", async (_name, replace) => {
    setServerStateIdentity(7);
    const aborted = vi.fn();
    let resolveOld!: (value: { owner: number }) => void;
    const old = readServerState(
      ["permissions", "roles"],
      (signal) =>
        new Promise((resolve) => {
          resolveOld = resolve;
          signal.addEventListener("abort", aborted);
        }),
    );

    replace();
    expect(aborted).toHaveBeenCalledOnce();
    resolveOld({ owner: 7 });
    await expect(old).resolves.toEqual({ owner: 7 });

    const current = vi.fn(async () => ({ owner: 8 }));
    await expect(readServerState(["permissions", "roles"], current)).resolves.toEqual({ owner: 8 });
    expect(current).toHaveBeenCalledOnce();
  });

  it("forgets what an account read, also for its next session", async () => {
    setServerStateIdentity(7);
    await readServerState(["users"], async () => "private");
    setServerStateIdentity(null);
    setServerStateIdentity(7);
    expect(peekServerState(["users"])).toBeUndefined();
  });

  it("aborts an invalidated request and refetches the exact resource", async () => {
    setServerStateIdentity(7);
    const aborted = vi.fn();
    void readServerState(
      ["judging", "room-view", 3],
      (signal) => new Promise<never>(() => signal.addEventListener("abort", aborted)),
    );
    invalidateServerState(["judging", "room-view", 3]);
    expect(aborted).toHaveBeenCalledOnce();

    const fresh = vi.fn(async () => ({ version: 2 }));
    await expect(readServerState(["judging", "room-view", 3], fresh)).resolves.toEqual({
      version: 2,
    });
    expect(fresh).toHaveBeenCalledOnce();
  });

  it("gives a reader whose request was invalidated the replacement, not the abort (H55)", async () => {
    setServerStateIdentity(7);
    const key = ["users", 5, "presence-timeline"];
    const waiting = readServerState(
      key,
      (signal) =>
        new Promise<string>((_, reject) =>
          signal.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))),
        ),
    );
    invalidateServerState(key);
    const fresh = vi.fn(async () => "fresh");
    await readServerState(key, fresh);
    await expect(waiting).resolves.toBe("fresh");
    expect(fresh).toHaveBeenCalledOnce();
  });

  it("gives a waiting reader the value a mutation wrote (H55)", async () => {
    setServerStateIdentity(7);
    const aborted = vi.fn();
    let resolve!: (value: string) => void;
    const waiting = readServerState(["plan"], (signal) => {
      signal.addEventListener("abort", aborted);
      return new Promise<string>((r) => (resolve = r));
    });
    writeServerState(["plan"], "written");
    expect(aborted).toHaveBeenCalledOnce();
    resolve("older");
    await expect(waiting).resolves.toBe("written");
    expect(peekServerState(["plan"])).toBe("written");
  });

  it("lets an expired read finish and gives later readers a newer one (H55)", async () => {
    setServerStateIdentity(7);
    const aborted = vi.fn();
    let resolve!: (value: string) => void;
    const first = readServerState(["row"], (signal) => {
      signal.addEventListener("abort", aborted);
      return new Promise<string>((r) => (resolve = r));
    });
    expireServerState(["row"]);
    const fresh = vi.fn(async () => "after");
    const later = readServerState(["row"], fresh);
    expect(fresh).not.toHaveBeenCalled();
    resolve("before");
    await expect(first).resolves.toBe("before");
    await expect(later).resolves.toBe("after");
    expect(aborted).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledOnce();
  });

  it("expires a prefix so unmounted views re-read, keeping them paintable", async () => {
    setServerStateIdentity(1);
    await readServerState(["helpdesk", "home", "mine"], async () => "list");
    await readServerState(["helpdesk-other"], async () => "other");
    expireServerStatePrefix(["helpdesk"]);
    const reread = vi.fn(async () => "fresh");
    expect(peekServerState(["helpdesk", "home", "mine"])).toBe("list");
    await expect(readServerState(["helpdesk", "home", "mine"], reread)).resolves.toBe("fresh");
    await expect(readServerState(["helpdesk-other"], reread)).resolves.toBe("other");
    expect(reread).toHaveBeenCalledTimes(1);
  });

  describe("stale-while-revalidate", () => {
    it("peeks settled data past the TTL and never starts a request", async () => {
      vi.useFakeTimers();
      try {
        setServerStateIdentity(7);
        const key = ["challenges", "all"];
        expect(peekServerState(key)).toBeUndefined();
        await readServerState(key, async () => ["a"]);
        vi.advanceTimersByTime(60_000);
        expect(peekServerState(key)).toEqual(["a"]);

        const refetch = vi.fn(async () => ["b"]);
        await expect(readServerState(key, refetch)).resolves.toEqual(["b"]);
        expect(refetch).toHaveBeenCalledOnce();

        vi.advanceTimersByTime(6 * 60_000);
        expect(peekServerState(key)).toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps the previous value peekable while revalidating, then replaces it", async () => {
      setServerStateIdentity(7);
      const key = ["enterprises"];
      await readServerState(key, async () => ["old"]);
      let resolve!: (v: string[]) => void;
      const pending = revalidateServerState(key, () => new Promise<string[]>((r) => (resolve = r)));
      expect(peekServerState(key)).toEqual(["old"]);
      resolve(["new"]);
      await pending;
      expect(peekServerState(key)).toEqual(["new"]);
    });

    it("revalidate bypasses a fresh value but joins an in-flight read", async () => {
      setServerStateIdentity(7);
      const key = ["users", ""];
      await readServerState(key, async () => 1);
      const fetcher = vi.fn(async () => 2);
      await Promise.all([revalidateServerState(key, fetcher), revalidateServerState(key, fetcher)]);
      expect(fetcher).toHaveBeenCalledOnce();
      expect(peekServerState(key)).toBe(2);
    });

    it("drops peekable data on invalidation and identity change", async () => {
      setServerStateIdentity(7);
      const key = ["applications"];
      await readServerState(key, async () => "x");
      invalidateServerState(key);
      expect(peekServerState(key)).toBeUndefined();
      await readServerState(key, async () => "y");
      setServerStateIdentity(8);
      expect(peekServerState(key)).toBeUndefined();
    });
  });
});
