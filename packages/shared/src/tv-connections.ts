/** Public TV connections graph contract shared by API and web (#934, #935). */

export const TV_CONNECTIONS_MODE = "connections" as const;

export type TvConnectionNodeKind = "person" | "company";

export interface TvConnectionNode {
  /** Opaque, keyed hash that rotates on the server; never a user or enterprise id. */
  id: string;
  kind: TvConnectionNodeKind;
  /**
   * Company: its name. Person: the display name (surname rule applied) only for the people the
   * wall can name (`namedPeople`); null for everyone else, so the public payload never carries
   * a name the screen does not draw.
   */
  label: string | null;
  /** Number of edges, so the view can size and focus without recounting. */
  degree: number;
  /** Company only: the public sponsor logo (same value as the sponsors TV mode); null or absent when none. */
  logoUrl?: string | null;
  /** Company only: dark-background variant, falling back to `logoUrl` like the sponsors TV mode. */
  logoNegativeUrl?: string | null;
}

export interface TvConnectionEdge {
  source: string;
  target: string;
}

/** Response of the unauthenticated GET /api/tv/connections (active edition only). */
export interface TvConnectionsResponse {
  nodes: TvConnectionNode[];
  edges: TvConnectionEdge[];
  /** True when the bounded snapshot dropped nodes or edges; totals still describe everything eligible. */
  truncated: boolean;
  totals: { people: number; companies: number; connections: number };
}

/** Placement is seeded from the node id, never Math.random, so it is stable across renders. */
export function hashUnit(text: string, salt = 0): number {
  let hash = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822507) >>> 0;
  hash ^= hash >>> 13;
  return (hash >>> 0) / 4294967296;
}

const byDegree = (a: TvConnectionNode, b: TvConnectionNode) =>
  b.degree - a.degree || (a.id < b.id ? -1 : 1);

export interface Section {
  people: string[];
  companies: string[];
}

const MIN_SECTION_PEOPLE = 3;
const MAX_SECTIONS = 12;

/**
 * Deterministic label propagation over the people, with companies as fixed
 * anchors (they vote with half weight but never change). Same snapshot, same
 * sections; ids are hashed for the visit order, never Math.random. Sections are
 * ordered by size so the camera starts with the biggest group. Graphs too
 * small to split return no sections and the wall just shows the overview.
 */
export function detectSections(nodes: TvConnectionNode[], edges: TvConnectionEdge[]): Section[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const people = nodes.filter((node) => node.kind === "person");
  if (people.length < MIN_SECTION_PEOPLE * 2) return [];
  // Communities come from person-person links only: sponsors are linked to most people and
  // would merge every group (and drag everyone to one center).
  const adjacency = new Map<string, string[]>(nodes.map((node) => [node.id, []]));
  const companyLinks = new Map<string, string[]>(nodes.map((node) => [node.id, []]));
  for (const edge of edges) {
    const a = byId.get(edge.source);
    const b = byId.get(edge.target);
    if (edge.source === edge.target || !a || !b) continue;
    if (a.kind === "company" || b.kind === "company") {
      const [company, person] = a.kind === "company" ? [a, b] : [b, a];
      if (person.kind === "person") companyLinks.get(company.id)?.push(person.id);
      continue;
    }
    adjacency.get(edge.source)?.push(edge.target);
    adjacency.get(edge.target)?.push(edge.source);
  }
  const label = new Map(people.map((node) => [node.id, node.id]));
  const order = people.map((node) => node.id).sort((a, b) => hashUnit(a, 7) - hashUnit(b, 7));
  for (let round = 0; round < 15; round++) {
    let changed = false;
    for (const id of order) {
      const votes = new Map<string, number>();
      for (const other of adjacency.get(id) ?? []) {
        // Hubs link across every group; their vote is diluted so they do not merge the groups.
        const weight = 1 / Math.max(1, (adjacency.get(other)?.length ?? 1) / 10);
        const vote = label.get(other) as string;
        votes.set(vote, (votes.get(vote) ?? 0) + weight);
      }
      const current = label.get(id) as string;
      let best = current;
      let bestWeight = votes.get(current) ?? 0;
      for (const [vote, weight] of votes) {
        if (weight > bestWeight || (weight === bestWeight && vote < best && vote !== current)) {
          best = vote;
          bestWeight = weight;
        }
      }
      if (best !== current) {
        label.set(id, best);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map<string, TvConnectionNode[]>();
  for (const person of people) {
    const key = label.get(person.id) as string;
    groups.set(key, [...(groups.get(key) ?? []), person]);
  }
  const kept = [...groups.entries()]
    .filter(([, members]) => members.length >= MIN_SECTION_PEOPLE)
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .slice(0, MAX_SECTIONS);
  const home = new Map<string, number>();
  for (const company of nodes.filter((node) => node.kind === "company")) {
    const tally = new Map<number, number>();
    for (const other of companyLinks.get(company.id) ?? []) {
      const index = kept.findIndex(([, members]) => members.some((m) => m.id === other));
      if (index >= 0) tally.set(index, (tally.get(index) ?? 0) + 1);
    }
    let best = -1;
    let count = 0;
    for (const [index, n] of [...tally].sort((a, b) => a[0] - b[0]))
      if (n > count) {
        best = index;
        count = n;
      }
    if (best >= 0) home.set(company.id, best);
  }
  return kept.map(([, members], index) => {
    const companies = nodes
      .filter((node) => home.get(node.id) === index)
      .sort(byDegree)
      .map((node) => node.id);
    const sorted = [...members].sort(byDegree);
    return { people: sorted.map((n) => n.id), companies };
  });
}

/** Only this many of a section's most-connected people are named. */
export const TV_NAMED_PER_SECTION = 9;

/**
 * People of a section the wall may name. The API publishes exactly these names and the wall
 * draws from the same list, so neither side can widen it alone.
 */
export function namedPeople(section: Section): string[] {
  return section.people.slice(0, TV_NAMED_PER_SECTION);
}

/** A graph with at most this many people has room to name every one of them. */
export const TV_NAME_EVERYONE_MAX = 30;

export function wallNamedPeople(nodes: TvConnectionNode[], edges: TvConnectionEdge[]): string[] {
  const people = nodes.filter((node) => node.kind === "person").sort(byDegree);
  if (people.length <= TV_NAME_EVERYONE_MAX) return people.map((node) => node.id);
  const sections = detectSections(nodes, edges);
  if (sections.length > 0) return sections.flatMap(namedPeople);
  return people.slice(0, TV_NAMED_PER_SECTION).map((node) => node.id);
}
