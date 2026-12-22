import { consumeRateLimit, type RateLimitResult } from "../../lib/rate-limit.js";
import { valkey } from "../../lib/valkey.js";

/** H3 */

const COOLDOWN_SECONDS = 60;
const WINDOW_SECONDS = 3600;
const MAX_PER_WINDOW = 3;

export type { RateLimitResult };

export async function checkResendVerificationRateLimit(email: string): Promise<RateLimitResult> {
  const normalized = email.trim().toLowerCase();
  const cooldownKey = `identity:verify-resend:cooldown:${normalized}`;

  const acquired = await valkey.set(cooldownKey, "1", "EX", COOLDOWN_SECONDS, "NX");
  if (!acquired) {
    const ttl = await valkey.ttl(cooldownKey);
    return { allowed: false, retryAfterSeconds: ttl > 0 ? ttl : COOLDOWN_SECONDS };
  }

  const result = await consumeRateLimit("verify-resend", normalized, {
    windowSeconds: WINDOW_SECONDS,
    max: MAX_PER_WINDOW,
  });
  if (!result.allowed) {
    await valkey.del(cooldownKey);
    return result;
  }

  return { allowed: true };
}
