// @vitest-environment jsdom
import { REQUEST_TIMEOUT_MS, RequestTimeoutError } from "@hackos/shared/request-timeout";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, apiUpload } from "./api";
import { apiErrorText, errorText } from "./api-error-text";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const stalled = () => vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>(() => {}));

describe("stalled API (#1367)", () => {
  it.each([
    ["read", () => api.get("/api/stalled-read"), REQUEST_TIMEOUT_MS.read],
    ["write", () => api.post("/api/stalled-write", {}), REQUEST_TIMEOUT_MS.write],
    ["upload", () => apiUpload("/api/stalled-upload", new FormData()), REQUEST_TIMEOUT_MS.transfer],
  ])("ends a stalled %s with a timeout error", async (_kind, call, limit) => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", stalled());
    const assertion = expect(call()).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(limit);
    await assertion;
  });

  it("replays a timed-out mutation with the same idempotency key", async () => {
    vi.useFakeTimers();
    const fetcher = stalled();
    vi.stubGlobal("fetch", fetcher);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const assertion = expect(api.post("/api/replayed", { a: 1 })).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS.write);
      await assertion;
    }
    const keys = fetcher.mock.calls.map(
      ([, init]) => (init?.headers as Record<string, string>)["Idempotency-Key"],
    );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("names the timeout in the reader's language, never in raw English", () => {
    const error = new RequestTimeoutError();
    expect(apiErrorText(error, (key) => key, "fallback")).toBe("apiError_client_read_timeout");
    expect(errorText(error, (key) => key, "fallback")).toBe("apiError_client_read_timeout");
  });
});
