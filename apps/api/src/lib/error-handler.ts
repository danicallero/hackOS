import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from "fastify";
import { isDatabaseUnreachable, POOL_CONNECT_TIMEOUT_MESSAGE } from "../db/pool.js";
import { AppError, ConflictError, ServiceUnavailableError } from "../runtime/errors.js";
import { errorsCaptured } from "../runtime/logging.js";
import { dbTimeoutsTotal, isClosedAccountViolation, isTimeoutError } from "./db-errors.js";
import { editionClosedFromDatabase } from "./edition.js";

function setRetryAfter(err: AppError, reply: FastifyReply): void {
  const retryable = err.statusCode === 429 || err.statusCode === 503;
  if (retryable && "retryAfterSeconds" in err && err.retryAfterSeconds) {
    reply.header("retry-after", String(err.retryAfterSeconds));
  }
}

function messageOf(err: unknown): string {
  return (err as { message?: string }).message ?? "Invalid request";
}

// Request rejections from Fastify (`FST_ERR_*`) and its multipart plugin (other
// `FST_*` codes), such as a malformed body or an unsupported media type, are
// the client's fault, never a 500.
function fastifyClientErrorStatus(err: unknown): number | null {
  const status = (err as { statusCode?: unknown } | null)?.statusCode;
  const code = (err as { code?: unknown } | null)?.code;
  const isClientError = typeof status === "number" && status >= 400 && status < 500;
  return isClientError && typeof code === "string" && code.startsWith("FST_") ? status : null;
}

// #1367: no pooled connection freed up in time, or Postgres could not be reached. Neither is a
// bug: answer 503 with a retry hint instead of a 500.
function noConnectionAsServiceUnavailable(err: unknown, log: FastifyBaseLogger): unknown {
  if (isDatabaseUnreachable(err)) {
    errorsCaptured.inc({ source: "database" });
    log.error({ err }, "database unreachable");
  } else if (err instanceof Error && err.message === POOL_CONNECT_TIMEOUT_MESSAGE) {
    log.warn({ err }, "database connection checkout timed out");
  } else {
    return err;
  }
  return new ServiceUnavailableError("The API is busy. Try again shortly.", undefined, 2);
}

function closedAccountAsConflict(err: unknown): unknown {
  if (!isClosedAccountViolation(err)) return err;
  return new ConflictError("This account is closed or being removed", {
    code: "account_removal_pending",
  });
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((rawErr, req, reply) => {
    // The edition write guard trigger (migration 1001) is a business error.
    const err = noConnectionAsServiceUnavailable(
      editionClosedFromDatabase(rawErr) ?? closedAccountAsConflict(rawErr),
      req.log,
    );
    if (err instanceof AppError) {
      setRetryAfter(err, reply);
      return reply.code(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details ?? undefined },
      });
    }
    if (typeof err === "object" && err !== null && "validation" in err) {
      return reply.code(400).send({ error: { code: "validation", message: messageOf(err) } });
    }
    const clientStatus = fastifyClientErrorStatus(err);
    if (clientStatus !== null) {
      return reply
        .code(clientStatus)
        .send({ error: { code: "bad_request", message: messageOf(err) } });
    }
    if (isTimeoutError(err)) dbTimeoutsTotal.inc();
    errorsCaptured.inc({ source: "http" });
    req.log.error({ err, route: req.routeOptions.url, method: req.method }, "request failed");
    return reply.code(500).send({
      error: { code: "internal", message: "Internal server error" },
    });
  });
}
