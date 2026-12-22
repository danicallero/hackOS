import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteAccessPolicy } from "../../../lib/route-policy.js";
import { TooManyRequestsError } from "../../../runtime/errors.js";
import { auth } from "../auth.js";
import { checkResendVerificationRateLimit } from "../rate-limit.js";

/**
 * H3: the built-in send route is disabled and the Better Auth pass-through cannot surface our
 * 429, so the limit lives in this route. better-auth holds unauthenticated calls for at least
 * 500 ms (anti-enumeration); do not lower it.
 */
/** Better Auth's anti-enumeration floor for the unauthenticated path. */
const ANTI_ENUMERATION_FLOOR_MS = 500;
const SLOW_AUTH_MS = ANTI_ENUMERATION_FLOOR_MS + 250;
const SLOW_LIMIT_MS = 100;

export function slowResendPhases(
  limitMs: number,
  authMs: number,
): { rateLimitMs: number; betterAuthMs: number; floorMs: number } | null {
  if (authMs <= SLOW_AUTH_MS && limitMs <= SLOW_LIMIT_MS) return null;
  return {
    rateLimitMs: Math.round(limitMs),
    betterAuthMs: Math.round(authMs),
    floorMs: ANTI_ENUMERATION_FLOOR_MS,
  };
}

export function registerResendVerificationRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.post(
    "/api/auth/resend-verification",
    {
      config: {
        routeAccessPolicy: {
          kind: "token",
          policy: "email-verification-resend",
          edition: "global",
        } satisfies RouteAccessPolicy,
      },
      schema: {
        summary: "Resend the sign-up verification email",
        description:
          "Rate limited to 3/hour with a 60s cooldown between attempts (H3), enforced in Valkey before delegating the actual token issuance and outbox enqueue to Better Auth. `callbackURL` optionally carries the same-origin destination to return to after verifying (#188).",
        body: z.object({
          email: z.string().email(),
          // #188
          callbackURL: z.string().optional(),
        }),
        response: { 200: z.object({ status: z.literal(true) }) },
      },
    },
    async (req) => {
      const { email, callbackURL } = req.body;
      const t0 = performance.now();
      const limit = await checkResendVerificationRateLimit(email);
      const limitMs = performance.now() - t0;
      if (!limit.allowed) {
        throw new TooManyRequestsError(
          "Too many verification requests — try again later.",
          limit.retryAfterSeconds,
        );
      }
      const t1 = performance.now();
      await auth.api.sendVerificationEmail({ body: { email, callbackURL } });
      const authMs = performance.now() - t1;
      const slow = slowResendPhases(limitMs, authMs);
      if (slow) {
        req.log.warn(
          { route: "resend-verification", ...slow },
          "resend-verification slower than the anti-enumeration floor",
        );
      }
      return { status: true as const };
    },
  );
}
