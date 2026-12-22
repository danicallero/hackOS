import type { BetterAuthRateLimitStorage } from "@better-auth/core";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { valkey } from "../../lib/valkey.js";

/**
 * #538: fails open on a Valkey outage, like `lib/rate-limit.ts`. Better Auth uses `consume` when
 * present and never calls `get`/`set`.
 */
export const valkeyRateLimitStorage: BetterAuthRateLimitStorage = {
  get: async (key) => {
    const raw = await valkey.get(`ratelimit:betterauth:data:${key}`);
    return raw ? JSON.parse(raw) : null;
  },
  set: async (key, value) => {
    await valkey.set(`ratelimit:betterauth:data:${key}`, JSON.stringify(value), "EX", 3600);
  },
  consume: async (key, rule) => {
    const result = await consumeRateLimit("betterauth", key, {
      windowSeconds: rule.window,
      max: rule.max,
    });
    return { allowed: result.allowed, retryAfter: result.retryAfterSeconds ?? null };
  },
};
