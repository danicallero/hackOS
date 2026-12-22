import type { FastifyInstance } from "fastify";
import fp from "fastify-plugin";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { type AuthorizationContext, createAuthorizationContext } from "../lib/capabilities.js";
import { applyRequestedEdition } from "../lib/edition.js";
import type { ReviewFixtureLogContext } from "../lib/review-fixture-log.js";

declare module "fastify" {
  interface FastifyRequest {
    userId: number | null;
    sessionToken: string | null;
    /** H8, #714 */
    authorizationContext: AuthorizationContext | null;
    reviewFixtureContext: ReviewFixtureLogContext | null;
  }
}

/**
 * The identity module overrides the resolver (H1-H10). Better Auth's generated
 * handler is excluded to avoid a duplicate session read. In NODE_ENV=test the
 * `x-test-user-id` header authenticates instead.
 */
export type UserIdResolver = (req: import("fastify").FastifyRequest) => Promise<number | null>;

let resolveUserId: UserIdResolver = async () => null;

export function setUserIdResolver(resolver: UserIdResolver): void {
  resolveUserId = resolver;
}

export const authContextPlugin = fp(async (app: FastifyInstance) => {
  app.decorateRequest("userId", null);
  app.decorateRequest("sessionToken", null);
  app.decorateRequest("authorizationContext", null);
  app.decorateRequest("reviewFixtureContext", null);
  app.addHook("onRequest", async (req) => {
    if (config.isTest) {
      const testHeader = req.headers["x-test-user-id"];
      if (typeof testHeader === "string" && testHeader !== "") {
        const parsed = Number(testHeader);
        if (Number.isInteger(parsed)) {
          req.userId = parsed;
        }
        req.authorizationContext = createAuthorizationContext(req.userId);
        await applyRequestedEdition(req, pool);
        return;
      }
    }
    if (req.routeOptions.config?.routeAccessPolicyExemption === "better-auth-generated") {
      req.userId = null;
      req.authorizationContext = createAuthorizationContext(null);
      return;
    }
    req.userId = await resolveUserId(req);
    req.authorizationContext = createAuthorizationContext(req.userId);
    // Viewed edition (X-Edition) after the user is known: it is validated
    // against the user's participation (docs/multi-edition-plan.md).
    await applyRequestedEdition(req, pool);
  });
});
