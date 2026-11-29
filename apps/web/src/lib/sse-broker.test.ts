import { domainScope, REALTIME_LIMITS, REALTIME_SCOPES, reviewScope } from "@hackos/shared/events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRealtimeFetch } from "@/test/sse-test-fixture";
import { physicalSseConnectionStats } from "./realtime-telemetry";
import { setSseIdentity, subscribeToSse } from "./sse-broker";

const origin = "https://api.test";
const mux = `${origin}/api/realtime/stream`;
let fixture: ReturnType<typeof mockRealtimeFetch>;
const disposers: (() => void)[] = [];
const subscribe = (scope: string, options: Parameters<typeof subscribeToSse>[2] = {}) => {
  const dispose = subscribeToSse(scope, origin, options);
  disposers.push(dispose);
  return dispose;
};
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("multiplexed SSE broker (#892)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setSseIdentity(null, origin);
    setSseIdentity(101, origin);
    fixture = mockRealtimeFetch();
  });
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    setSseIdentity(null, origin);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("coalesces unrelated topics and inconsistent component identity keys into one socket", async () => {
    const personal = vi.fn();
    const queue = vi.fn();
    const sponsors = vi.fn();
    const first = subscribe(REALTIME_SCOPES.PERSONAL, { identityKey: "shell", onEvent: personal });
    subscribe(REALTIME_SCOPES.QUEUE, { identityKey: 101, onEvent: queue });
    subscribe(domainScope("sponsors"), { onEvent: sponsors });
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
    expect(fixture.connections[0].url).toBe(`${mux}?scopes=domain%3Asponsors%2Cpersonal%2Cqueue`);
    expect(physicalSseConnectionStats(mux).active).toBe(1);
    fixture.connections[0].emit("personal", 1, "user.notification");
    await settle();
    expect(personal).toHaveBeenCalledOnce();
    expect(queue).not.toHaveBeenCalled();
    expect(sponsors).not.toHaveBeenCalled();
    first();
    // Leaving a scope keeps the open stream (#1494); the union shrinks later.
    expect(fixture.connections[0].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
  });

  it("reference counts identical subscriptions and releases the final reader", async () => {
    const first = subscribe(REALTIME_SCOPES.QUEUE);
    const second = subscribe(REALTIME_SCOPES.QUEUE);
    await vi.advanceTimersByTimeAsync(100);
    first();
    expect(fixture.connections[0].signal.aborted).toBe(false);
    second();
    expect(fixture.connections[0].signal.aborted).toBe(true);
    expect(physicalSseConnectionStats(mux).active).toBe(0);
  });

  it("filters names and tracks interleaved sequence IDs independently by topic", async () => {
    const queueEvent = vi.fn();
    const sponsorEvent = vi.fn();
    const queueResync = vi.fn();
    const sponsorResync = vi.fn();
    subscribe(REALTIME_SCOPES.QUEUE, {
      events: ["queue.changed"],
      onEvent: queueEvent,
      onResync: queueResync,
    });
    subscribe(domainScope("sponsors"), {
      onEvent: sponsorEvent,
      onResync: sponsorResync,
    });
    await vi.advanceTimersByTimeAsync(100);
    const source = fixture.connections[0];
    source.emit("queue", 10, "queue.changed");
    source.emit("domain:sponsors", 80);
    source.emit("queue", 11, "room.changed");
    source.emit("domain:sponsors", 81);
    source.emit("queue", 13, "queue.changed");
    await settle();
    expect(queueEvent).toHaveBeenCalledOnce();
    expect(sponsorEvent).toHaveBeenCalledTimes(2);
    expect(queueResync).toHaveBeenCalledExactlyOnceWith({
      reason: "gap",
      topic: "queue",
      lastEventId: "11",
    });
    expect(sponsorResync).not.toHaveBeenCalled();
  });

  it("recovers once after reconnect without sending a misleading global cursor", async () => {
    const resync = vi.fn();
    subscribe(REALTIME_SCOPES.QUEUE, { onResync: resync });
    await vi.advanceTimersByTimeAsync(100);
    fixture.connections[0].emit("queue", 10);
    await settle();
    fixture.connections[0].end();
    await settle();
    await vi.advanceTimersByTimeAsync(1250);
    expect(resync).toHaveBeenCalledExactlyOnceWith({
      reason: "reconnect",
      topic: "queue",
      lastEventId: "10",
    });
    expect(fixture.fetcher.mock.calls[1][1].headers).not.toHaveProperty("last-event-id");
    fixture.connections[1].emit("queue", 50);
    await settle();
    expect(resync).toHaveBeenCalledOnce();
  });

  it("does not resync existing consumers when another page joins a scope (#1227)", async () => {
    const personalResync = vi.fn();
    subscribe(REALTIME_SCOPES.PERSONAL, { onResync: personalResync });
    await vi.advanceTimersByTimeAsync(100);
    fixture.connections[0].emit("personal", 1);
    await settle();
    subscribe(REALTIME_SCOPES.QUEUE);
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.fetcher).toHaveBeenCalledTimes(2);
    await settle();
    expect(personalResync).not.toHaveBeenCalled();
  });

  it("drops delayed old-account frames and old listeners after account switching", async () => {
    const old = vi.fn();
    subscribe(REALTIME_SCOPES.PERSONAL, { onEvent: old });
    await vi.advanceTimersByTimeAsync(100);
    const source = fixture.connections[0];
    setSseIdentity(202, origin);
    const next = vi.fn();
    subscribe(REALTIME_SCOPES.PERSONAL, { onEvent: next });
    source.emit("personal", 1);
    await vi.advanceTimersByTimeAsync(100);
    fixture.connections[1].emit("personal", 2);
    await settle();
    expect(source.signal.aborted).toBe(true);
    expect(old).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it("joins participant, projects, scanner, queue and collaborative review readers", async () => {
    for (const path of [
      REALTIME_SCOPES.PERSONAL,
      domainScope("projects"),
      REALTIME_SCOPES.LOGISTICS,
      REALTIME_SCOPES.QUEUE,
      reviewScope(42),
    ])
      subscribe(path);
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
    expect(fixture.connections[0].url).toBe(
      `${mux}?scopes=domain%3Aprojects%2Clogistics%2Cpersonal%2Cqueue%2Creview%3A42`,
    );
  });

  it("origin switching and sign-out discard the old reader and listeners", async () => {
    const old = vi.fn();
    subscribe(REALTIME_SCOPES.PERSONAL, { onEvent: old });
    await vi.advanceTimersByTimeAsync(100);
    setSseIdentity(101, "https://next.test");
    const next = vi.fn();
    disposers.push(
      subscribeToSse(REALTIME_SCOPES.PERSONAL, "https://next.test", { onEvent: next }),
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.connections[0].signal.aborted).toBe(true);
    expect(fixture.connections[1].url).toContain("https://next.test/");
    fixture.connections[0].emit("personal", 1);
    await settle();
    expect(old).not.toHaveBeenCalled();
    setSseIdentity(null, "https://next.test");
    fixture.connections[1].emit("personal", 2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fixture.connections[1].signal.aborted).toBe(true);
    expect(next).not.toHaveBeenCalled();
    expect(fixture.fetcher).toHaveBeenCalledTimes(2);
  });

  it("disconnects an oversized UTF-8 frame and recovers with one scoped resync", async () => {
    const event = vi.fn();
    const resync = vi.fn();
    subscribe(REALTIME_SCOPES.QUEUE, { onEvent: event, onResync: resync });
    await vi.advanceTimersByTimeAsync(100);
    // Under 64 KiB in characters, over the byte bound: measure UTF-8 bytes.
    fixture.connections[0].raw(`data: ${"é".repeat(33_000)}`);
    await settle();
    expect(fixture.connections[0].signal.aborted).toBe(true);
    expect(event).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1250);
    expect(fixture.fetcher).toHaveBeenCalledTimes(2);
    expect(resync).toHaveBeenCalledExactlyOnceWith({
      reason: "reconnect",
      topic: "queue",
      lastEventId: null,
    });
  });

  it("keeps anonymous TV on one payload-free legacy stream", async () => {
    setSseIdentity(null, origin);
    subscribe(REALTIME_SCOPES.PUBLIC_TV);
    subscribe(REALTIME_SCOPES.PUBLIC_TV);
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
    expect(fixture.connections[0].url).toBe(`${origin}/api/tv/stream`);
  });

  it("rejects successful JSON responses without announcing a connection or recovery", async () => {
    const cancel = vi.fn(async () => undefined);
    fixture.fetcher.mockResolvedValue({
      ok: true,
      status: 200,
      body: { cancel } as unknown as ReadableStream<Uint8Array>,
      headers: new Headers({ "content-type": "application/json" }),
    });
    const status = vi.fn();
    const resync = vi.fn();
    subscribe(REALTIME_SCOPES.QUEUE, { onConnectionChange: status, onResync: resync });
    await vi.advanceTimersByTimeAsync(5000);
    expect(cancel).toHaveBeenCalled();
    expect(status).not.toHaveBeenCalledWith(true);
    expect(resync).not.toHaveBeenCalled();
    // Failed handshakes retain exponential backoff instead of 1-second reopen loops.
    expect(fixture.fetcher.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("honors Retry-After and stops retrying forbidden scope sets", async () => {
    fixture.fetcher.mockResolvedValueOnce({
      ok: false,
      status: 429,
      body: null as never,
      headers: new Headers({ "retry-after": "120" }),
    });
    subscribe(REALTIME_SCOPES.QUEUE);
    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(119_000);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
    fixture.fetcher.mockResolvedValueOnce({
      ok: false,
      status: 403,
      body: null as never,
      headers: new Headers(),
    });
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(fixture.fetcher).toHaveBeenCalledTimes(2);
  });
  describe("scope changes keep the stream open (#1494)", () => {
    it("navigating away and back never reopens the stream", async () => {
      const resync = vi.fn();
      const projects = subscribe(domainScope("projects"), { onResync: resync });
      subscribe(REALTIME_SCOPES.PERSONAL);
      await vi.advanceTimersByTimeAsync(100);
      const reopened = subscribe(domainScope("applications"));
      await vi.advanceTimersByTimeAsync(100);
      expect(fixture.fetcher).toHaveBeenCalledTimes(2);
      projects();
      subscribe(domainScope("projects"), { onResync: resync });
      await vi.advanceTimersByTimeAsync(1000);
      reopened();
      subscribe(domainScope("applications"));
      await vi.advanceTimersByTimeAsync(1000);
      expect(fixture.fetcher).toHaveBeenCalledTimes(2);
      expect(fixture.connections[1].signal.aborted).toBe(false);
      expect(fixture.connections[1].url).toBe(
        `${mux}?scopes=domain%3Aapplications%2Cdomain%3Aprojects%2Cpersonal`,
      );
      expect(resync).not.toHaveBeenCalled();
    });

    it("drops events of a lingering scope that no consumer wants", async () => {
      const queue = vi.fn();
      const gone = subscribe(REALTIME_SCOPES.QUEUE, { onEvent: queue });
      subscribe(REALTIME_SCOPES.PERSONAL);
      await vi.advanceTimersByTimeAsync(100);
      gone();
      fixture.connections[0].emit("queue", 1);
      await settle();
      expect(queue).not.toHaveBeenCalled();
    });

    it("shrinks the union once the linger window passes, resyncing who stayed", async () => {
      const resync = vi.fn();
      subscribe(REALTIME_SCOPES.PERSONAL, { onResync: resync });
      const queue = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      queue();
      await vi.advanceTimersByTimeAsync(REALTIME_LIMITS.SCOPE_LINGER_MS - 1);
      expect(fixture.fetcher).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1 + 100);
      expect(fixture.connections[0].signal.aborted).toBe(true);
      expect(fixture.connections[1].url).toBe(`${mux}?scopes=personal`);
      await settle();
      expect(resync).toHaveBeenCalledExactlyOnceWith({
        reason: "reconnect",
        topic: "personal",
        lastEventId: null,
      });
    });

    it("rejoining a lingering scope cancels the pending shrink", async () => {
      subscribe(REALTIME_SCOPES.PERSONAL);
      const queue = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      queue();
      await vi.advanceTimersByTimeAsync(REALTIME_LIMITS.SCOPE_LINGER_MS - 1000);
      subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(REALTIME_LIMITS.SCOPE_LINGER_MS * 2);
      expect(fixture.fetcher).toHaveBeenCalledOnce();
    });

    it("closes the stream as soon as the last consumer leaves", async () => {
      const only = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      only();
      expect(fixture.connections[0].signal.aborted).toBe(true);
      await vi.advanceTimersByTimeAsync(REALTIME_LIMITS.SCOPE_LINGER_MS * 2);
      expect(fixture.fetcher).toHaveBeenCalledOnce();
    });

    it("reconnects with only the wanted scopes", async () => {
      subscribe(REALTIME_SCOPES.PERSONAL);
      const queue = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      queue();
      fixture.connections[0].end();
      await settle();
      await vi.advanceTimersByTimeAsync(1250);
      expect(fixture.connections[1].url).toBe(`${mux}?scopes=personal`);
    });

    it("retries without lingering scopes when the grown union is forbidden", async () => {
      subscribe(REALTIME_SCOPES.PERSONAL);
      const queue = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      queue();
      fixture.fetcher.mockResolvedValueOnce({
        ok: false,
        status: 403,
        body: null as never,
        headers: new Headers(),
      });
      subscribe(domainScope("projects"));
      await vi.advanceTimersByTimeAsync(100);
      expect(fixture.fetcher).toHaveBeenCalledTimes(2);
      expect(fixture.fetcher.mock.calls[1][0]).toBe(
        `${mux}?scopes=domain%3Aprojects%2Cpersonal%2Cqueue`,
      );
      await vi.advanceTimersByTimeAsync(1500);
      expect(fixture.fetcher).toHaveBeenCalledTimes(3);
      expect(fixture.connections.at(-1)?.url).toBe(`${mux}?scopes=domain%3Aprojects%2Cpersonal`);
    });

    it("a halted 403 still retries when a scope leaves the union", async () => {
      fixture.fetcher.mockResolvedValueOnce({
        ok: false,
        status: 403,
        body: null as never,
        headers: new Headers(),
      });
      subscribe(REALTIME_SCOPES.PERSONAL);
      const queue = subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(fixture.fetcher).toHaveBeenCalledOnce();
      queue();
      await vi.advanceTimersByTimeAsync(100);
      expect(fixture.fetcher).toHaveBeenCalledTimes(2);
      expect(fixture.connections[0].url).toBe(`${mux}?scopes=personal`);
    });

    it("falls back to the wanted scopes when the union would exceed the limits", async () => {
      const disposers16 = Array.from({ length: REALTIME_LIMITS.MAX_SCOPES }, (_, i) =>
        subscribe(reviewScope(i + 1)),
      );
      await vi.advanceTimersByTimeAsync(100);
      for (const dispose of disposers16.slice(1)) dispose();
      subscribe(REALTIME_SCOPES.QUEUE);
      await vi.advanceTimersByTimeAsync(100);
      expect(fixture.connections.at(-1)?.url).toBe(`${mux}?scopes=queue%2Creview%3A1`);
    });
  });
});
