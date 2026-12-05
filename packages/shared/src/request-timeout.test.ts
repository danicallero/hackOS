import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestTimeoutError, withRequestTimeout } from "./request-timeout";

afterEach(() => vi.useRealTimers());

describe("request deadline (#1367)", () => {
  it("rejects and aborts a transport that never answers", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const pending = withRequestTimeout(1_000, undefined, (given) => {
      signal = given;
      return new Promise(() => {});
    });
    const assertion = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    expect(signal?.aborted).toBe(true);
  });

  it("passes results and errors through and leaves no timer behind", async () => {
    vi.useFakeTimers();
    await expect(withRequestTimeout(1_000, null, async () => "ok")).resolves.toBe("ok");
    await expect(
      withRequestTimeout(1_000, null, async () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the caller's own cancellation distinct from a timeout", async () => {
    const caller = new AbortController();
    const reason = new Error("navigated away");
    const pending = withRequestTimeout(1_000, caller.signal, () => new Promise(() => {}));
    caller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });
});
