import { Readable } from "node:stream";

const MAX_ANSWER_BYTES = 1024 * 1024;

/** The request never left: nothing can have happened at the other end. */
export class NotSentError extends Error {}

/** It may have been received. The message is a short cause, safe to log. */
export class NoAnswerError extends Error {}

export interface ProviderRequest {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers: Record<string, string>;
  body?: string | Readable | FormData;
  timeoutMs: number;
  /** Taken out of the answer, in case the other end repeats it in an error. */
  secret?: string;
}

export interface ProviderAnswer {
  status: number;
  /** Undefined when it is not JSON. */
  body: unknown;
  retryAfterSeconds: number | undefined;
}

interface NetworkFailure {
  code?: unknown;
  syscall?: unknown;
  errors?: unknown;
}

const RESOLUTION_CALLS = new Set(["connect", "getaddrinfo"]);

/** With several addresses for one host, Node reports an AggregateError with one entry per try. */
function neverConnected(cause: unknown): boolean {
  const failure = (cause ?? {}) as NetworkFailure;
  if (Array.isArray(failure.errors)) {
    return failure.errors.length > 0 && failure.errors.every(neverConnected);
  }
  return (
    failure.code === "UND_ERR_CONNECT_TIMEOUT" || RESOLUTION_CALLS.has(String(failure.syscall))
  );
}

function connectionFailure(error: unknown): NotSentError | NoAnswerError {
  const { name, cause } = (error ?? {}) as { name?: string; cause?: unknown };
  const code = (cause as NetworkFailure | undefined)?.code;
  const summary = typeof code === "string" ? code : (name ?? "network error");
  return neverConnected(cause) ? new NotSentError(summary) : new NoAnswerError(summary);
}

async function readLimited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_ANSWER_BYTES) throw new NoAnswerError("answer too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function secondsUntil(retryAfter: string | null, now: number): number | undefined {
  if (!retryAfter) return undefined;
  const seconds = /^\d{1,9}$/.test(retryAfter)
    ? Number(retryAfter)
    : Math.ceil((Date.parse(retryAfter) - now) / 1000);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/**
 * One request, no retries. A redirect comes back as an answer and is never followed: another host
 * would receive the key or the content.
 */
export async function askProvider(request: ProviderRequest): Promise<ProviderAnswer> {
  let response: Response;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      // Node's fetch takes any async iterable; the DOM type only knows web streams.
      body: request.body as BodyInit | undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(request.timeoutMs),
      ...(request.body instanceof Readable ? { duplex: "half" } : {}),
    } as RequestInit);
  } catch (error) {
    throw connectionFailure(error);
  }
  try {
    const text = await readLimited(response);
    return {
      status: response.status,
      body: parseJson(request.secret ? text.replaceAll(request.secret, "[secret]") : text),
      retryAfterSeconds: secondsUntil(response.headers.get("retry-after"), Date.now()),
    };
  } catch (error) {
    if (error instanceof NoAnswerError) throw error;
    throw new NoAnswerError((error as Error).name);
  }
}
