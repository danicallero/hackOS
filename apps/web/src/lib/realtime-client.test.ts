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
