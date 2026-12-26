import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { API_VALKEY_CONNECTION_OPTS } from "../src/lib/valkey.js";

describe("Valkey connection policies (#535)", () => {
  it("rejects an API command promptly when Valkey is unavailable", async () => {
    const unavailable = new Redis("redis://127.0.0.1:1", {
      ...API_VALKEY_CONNECTION_OPTS,
      lazyConnect: true,
    });
    unavailable.on("error", () => undefined);
    const startedAt = Date.now();

    await expect(unavailable.get("cache:key")).rejects.toThrow();
    expect(Date.now() - startedAt).toBeLessThan(2_000);
    unavailable.disconnect();
  });
});
