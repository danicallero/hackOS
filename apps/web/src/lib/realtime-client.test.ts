import { REALTIME_LIMITS, REALTIME_SCOPES } from "@hackos/shared/events";
import { RealtimeClient } from "@hackos/shared/realtime-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRealtimeFetch } from "@/test/sse-test-fixture";

const mux = "https://api.test/api/realtime/stream";

describe("RealtimeClient lingering scopes (#1494)", () => {
  let fixture: ReturnType<typeof mockRealtimeFetch>;
  let client: RealtimeClient;
  beforeEach(() => {
    vi.useFakeTimers();
    fixture = mockRealtimeFetch();
    client = new RealtimeClient();
    client.setIdentity(1, "https://api.test");
  });
  afterEach(() => {
    client.setIdentity(null, "");
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("a backgrounded client does not reopen when the linger window passes", async () => {
    client.subscribe({ scope: REALTIME_SCOPES.PERSONAL });
    const queue = client.subscribe({ scope: REALTIME_SCOPES.QUEUE });
    await vi.advanceTimersByTimeAsync(100);
    queue();
    client.setActive(false);
    await vi.advanceTimersByTimeAsync(REALTIME_LIMITS.SCOPE_LINGER_MS * 2);
    expect(fixture.fetcher).toHaveBeenCalledOnce();
  });

  it("foreground recovery reopens with only the wanted scopes", async () => {
    client.subscribe({ scope: REALTIME_SCOPES.PERSONAL });
    const queue = client.subscribe({ scope: REALTIME_SCOPES.QUEUE });
    await vi.advanceTimersByTimeAsync(100);
    queue();
    client.setActive(false);
    client.setActive(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(fixture.fetcher).toHaveBeenCalledTimes(2);
    expect(fixture.connections[1].url).toBe(`${mux}?scopes=personal`);
  });
});

describe("RealtimeClient reconnect backoff (H55)", () => {
  const attempts = async (openForMs: number) => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      const body = new ReadableStream({
        start: (controller) => void setTimeout(() => controller.close(), openForMs),
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    });
    const client = new RealtimeClient();
    client.setIdentity(1, "https://api.test");
    client.subscribe({ scope: REALTIME_SCOPES.PERSONAL });
    await vi.advanceTimersByTimeAsync(60_000);
    client.setIdentity(null, "");
    vi.useRealTimers();
    vi.unstubAllGlobals();
    return calls;
  };

  it("backs off when streams open and drop at once", async () => {
    expect(await attempts(10)).toBeLessThanOrEqual(7);
  });

  it("reconnects after the normal delay once a stream was stable", async () => {
    expect(await attempts(12_000)).toBeGreaterThanOrEqual(5);
  });
});
