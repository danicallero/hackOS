import client from "@prometheus-io/client";
import { register } from "../runtime/metrics.js";

/** Raised by the statement and idle-in-transaction timeouts pool.ts configures (#540). */
const STATEMENT_TIMEOUT_CODE = "57014";
const IDLE_IN_TRANSACTION_TIMEOUT_CODE = "25P03";

export function isTimeoutError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === STATEMENT_TIMEOUT_CODE || code === IDLE_IN_TRANSACTION_TIMEOUT_CODE;
}

export const PG_UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; constraint?: string } | null;
  if (e?.code !== PG_UNIQUE_VIOLATION) return false;
  return constraint === undefined || e.constraint === constraint;
}

/** H54: the h54_require_active_user_reference trigger. */
export function isClosedAccountViolation(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return e?.code === "23514" && e.message === "user account is closed or being removed";
}

export const dbTimeoutsTotal = new client.Counter({
  name: "hackos_db_query_timeouts_total",
  help: "Queries aborted by statement_timeout or idle_in_transaction_session_timeout",
  registers: [register],
});
