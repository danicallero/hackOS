import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import fp from "fastify-plugin";
import { isProbePath, pathOf } from "../lib/request-path.js";
import { runWithRequestContext } from "../runtime/request-context.js";
import { classifyRequestLane } from "../runtime/request-lanes.js";

/** Lets `audit()` (H53) fill IP and user-agent without every route passing `req` through. */
export const requestContextPlugin = fp(async (app: FastifyInstance) => {
  app.addHook("onRequest", (req, _reply, done) => {
    runWithRequestContext(
      {
        requestId: randomUUID(),
        getActorId: () => req.userId,
        ip: req.ip,
        userAgent:
          typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
        // Provisional lane for the session lookup that runs before admission;
        // the admission hook refines it once the user is known (#1367).
        // Probes are P0 so a saturated checkout gate never fails readiness.
        lane: isProbePath(pathOf(req.url))
          ? "P0"
          : classifyRequestLane({ url: req.url, method: req.method, userId: null }),
      },
      () => done(),
    );
  });
});
