import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestLane } from "./request-lanes.js";

export interface RequestContext {
  requestId?: string;
  getActorId?: () => number | null;
  ip?: string;
  userAgent?: string;
  /** Set only when `X-Edition` names a non-current edition (lib/edition.ts). */
  edition?: string;
  /** Closed-edition writes allowed for this request (superadmin, close/reopen). */
  editionWriteOverride?: boolean;
  /**
   * Priority lane (#544, #1367). `db/pool.ts` orders pooled-connection
   * checkouts by it, so best-effort work never queues ahead of operations.
   */
  lane?: RequestLane;
  /** Pooled connections this request currently holds (db/pool.ts). */
  dbCheckouts?: number;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
