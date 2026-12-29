import { EDITION_HEADER } from "@hackos/shared/editions";
import { isMaintenanceError, maintenancePhaseOf } from "@hackos/shared/maintenance";
import { REQUEST_TIMEOUT_MS, withRequestTimeout } from "@hackos/shared/request-timeout";
import { saveBlob } from "./download";
import { API_URL } from "./env";
import { intentKey, settleIntentKey } from "./intent-key";
import { maintenanceStore } from "./maintenance";
import { getViewedEdition, subscribeViewedEdition } from "./viewed-edition";

/**
 * Mirrors the API error envelope (apps/api/src/runtime/errors.ts). `message` is English
 * server copy: render errors through `api-error-text.ts`.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isNotFoundError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

type Json = Record<string, unknown> | unknown[];

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: Json;
  /** Undefined and null values are dropped. */
  query?: Record<string, string | number | boolean | undefined | null>;
}

function editionHeaders(): Record<string, string> {
  const edition = getViewedEdition();
  return edition ? { [EDITION_HEADER]: edition } : {};
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = new URL(path.startsWith("http") ? path : `${API_URL}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

interface SharedGet {
  promise: Promise<unknown>;
  controller: AbortController;
  subscribers: number;
  shared: boolean;
}
/** In-flight GETs only; nothing is kept after they settle (#1227). */
const inflightGets = new Map<string, SharedGet>();
// An edition switch must not let a new read join a request made for the old one.
subscribeViewedEdition(() => inflightGets.clear());

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
}

/** Each caller gets its own copy and abort; the request is canceled only when all abort. */
function coalescedGet<T>(path: string, options: RequestOptions): Promise<T> {
  const { signal, ...rest } = options;
  if (signal?.aborted) return Promise.reject(abortError(signal));
  const key = `${getViewedEdition() ?? ""}|${buildUrl(path, rest.query)}|${rest.credentials ?? ""}|${rest.cache ?? ""}`;
  let entry = inflightGets.get(key);
  if (entry) {
    entry.shared = true;
  } else {
    const controller = new AbortController();
    const created: SharedGet = {
      controller,
      subscribers: 0,
      shared: false,
      promise: performRead<T>(path, { ...rest, signal: controller.signal }).finally(() => {
        if (inflightGets.get(key) === created) inflightGets.delete(key);
      }),
    };
    entry = created;
    inflightGets.set(key, created);
  }
  const current = entry;
  current.subscribers += 1;
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const release = () => {
      current.subscribers -= 1;
      if (current.subscribers === 0 && inflightGets.get(key) === current) {
        inflightGets.delete(key);
        current.controller.abort();
      }
    };
    const onAbort = () => {
      if (done) return;
      done = true;
      release();
      reject(abortError(signal as AbortSignal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    current.promise.then(
      (value) => {
        if (done) return;
        done = true;
        signal?.removeEventListener("abort", onAbort);
        current.subscribers -= 1;
        resolve((current.shared ? structuredClone(value) : value) as T);
      },
      (error) => {
        if (done) return;
        done = true;
        signal?.removeEventListener("abort", onAbort);
        current.subscribers -= 1;
        reject(error);
      },
    );
  });
}

type ErrorEnvelope = { error?: { code?: string; message?: string; details?: unknown } };

/**
 * A malformed body only fails a successful response: a proxy's HTML error page must
 * still surface as an `ApiError`.
 */
async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch (error) {
    if (res.ok) throw error;
    return undefined;
  }
}

function errorDetails(payload: unknown): unknown {
  return (payload as ErrorEnvelope | null | undefined)?.error?.details;
}

function throwApiError(res: Response, payload: unknown, fallbackMessage = "Request failed"): never {
  if (
    res.status === 409 &&
    payload &&
    typeof payload === "object" &&
    "registered" in payload &&
    (payload as { registered?: unknown }).registered === false
  ) {
    throw new ApiError(
      res.status,
      "repeat_confirmation_required",
      (payload as { message?: string }).message ?? "Confirmation required",
      payload,
    );
  }
  // Better Auth routes answer a bare `{ code, message }` instead of the envelope.
  const bare = payload as { code?: unknown; message?: unknown } | null | undefined;
  const err =
    (payload as ErrorEnvelope | null | undefined)?.error ??
    (typeof bare?.code === "string"
      ? { code: bare.code, message: typeof bare.message === "string" ? bare.message : undefined }
      : undefined);
  const retryAfter = Number(res.headers.get("retry-after")) || undefined;
  if (isMaintenanceError(res.status, err?.code)) {
    maintenanceStore.mark(maintenancePhaseOf(err?.details));
  }
  throw new ApiError(
    res.status,
    err?.code ?? "unknown",
    err?.message ?? (res.statusText || fallbackMessage),
    err?.details,
    retryAfter,
  );
}

/**
 * Public reads omit cookies so they work from any origin; the rest stay within the
 * credentialed CORS boundary.
 */
async function performFetch<T>(path: string, options: RequestOptions): Promise<T> {
  const { body, query, headers, credentials: requestedCredentials, ...rest } = options;
  const method = rest.method?.toUpperCase() ?? "GET";
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method);
  const isPublicRead = path.startsWith("/api/public/") && (method === "GET" || method === "HEAD");
  const intent =
    isMutation && !new Headers(headers).has("Idempotency-Key")
      ? `${method} ${path} ${JSON.stringify(body ?? null)}`
      : null;
  // A transport failure throws before settling, which keeps the key for the retry.
  const res = await fetch(buildUrl(path, query), {
    credentials: requestedCredentials ?? (isPublicRead ? "omit" : "include"),
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(intent ? { "Idempotency-Key": intentKey(intent) } : {}),
      ...editionHeaders(),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...rest,
  });
  const payload = await readJson(res);
  if (intent) settleIntentKey(intent, res.status, errorDetails(payload));
  if (!res.ok) throwApiError(res, payload);
  return payload as T;
}

/** A stalled API becomes an error, not a spinner (#1367, H55). */
async function performRead<T>(path: string, options: RequestOptions): Promise<T> {
  if (typeof window === "undefined") return performFetch<T>(path, options);
  return withRequestTimeout(REQUEST_TIMEOUT_MS.read, options.signal, (signal) =>
    performFetch<T>(path, { ...options, signal }),
  );
}

export function apiFetch<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const isGet = (options.method?.toUpperCase() ?? "GET") === "GET";
  if (isGet && options.body === undefined && !options.headers) {
    return coalescedGet<T>(path, options);
  }
  if (isGet) return performRead<T>(path, options);
  // A timeout throws before the intent key settles, so a retry replays safely.
  return withRequestTimeout(REQUEST_TIMEOUT_MS.write, options.signal, (signal) =>
    performFetch<T>(path, { ...options, signal }),
  );
}

/** For a file so large that the person follows it and can cancel it: it also gets more time. */
export interface TransferOptions {
  signal?: AbortSignal;
  /** Bytes so far. */
  onProgress?: (bytes: number) => void;
}

const transferTimeout = ({ onProgress }: TransferOptions) =>
  onProgress ? REQUEST_TIMEOUT_MS.bulk : REQUEST_TIMEOUT_MS.transfer;

interface UploadOptions extends TransferOptions {
  method?: "POST" | "PUT";
}

interface SendInit {
  method: string;
  headers: Record<string, string>;
  body: FormData;
  signal: AbortSignal;
}

/** `fetch` cannot say how much of a body has been sent. */
function sendWithProgress(
  url: string,
  { method, headers, body, signal }: SendInit,
  onProgress: (bytes: number) => void,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    request.withCredentials = true;
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () => {
      const retryAfter = request.getResponseHeader("retry-after");
      resolve(
        new Response(request.responseText, {
          status: request.status,
          statusText: request.statusText,
          headers: retryAfter ? { "retry-after": retryAfter } : {},
        }),
      );
    };
    request.onerror = () => reject(new TypeError("Network request failed"));
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(body);
  });
}

/** `apiFetch` JSON-stringifies bodies, which cannot carry `FormData`. */
export async function apiUpload<T = unknown>(
  path: string,
  body: FormData,
  options: UploadOptions = {},
): Promise<T> {
  const { onProgress, method = "POST" } = options;
  const intent = `${method} ${path} ${[...body.entries()]
    .map(([name, value]) =>
      value instanceof File
        ? `${name}:${value.name}:${value.size}:${value.lastModified}`
        : `${name}:${value}`,
    )
    .join("|")}`;
  return withRequestTimeout(transferTimeout(options), options.signal, async (signal) => {
    const init = {
      method,
      headers: { "Idempotency-Key": intentKey(intent), ...editionHeaders() },
      body,
      signal,
    };
    const res = onProgress
      ? await sendWithProgress(buildUrl(path), init, onProgress)
      : await fetch(buildUrl(path), { credentials: "include", ...init });
    const payload = await readJson(res);
    settleIntentKey(intent, res.status, errorDetails(payload));
    if (!res.ok) throwApiError(res, payload);
    return payload as T;
  });
}

interface DownloadOptions extends TransferOptions {
  method?: "GET" | "POST";
  /** A POST export carries an intent-stable `Idempotency-Key`. */
  body?: Json;
}

function downloadName(headers: Headers): string | undefined {
  const disposition = headers.get("content-disposition") ?? "";
  // The plain name has lost its accents.
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  return encoded ? decodeURIComponent(encoded) : /filename="([^"]+)"/.exec(disposition)?.[1];
}

function countBytes(res: Response, onProgress: (bytes: number) => void): Response {
  let received = 0;
  const counter = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      onProgress(received);
      controller.enqueue(chunk);
    },
  });
  return new Response(res.body?.pipeThrough(counter), { headers: res.headers });
}

/** Returns the headers for metadata such as `x-export-file-failures`. */
export async function apiDownload(
  path: string,
  fallbackName: string,
  options: DownloadOptions = {},
): Promise<Headers> {
  const { method = "GET", body, onProgress } = options;
  const intent = method === "POST" ? `POST ${path} ${JSON.stringify(body ?? null)}` : null;
  return withRequestTimeout(transferTimeout(options), options.signal, async (signal) => {
    const res = await fetch(buildUrl(path), {
      method,
      credentials: "include",
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(intent ? { "Idempotency-Key": intentKey(intent) } : {}),
        ...editionHeaders(),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal,
    });
    const failure = res.ok ? undefined : await readJson(res);
    if (intent) settleIntentKey(intent, res.status, errorDetails(failure));
    if (!res.ok) throwApiError(res, failure, "Download failed");
    const blob = await (onProgress ? countBytes(res, onProgress) : res).blob();
    // Canceled while its last bytes were read: the caller was already told so.
    signal.throwIfAborted();
    saveBlob(blob, downloadName(res.headers) ?? fallbackName);
    return res.headers;
  });
}

/** The bytes of a private file, to show it in the page. */
export async function apiFile(path: string, caller: AbortSignal): Promise<Blob> {
  return withRequestTimeout(REQUEST_TIMEOUT_MS.transfer, caller, async (signal) => {
    const res = await fetch(buildUrl(path), {
      credentials: "include",
      headers: editionHeaders(),
      signal,
    });
    if (!res.ok) throwApiError(res, await readJson(res), "Download failed");
    return res.blob();
  });
}

/**
 * Why a private file does not show, or undefined when it can be read: `<img>` and `<video>` hide
 * the answer. The file itself is not downloaded.
 */
export async function apiFileError(path: string): Promise<unknown> {
  try {
    await withRequestTimeout(REQUEST_TIMEOUT_MS.read, null, async (signal) => {
      const res = await fetch(buildUrl(path), {
        credentials: "include",
        headers: editionHeaders(),
        signal,
      });
      if (!res.ok) throwApiError(res, await readJson(res));
      await res.body?.cancel();
    });
  } catch (error) {
    return error;
  }
}

/** A missing or malformed report is `null`: the download itself is still usable. */
export function parseExportFailures<T extends { total: number }>(headers: Headers): T | null {
  const raw = headers.get("x-export-file-failures");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed.total > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: Json, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: Json, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: "PATCH", body }),
  put: <T>(path: string, body?: Json, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: "PUT", body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: "DELETE" }),
};
