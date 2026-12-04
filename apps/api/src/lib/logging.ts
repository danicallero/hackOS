/**
 * Error capture without a vendor (#539): structured logs carry the release and
 * environment, personal data and tokens are stripped before they are written,
 * and every captured error is counted so Prometheus can alert on it.
 */
import { createRequire } from "node:module";
import client from "@prometheus-io/client";
import type { FastifyRequest } from "fastify";
import { pino } from "pino";
import { config } from "../config.js";
import { register } from "./metrics.js";

const pkg = createRequire(import.meta.url)("../../package.json") as { version: string };

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
/** Path segments after these prefixes are credentials. */
const TOKEN_PATH = /(\/(?:reset-password|verify-email|unsubscribe)\/)[^/?]+/g;

export const errorsCaptured = new client.Counter({
  name: "hackos_errors_total",
  help: "Unexpected errors captured, by source",
  labelNames: ["source"],
  registers: [register],
});

export function redactText(value: string): string {
  return value.replace(EMAIL, "[email]");
}

/** Keeps the path and parameter names; query values can hold tokens or names. */
export function redactUrl(url: string): string {
  const [path = "", query] = url.split("?", 2);
  const safePath = redactText(path.replace(TOKEN_PATH, "$1[redacted]"));
  if (query === undefined) return safePath;
  const names = [...new URLSearchParams(query).keys()];
  return `${safePath}?${names.map((name) => `${encodeURIComponent(name)}=[redacted]`).join("&")}`;
}

/**
 * An allow list: `pg` errors carry row values in `detail`, `where` and
 * `parameters`, and other libraries attach request bodies.
 */
export interface SafeError {
  type: string;
  message: string;
  stack: string;
  [key: string]: unknown;
}

export function serializeError(error: unknown): SafeError {
  if (!(error instanceof Error)) {
    return { type: typeof error, message: redactText(String(error)), stack: "" };
  }
  const extra = error as Error & Record<string, unknown>;
  const safe: SafeError = {
    type: error.name,
    message: redactText(error.message),
    stack: redactText(error.stack ?? ""),
  };
  for (const key of ["code", "statusCode", "constraint", "table", "column", "routine"]) {
    if (extra[key] !== undefined) safe[key] = extra[key];
  }
  if (error.cause !== undefined) safe.cause = serializeError(error.cause);
  return safe;
}

export function loggerOptions(service: "api" | "worker") {
  return {
    level: config.LOG_LEVEL,
    base: {
      service,
      environment: config.APP_ENVIRONMENT,
      release: config.APP_RELEASE || pkg.version,
    },
    serializers: {
      err: serializeError,
      req: (req: FastifyRequest) => ({
        method: req.method,
        url: redactUrl(req.url ?? ""),
        host: req.host,
        remoteAddress: req.ip,
      }),
    },
  };
}

let processLogger: ReturnType<typeof pino> | undefined;

/** For errors with no request: workers and process-level failures. */
export function captureError(
  source: "worker" | "process",
  error: unknown,
  context: Record<string, unknown> = {},
): void {
  errorsCaptured.inc({ source });
  if (config.isTest) return;
  processLogger ??= pino(loggerOptions(config.workersInline ? "api" : "worker"));
  processLogger.error({ ...context, err: error, source }, "unexpected error");
}

/** Records a crash before Node's default handling; behavior is unchanged. */
export function captureProcessCrashes(): void {
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    captureError("process", error, { origin });
  });
}
