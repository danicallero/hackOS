/// <reference types="node" />
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ApiError } from "@/lib/api";
import { isOfflineError, isTransientError } from "./offline-error";

jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: jest.fn(),
}));

describe("offline and transient error classification (H66)", () => {
  it.each([
    ["a request that never reached the server (status 0)", new ApiError("offline", 0), true],
    ["a network TypeError", new TypeError("Network request failed"), true],
    [
      "expo/fetch failing on device",
      new Error("fetch failed: java.net.UnknownHostException"),
      true,
    ],
    ["a refusal", new ApiError("forbidden", 403), false],
    ["a server fault", new ApiError("boom", 500), false],
    ["an unrelated error", new Error("bug"), false],
  ])("isOfflineError: %s", (_name, error, expected) => {
    expect(isOfflineError(error)).toBe(expected);
  });

  it("matches the message expo/fetch gives a transport failure", () => {
    const source = readFileSync(
      join(dirname(require.resolve("expo/package.json")), "src/winter/fetch/FetchErrors.ts"),
      "utf8",
    );
    expect(source).toMatch(/super\(`fetch failed: \$\{message\}`\)/);
  });

  it.each([
    ["no connection", new ApiError("offline", 0), true],
    ["rate limiting", new ApiError("slow down", 429), true],
    ["a server fault", new ApiError("boom", 500), true],
    ["a gateway fault", new ApiError("bad gateway", 502), true],
    ["a non-API failure", new Error("unknown"), true],
    ["a business refusal", new ApiError("conflict", 409), false],
    ["a permission refusal", new ApiError("forbidden", 403), false],
    ["a validation refusal", new ApiError("invalid", 422), false],
    ["a missing record", new ApiError("gone", 404), false],
  ])("isTransientError offers Retry only for %s", (_name, error, expected) => {
    expect(isTransientError(error)).toBe(expected);
  });
});
