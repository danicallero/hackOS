import { REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";

export const REQUEST_LANES = ["P0", "P1", "P2", "P3"] as const;
export type RequestLane = (typeof REQUEST_LANES)[number];

interface RequestLaneInput {
  method?: string;
  url: string;
  userId?: number | null;
}

const LANE_RANK: Record<RequestLane, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

export function requestLaneRank(lane: RequestLane): number {
  return LANE_RANK[lane];
}

function pathAndQuery(url: string): { path: string; query: URLSearchParams } {
  const [path = url, rawQuery = ""] = url.split("?", 2);
  return { path, query: new URLSearchParams(rawQuery) };
}

const P0_TOPICS: ReadonlySet<string> = new Set([
  SSE_TOPICS.QUEUE,
  SSE_TOPICS.QUEUE_FIXTURE,
  `${SSE_TOPICS.LOGISTICS}:fixture`,
  SSE_TOPICS.LOGISTICS,
  SSE_TOPICS.AUDIT,
]);
const P1_TOPICS: ReadonlySet<string> = new Set([
  SSE_TOPICS.PROJECTS,
  SSE_TOPICS.SPONSORS,
  SSE_TOPICS.EXPORTS,
  SSE_TOPICS.APPLICATIONS,
  SSE_TOPICS.IDENTITY,
]);
const P2_TOPICS: ReadonlySet<string> = new Set([
  SSE_TOPICS.PUBLIC_TV,
  SSE_TOPICS.PUBLIC_CONTENT,
  SSE_TOPICS.TV,
  SSE_TOPICS.CONTENT,
]);

/**
 * Map a realtime topic to the service lane that owns its freshness work.
 * User and entry ids are intentionally not returned as metric labels.
 */
export function laneForSseTopic(topic: string): RequestLane {
  if (P0_TOPICS.has(topic)) return "P0";
  if (topic.startsWith(SSE_TOPICS.QUEUE_REVIEW_PREFIX) || P1_TOPICS.has(topic)) return "P1";
  if (P2_TOPICS.has(topic)) return "P2";
  if (topic.startsWith(SSE_TOPICS.USER_PREFIX)) return "P3";
  return "P1";
}

/**
 * Collapse identifier-bearing topics before they become Prometheus labels.
 * The stream itself still uses the complete topic for authorization/routing.
 */
export function metricTopicForSse(topic: string): string {
  if (topic.startsWith(SSE_TOPICS.USER_PREFIX)) return "user";
  if (topic.startsWith(SSE_TOPICS.QUEUE_REVIEW_PREFIX)) return "queue-review";
  return topic;
}

export function isSseRequest(url: string): boolean {
  return pathAndQuery(url).path.endsWith("/stream");
}

interface LaneContext {
  method: string;
  path: string;
  query: URLSearchParams;
}

const startsWithAny = (path: string, prefixes: readonly string[]) =>
  prefixes.some((prefix) => path.startsWith(prefix));

const P0_PREFIXES = [
  "/api/logistics",
  "/api/accreditation",
  "/api/presence",
  "/api/activities",
  "/api/scanner",
];
const P1_PREFIXES = [
  "/api/challenges",
  "/api/enterprises",
  "/api/projects",
  "/api/repos",
  "/api/announcements",
  "/api/schedule",
  "/api/exports",
  "/api/event",
  "/api/applications",
];

function publicLane({ method, path }: LaneContext): RequestLane | null {
  const isPublic =
    path === "/healthz" ||
    path === "/metrics" ||
    path.startsWith("/api/public/") ||
    path === "/api/announcements/public" ||
    path === "/api/content/stream" ||
    path === "/api/tv/stream" ||
    (path.startsWith("/api/tv/") && method === "GET");
  return isPublic ? "P2" : null;
}

function realtimeLane({ path, query }: LaneContext): RequestLane | null {
  if (path === "/api/events/stream") return laneForSseTopic(query.get("topic") ?? "");
  if (path !== "/api/realtime/stream") return null;
  const lanes = (query.get("scopes") ?? "").split(",").map((scope) => {
    if (scope === REALTIME_SCOPES.PERSONAL) return "P3" as const;
    if (scope.startsWith(REALTIME_SCOPES.REVIEW_PREFIX)) return "P1" as const;
    return laneForSseTopic(scope.replace(REALTIME_SCOPES.DOMAIN_PREFIX, ""));
  });
  return lanes.sort((a, b) => requestLaneRank(a) - requestLaneRank(b))[0] ?? "P1";
}

function queueLane({ path }: LaneContext): RequestLane | null {
  if (path === "/api/queue/me" || path.startsWith("/api/queue/me/")) return "P3";
  const isReviewTraffic =
    path.startsWith("/api/queue/entries/") &&
    (path.includes("/review") || path.includes("/session") || path.endsWith("/stream"));
  if (isReviewTraffic || path.startsWith("/api/queue/reviews")) return "P1";
  return path.startsWith("/api/queue/") ? "P0" : null;
}

function prefixLane({ path }: LaneContext): RequestLane | null {
  if (startsWithAny(path, P0_PREFIXES)) return "P0";
  if (path === "/api/me" || startsWithAny(path, ["/api/me/", "/api/auth/"])) return "P3";
  return startsWithAny(path, P1_PREFIXES) ? "P1" : null;
}

// Order is the precedence: public and stream routes first, then the more
// specific queue paths, then broad domain prefixes.
const LANE_RULES = [publicLane, realtimeLane, queueLane, prefixLane];

/**
 * Classify request work before route handlers run. Capability checks remain
 * the authorization boundary; this only determines which traffic receives a
 * bounded admission slot when the process is busy.
 */
export function classifyRequestLane(input: RequestLaneInput): RequestLane {
  const method = (input.method ?? "GET").toUpperCase();
  const context = { method, ...pathAndQuery(input.url) };
  for (const rule of LANE_RULES) {
    const lane = rule(context);
    if (lane) return lane;
  }
  return input.userId == null && method === "GET" ? "P2" : "P3";
}
