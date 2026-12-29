import { isMaintenanceError, maintenancePhaseOf } from "@hackos/shared/maintenance";
import { REQUEST_TIMEOUT_MS, withRequestTimeout } from "@hackos/shared/request-timeout";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { authClient } from "./auth-client";
import { clientHeaders } from "./client-build";
import { editionHeaders } from "./edition";
import { API_URL } from "./env";
import { intentKey, settleIntentKey } from "./idempotency-key";
import { maintenanceStore } from "./maintenance";
import { isUpgradeRequired, markUpgradeRequired } from "./upgrade-required";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * H25: a device clock ahead of the server's gets offline scans rejected as future
 * (apps/api/src/lib/clock.ts). The skew is read from each response's `Date` header.
 */
export const CLOCK_SKEW_TOLERANCE_MS = 60_000;

let clockSkewMs: number | null = null;

export function getCurrentSessionCookie(): string {
  return authClient.getCookie();
}

export function getClockSkewMs(): number | null {
  return clockSkewMs;
}

function recordServerDate(response: Response): void {
  const header = response.headers.get("date");
  if (!header) return;
  const serverTime = Date.parse(header);
  if (Number.isNaN(serverTime)) return;
  clockSkewMs = serverTime - Date.now();
}

export type ApiFetchInit = RequestInit & {
  /**
   * Binds a request to the session captured by an operation that may outlive
   * an account switch on a shared device. This is consumed locally and is
   * never forwarded as an application header.
   */
  sessionCookie?: string;
  /**
   * Target the current edition even while another is being viewed. Scanner
   * traffic (live, replayed or synced) always sets this: a closed edition
   * cannot be scanned. Consumed locally, never forwarded.
   */
  currentEdition?: boolean;
};

/**
 * Goes through Better Auth's `$fetch` so every call carries the session cookie it restores from
 * SecureStore. Throws on non-2xx.
 */
export async function apiFetch<T>(path: string, init?: ApiFetchInit): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError(`API path must be root-relative: ${path}`);
  }

  const { sessionCookie, currentEdition, ...requestInit } = init ?? {};
  const boundSessionCookie = sessionCookie ?? getCurrentSessionCookie();

  // `$fetch` resolves relative paths under /api/auth, so pass an absolute URL.
  const url = `${withoutTrailingSlashes(API_URL)}${path}`;
  const method = requestInit.method?.toUpperCase() ?? "GET";
  const mutationHeaders = new Headers(requestInit.headers);
  for (const [name, value] of Object.entries(clientHeaders())) mutationHeaders.set(name, value);
  if (!currentEdition) {
    for (const [name, value] of Object.entries(editionHeaders())) mutationHeaders.set(name, value);
  }
  const intent =
    !["GET", "HEAD", "OPTIONS"].includes(method) && !mutationHeaders.has("Idempotency-Key")
      ? `${method} ${path} ${typeof requestInit.body === "string" ? requestInit.body : ""}`
      : null;
  if (intent) mutationHeaders.set("Idempotency-Key", intentKey(intent));
  const timeoutMs =
    method === "GET" || method === "HEAD"
      ? REQUEST_TIMEOUT_MS.read
      : typeof FormData !== "undefined" && requestInit.body instanceof FormData
        ? REQUEST_TIMEOUT_MS.transfer
        : REQUEST_TIMEOUT_MS.write;
  const options: NonNullable<Parameters<typeof authClient.$fetch>[1]> = {
    method: requestInit.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | undefined,
    body: requestInit.body,
    headers: Object.fromEntries(mutationHeaders.entries()),
    // The Expo plugin reads SecureStore in its init hook, so after a logout/login race an in-flight
    // request (a scanner replay) would go out as the next account. Override the captured cookie
    // last.
    onRequest: boundSessionCookie
      ? ({ headers }) => {
          headers.set("cookie", boundSessionCookie);
        }
      : undefined,
    // Better Auth's parser turns every string that looks like a date into a `Date`. The API types
    // them as strings, and SQLite refuses to store a `Date` (H25).
    jsonParser: (text) => (text ? JSON.parse(text) : null),
    onResponse: (context) => recordServerDate(context.response),
    onError: (context) => recordServerDate(context.response),
    // Profile/session reads must resolve promptly: the caller can show a
    // recovery state or use its explicit offline cache instead of waiting
    // through several seconds of deployment retries. Other idempotent
    // reads keep a short retry for the brief origin gap during a deployment.
    retry:
      method === "GET" && path !== "/api/me"
        ? {
            type: "exponential",
            attempts: 2,
            baseDelay: 250,
            maxDelay: 1_000,
            shouldRetry: (response) =>
              response === null || [502, 503, 504].includes(response.status),
          }
        : undefined,
  };
  // #1367: a stalled API ends in an error state, never an endless spinner.
  const { data, error } = await withRequestTimeout(timeoutMs, requestInit.signal, (signal) =>
    authClient.$fetch<T>(url, { ...options, signal }),
  );
  // A transport failure has no status and keeps the key for the user's retry.
  if (intent) {
    const details = (error as { error?: { details?: unknown } } | null)?.error?.details;
    settleIntentKey(intent, error ? (error.status ?? null) : 200, details);
  }
  if (error) {
    const envelope = error as {
      error?: { code?: string; message?: string; details?: unknown };
      message?: string;
    };
    if (isUpgradeRequired(error.status, envelope.error?.code)) markUpgradeRequired();
    if (isMaintenanceError(error.status, envelope.error?.code)) {
      maintenanceStore.mark(maintenancePhaseOf(envelope.error?.details));
    }
    throw new ApiError(
      envelope.error?.message ?? envelope.message ?? `Request to ${path} failed (${error.status})`,
      error.status,
      envelope.error?.code,
      envelope.error?.details,
    );
  }
  return data as T;
}
