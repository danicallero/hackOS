import { createHmac } from "node:crypto";
import {
  detectSections,
  namedPeople,
  type TvConnectionEdge,
  type TvConnectionNode,
  type TvConnectionsResponse,
} from "@hackos/shared/tv-connections";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { ENTERPRISE_HAS_SYNTHETIC } from "../sponsors/service.js";

/**
 * Public TV connections graph (#934, #935). Read-only projection of the
 * event diary: nothing from notes, stars, timestamps or user ids leaves here.
 * Cached 15 s (shared cache), which is also the staleness bound for sharing changes,
 * removals and edition switches. docs/tv-screens.md § "Connections graph API".
 */

/** Payload bounds, chosen from the 600-person dense benchmark in test/queue/tv-connections.test.ts. */
export const TV_GRAPH_MAX_NODES = 2000;
export const TV_GRAPH_MAX_EDGES = 30_000;

/** Node ids rotate with the period, so snapshots from different hours cannot be joined. */
export const TV_GRAPH_ID_PERIOD_MS = 60 * 60 * 1000;

type Kind = "person" | "company";

/** Opaque id: HMAC of kind + internal id under a key derived per period from the server secret. */
function nodeIdFactory(now: number): (kind: Kind, id: number) => string {
  const period = Math.floor(now / TV_GRAPH_ID_PERIOD_MS);
  const key = createHmac("sha256", config.BETTER_AUTH_SECRET)
    .update(`tv-graph:v1:${period}`)
    .digest();
  return (kind, id) =>
    createHmac("sha256", key).update(`${kind}:${id}`).digest("base64url").slice(0, 22);
}

interface GraphRow {
  row_type: "n" | "e";
  a_kind: "p" | "c";
  a_id: number;
  b_kind: "p" | "c" | null;
  b_id: number | null;
  label: string | null;
  degree: number | null;
  logo_url?: string | null;
  logo_negative_url?: string | null;
}

/**
 * One aggregate query. Eligible people: event access (active, not removed or
 * anonymized, current edition), not a test account, networking profile shared
 * (directory_visible); no profile row or sharing off means absent, with no
 * node and no edge. A person pair is one edge while either side keeps the
 * entry; a company edge needs a visible person and a visible, non-synthetic
 * current-edition company. The label is the display name with the surname rule.
 */
const GRAPH_SQL = `
WITH ed AS MATERIALIZED (
  SELECT current_edition() AS k
), people AS MATERIALIZED (
  SELECT u.id,
         btrim(
           u.name || CASE
             WHEN NULLIF(btrim(u.surname), '') IS NULL THEN ''
             WHEN p.show_surname THEN ' ' || btrim(u.surname)
             ELSE ' ' || left(btrim(u.surname), 1) || '.'
           END) AS label
    FROM users u
    JOIN user_public_profiles p ON p.user_id = u.id AND p.directory_visible
   WHERE u.is_test_account = false
     AND u.account_state = 'active' AND u.anonymized_at IS NULL
     AND EXISTS (
       SELECT 1 FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = u.id AND r.event_access = true AND r.deleted_at IS NULL
         AND (ur.event_key IS NULL OR ur.event_key = (SELECT k FROM ed)))
), companies AS MATERIALIZED (
  SELECT e.id, e.name AS label, e.logo_url,
         COALESCE(e.logo_negative_url, e.logo_url) AS logo_negative_url
    FROM enterprises e
   WHERE e.event_key = (SELECT k FROM ed) AND e.visibility = 'visible'
     AND NOT ${ENTERPRISE_HAS_SYNTHETIC}
), entries AS MATERIALIZED (
  SELECT d.owner_id, d.target_user_id, d.enterprise_id
    FROM diary_entries d
   WHERE d.event_key = (SELECT k FROM ed)
     AND (d.target_user_id IS NOT NULL OR d.enterprise_id IS NOT NULL)
), edges AS (
  SELECT 'p'::text AS ak, LEAST(x.owner_id, x.target_user_id) AS a,
         'p'::text AS bk, GREATEST(x.owner_id, x.target_user_id) AS b
    FROM entries x
   WHERE x.target_user_id IS NOT NULL
     AND x.owner_id IN (SELECT id FROM people)
     AND x.target_user_id IN (SELECT id FROM people)
  UNION
  SELECT 'p', x.owner_id, 'c', x.enterprise_id
    FROM entries x
   WHERE x.enterprise_id IS NOT NULL
     AND x.owner_id IN (SELECT id FROM people)
     AND x.enterprise_id IN (SELECT id FROM companies)
), ends AS (
  SELECT ak AS k, a AS id FROM edges UNION ALL SELECT bk, b FROM edges
), deg AS (
  SELECT k, id, count(*)::int AS degree FROM ends GROUP BY k, id
)
SELECT 'n' AS row_type, deg.k AS a_kind, deg.id AS a_id, NULL::text AS b_kind, NULL::int AS b_id,
       CASE deg.k WHEN 'p' THEN pe.label ELSE co.label END AS label, deg.degree,
       co.logo_url, co.logo_negative_url
  FROM deg
  LEFT JOIN people pe ON deg.k = 'p' AND pe.id = deg.id
  LEFT JOIN companies co ON deg.k = 'c' AND co.id = deg.id
UNION ALL
SELECT 'e', ak, a, bk, b, NULL, NULL, NULL, NULL FROM edges`;

/**
 * Fallback for #934/#935: the CTEs are built on joins the planner estimates at
 * ~1 row (no statistics on materialized CTEs), so it picks nested loops that
 * rescan the diary (O(entries x people)). Hash joins are what we want at every
 * size: 500 attendees 17 ms (restructured) -> 4 ms (hash only), old query 800 ms.
 */
const NO_NESTLOOP = "SET LOCAL enable_nestloop = off";

interface RawEdge {
  a: string;
  b: string;
}

const DEFAULT_LIMITS = { nodes: TV_GRAPH_MAX_NODES, edges: TV_GRAPH_MAX_EDGES };

type GraphNode = {
  kind: Kind;
  internal: number;
  label: string;
  degree: number;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
};

const nodeKey = (kind: "p" | "c", id: number) => `${kind}${id}`;

function parseGraphRows(rows: GraphRow[]): { nodes: Map<string, GraphNode>; edges: RawEdge[] } {
  const nodes = new Map<string, GraphNode>();
  const edges: RawEdge[] = [];
  for (const row of rows) {
    if (row.row_type === "n") {
      nodes.set(nodeKey(row.a_kind, Number(row.a_id)), {
        kind: row.a_kind === "p" ? "person" : "company",
        internal: Number(row.a_id),
        label: row.label ?? "",
        degree: Number(row.degree),
        logoUrl: row.logo_url ?? null,
        logoNegativeUrl: row.logo_negative_url ?? null,
      });
    } else {
      edges.push({
        a: nodeKey(row.a_kind, Number(row.a_id)),
        b: nodeKey(row.b_kind ?? "p", Number(row.b_id)),
      });
    }
  }
  return { nodes, edges };
}

const compareText = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

// Deterministic order: highest degree first, then kind and internal id.
function nodeRank(nodes: Map<string, GraphNode>) {
  const kindOrder = (kind: Kind) => (kind === "person" ? 0 : 1);
  return (a: string, b: string) => {
    const na = nodes.get(a);
    const nb = nodes.get(b);
    if (!na || !nb) return 0;
    return (
      nb.degree - na.degree || kindOrder(na.kind) - kindOrder(nb.kind) || na.internal - nb.internal
    );
  };
}

function keepStrongestEdges(
  edges: RawEdge[],
  nodes: Map<string, GraphNode>,
  limit: number,
): RawEdge[] {
  const score = (e: RawEdge) => Math.min(nodes.get(e.a)?.degree ?? 0, nodes.get(e.b)?.degree ?? 0);
  return edges
    .sort((x, y) => score(y) - score(x) || compareText(x.a, y.a) || compareText(x.b, y.b))
    .slice(0, limit);
}

function toPublicNode(n: GraphNode, id: string): TvConnectionNode {
  const out: TvConnectionNode = { id, kind: n.kind, label: n.label, degree: n.degree };
  if (n.kind === "company") {
    out.logoUrl = n.logoUrl;
    out.logoNegativeUrl = n.logoNegativeUrl;
  }
  return out;
}

/** Builds the bounded public snapshot from raw rows; exported for unit tests of the bound. */
export function buildGraph(
  rows: GraphRow[],
  now: number,
  limits = DEFAULT_LIMITS,
): TvConnectionsResponse {
  const idOf = nodeIdFactory(now);
  const { nodes, edges } = parseGraphRows(rows);
  const nodeList = [...nodes.values()];
  const totals = {
    people: nodeList.filter((n) => n.kind === "person").length,
    companies: nodeList.filter((n) => n.kind === "company").length,
    connections: edges.length,
  };

  const sortedKeys = [...nodes.keys()].sort(nodeRank(nodes));
  let truncated = sortedKeys.length > limits.nodes;
  const keptKeys = truncated ? sortedKeys.slice(0, limits.nodes) : sortedKeys;
  const kept = new Set(keptKeys);
  let keptEdges = edges.filter((e) => kept.has(e.a) && kept.has(e.b));
  truncated = truncated || keptEdges.length < edges.length;
  if (keptEdges.length > limits.edges) {
    truncated = true;
    keptEdges = keepStrongestEdges(keptEdges, nodes, limits.edges);
  }
  // Never emit a node without an edge in the payload.
  const used = new Set(keptEdges.flatMap((e) => [e.a, e.b]));
  const outNodes: TvConnectionNode[] = keptKeys
    .filter((k) => used.has(k))
    .map((k) => {
      const n = nodes.get(k)!;
      return toPublicNode(n, idOf(n.kind, n.internal));
    });
  const outEdges: TvConnectionEdge[] = keptEdges.map((e) => {
    const a = nodes.get(e.a)!;
    const b = nodes.get(e.b)!;
    return { source: idOf(a.kind, a.internal), target: idOf(b.kind, b.internal) };
  });
  const named = new Set(detectSections(outNodes, outEdges).flatMap(namedPeople));
  const publicNodes = outNodes.map((n) =>
    n.kind === "person" && !named.has(n.id) ? { ...n, label: null } : n,
  );
  return { nodes: publicNodes, edges: outEdges, truncated, totals };
}

export async function tvConnections(): Promise<TvConnectionsResponse> {
  // A multi-statement simple query runs in one implicit transaction, so SET LOCAL
  // is scoped to this read and the pool's edition wrapper still applies.
  const results = (await pool.query(`${NO_NESTLOOP}; ${GRAPH_SQL}`)) as unknown as {
    rows: GraphRow[];
  }[];
  return buildGraph(results[results.length - 1]?.rows ?? [], Date.now());
}
