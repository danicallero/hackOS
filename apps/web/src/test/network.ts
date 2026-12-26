import { afterEach, beforeEach, vi } from "vitest";
import { createRealtimeFetch } from "@/test/sse-test-fixture";

export interface SentRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  headers: Headers;
  credentials?: RequestCredentials;
}

type Reply = (request: SentRequest) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

export const apiFailure = (status: number, code: string, details?: unknown) =>
  json({ error: { code, message: `${code} message`, details } }, status);

/** Stands in for the API: `lib/api.ts` and everything above it stay real. */
export function setupNetwork() {
  const replies = new Map<string, Reply>();
  const sent: SentRequest[] = [];
  let realtime = createRealtimeFetch();
  let eventId = 0;

  async function answer(input: string, init: RequestInit = {}) {
    const url = new URL(input, "http://api.test");
    if (url.pathname.endsWith("/stream")) return realtime.fetcher(input, init);
    const request: SentRequest = {
      method: init.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
      headers: new Headers(init.headers),
      credentials: init.credentials,
    };
    sent.push(request);
    const reply = replies.get(`${request.method} ${request.path}`);
    if (reply) return reply(request);
    return request.method === "GET" ? apiFailure(404, "no_reply_in_test") : json({});
  }

  beforeEach(() => {
    replies.clear();
    sent.length = 0;
    realtime = createRealtimeFetch();
    vi.stubGlobal("fetch", vi.fn(answer));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  return {
    /** `route` is `"GET /api/me"`; a function answers per request, anything else is the body. */
    reply(route: string, body: unknown) {
      replies.set(route, typeof body === "function" ? (body as Reply) : () => json(body));
    },
    sent,
    requests: (route: string) =>
      sent.filter((request) => `${request.method} ${request.path}` === route),
    /** Every write a person caused, in order, as `["POST /api/x", body]`. */
    writes: () =>
      sent
        .filter(({ method, path }) => method !== "GET" && !path.startsWith("/api/telemetry/"))
        .map((request) => [`${request.method} ${request.path}`, request.body]),
    emit(topic: string, type?: string) {
      eventId += 1;
      for (const connection of realtime.connections) connection.emit(topic, eventId, type);
    },
    streams: () => realtime.connections,
  };
}
