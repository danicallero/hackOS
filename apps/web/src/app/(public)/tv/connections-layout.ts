import {
  detectSections,
  hashUnit,
  type Section,
  type TvConnectionEdge,
  type TvConnectionNode,
} from "@hackos/shared/tv-connections";

/**
 * #934, #935: deterministic and seeded from previous positions, so a polling wall never makes the
 * graph jump.
 */

export interface Point {
  x: number;
  y: number;
}
export type Positions = Map<string, Point>;

const MARGIN = 0.04;
/** Caps the O(n²) repulsion pass, in pair evaluations. */
const PAIR_BUDGET = 4e7;

/** Locale-independent, so ids sort the same on every wall. */
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const clamp = (value: number) => Math.min(1 - MARGIN, Math.max(MARGIN, value));

function seedPoint(id: string, anchor: Point | null, home: Point): Point {
  const angle = hashUnit(id, 1) * Math.PI * 2;
  if (anchor) {
    const radius = 0.015 + hashUnit(id, 2) * 0.02;
    return {
      x: clamp(anchor.x + Math.cos(angle) * radius),
      y: clamp(anchor.y + Math.sin(angle) * radius),
    };
  }
  const radius = Math.sqrt(hashUnit(id, 2)) * 0.09;
  return { x: home.x + Math.cos(angle) * radius, y: home.y + Math.sin(angle) * radius };
}

const RING = { rx: 0.4, ry: 0.3 };
export function communityAnchors(count: number): Point[] {
  if (count <= 1) return count === 1 ? [{ x: 0.5, y: 0.5 }] : [];
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    return { x: 0.5 + RING.rx * Math.cos(angle), y: 0.5 + RING.ry * Math.sin(angle) };
  });
}

/** Companies never sit at the center of gravity. */
const COMPANY_RING = { rx: 0.56, ry: 0.43 };
const companyCount = (flags: boolean[]) => flags.filter(Boolean).length;

export function placeCompanyAngles(order: number[], preferred: number[]): number[] {
  const m = preferred.length;
  const TAU = Math.PI * 2;
  if (m < 2) return preferred;
  const minGap = (TAU / m) * 0.6;
  const norm = preferred.map((a) => ((a % TAU) + TAU) % TAU);
  const idx = norm.map((_, k) => k).sort((p, q) => norm[p] - norm[q] || order[p] - order[q]);
  const ang = idx.map((k) => norm[k]);
  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    for (let k = 0; k < m; k++) {
      const next = (k + 1) % m;
      const gap = (ang[next] - ang[k] + TAU) % TAU;
      if (gap < minGap) {
        const push = (minGap - gap) / 2;
        ang[k] -= push;
        ang[next] += push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const out = new Array<number>(m);
  idx.forEach((k, r) => {
    out[k] = ang[r];
  });
  return out;
}

/**
 * A few links must read one by one, while many add up to a solid mass. Company links fade faster
 * than links between people, so the groups stand out.
 */
export function linkAlpha(
  personDegree: number,
  mode: "overview" | "focus" | "dim",
  companyDegree?: number,
  totalEdges = Number.POSITIVE_INFINITY,
): number {
  const hub = Math.sqrt(Math.max(1, personDegree));
  if (companyDegree !== undefined) {
    // A sponsor has hundreds of spokes, so in the overview its ink is shared over its degree.
    if (mode === "dim") return 0.02;
    if (mode === "focus") return 0.6 / (1 + 0.05 * hub);
    return Math.max(
      Math.min(0.03, 3 / Math.max(1, companyDegree)),
      Math.min(0.95, 24 / Math.max(1, totalEdges)),
    );
  }
  if (mode === "dim") return 0.06;
  if (mode === "focus") return 0.85 / (1 + 0.05 * hub);
  return Math.max(0.2 / (1 + 0.05 * hub), Math.min(0.95, 5 / Math.sqrt(Math.max(1, totalEdges))));
}

/** Screen pixels: the lines are drawn with `non-scaling-stroke`. */
export function linkWidth(totalEdges: number, focused: boolean, unit: number): number {
  const sparse = Math.min(5, Math.max(1, 42 / Math.sqrt(Math.max(1, totalEdges))));
  return (focused ? Math.max(2.4, sparse) : sparse) * unit;
}

/** A logo never sits under another node: people, and the later of two logos, move. */
function clearLogos(
  ids: string[],
  points: Point[],
  radius: ArrayLike<number>,
  isCompany: boolean[],
): void {
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let c = 0; c < ids.length; c++) {
      if (!isCompany[c]) continue;
      for (let j = 0; j < ids.length; j++) {
        if (j === c || (isCompany[j] && j < c)) continue;
        const need = (radius[c] + radius[j]) * 1.15;
        const dx = points[j].x - points[c].x;
        const dy = points[j].y - points[c].y;
        const d = Math.hypot(dx, dy);
        if (d >= need) continue;
        const angle = d < 1e-9 ? hashUnit(ids[j], 9) * Math.PI * 2 : Math.atan2(dy, dx);
        points[j] = {
          x: points[c].x + Math.cos(angle) * need,
          y: points[c].y + Math.sin(angle) * need,
        };
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/** Up to here every link can be followed by eye, so the drawing is optimized for few crossings. */
const SMALL_GRAPH_MAX = 24;
/** One link of a small graph, in unit-square coordinates. */
const HOP = 0.15;
const UNREACHABLE_HOPS = 2.5;
/** Logos are wide, and shared visitors would otherwise pull them onto each other. */
const LOGO_HOPS = 3;
const LAYOUT_ATTEMPTS = 16;

function hopDistances(neighbours: number[][], isCompany: boolean[]): number[][] {
  return neighbours.map((_, start) => {
    const hops = neighbours.map(() => Number.POSITIVE_INFINITY);
    hops[start] = 0;
    const queue = [start];
    for (const i of queue)
      for (const j of neighbours[i])
        if (hops[j] === Number.POSITIVE_INFINITY) {
          hops[j] = hops[i] + 1;
          queue.push(j);
        }
    return hops.map((h, i) => {
      const distance = h === Number.POSITIVE_INFINITY ? UNREACHABLE_HOPS : h;
      return isCompany[start] && isCompany[i] ? Math.max(LOGO_HOPS, distance) : distance;
    });
  });
}

/** Stress majorization: screen distance follows the number of links between two nodes. */
function relaxStress(points: Point[], hops: number[][]): void {
  for (let step = 0; step < 200; step++)
    for (let i = 0; i < points.length; i++) {
      let sx = 0;
      let sy = 0;
      let total = 0;
      for (let j = 0; j < points.length; j++) {
        if (i === j) continue;
        const dx = points[i].x - points[j].x;
        const dy = points[i].y - points[j].y;
        const pull = hops[i][j] / Math.max(Math.hypot(dx, dy), 1e-6);
        const weight = 1 / hops[i][j] ** 2;
        sx += weight * (points[j].x + dx * pull);
        sy += weight * (points[j].y + dy * pull);
        total += weight;
      }
      if (total > 0) points[i] = { x: sx / total, y: sy / total };
    }
}

const side = (a: Point, b: Point, c: Point) =>
  Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
const segmentsCross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Crossed links, and nodes that look linked because a line passes through them. */
export function countTangles(points: Point[], links: Array<[number, number]>, near: number) {
  let tangles = 0;
  links.forEach(([a, b], k) => {
    for (const [c, d] of links.slice(k + 1)) {
      if (a === c || a === d || b === c || b === d) continue;
      if (segmentsCross(points[a], points[b], points[c], points[d])) tangles++;
    }
    points.forEach((p, i) => {
      if (i !== a && i !== b && segmentDistance(p, points[a], points[b]) < near) tangles++;
    });
  });
  return tangles;
}

/** Turns the longest direction to the horizontal, the long side of a wall. */
function levelled(points: Point[]): Point[] {
  const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const p of points) {
    xx += (p.x - cx) ** 2;
    yy += (p.y - cy) ** 2;
    xy += (p.x - cx) * (p.y - cy);
  }
  const angle = -Math.atan2(2 * xy, xx - yy) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map((p) => ({
    x: (p.x - cx) * cos - (p.y - cy) * sin,
    y: (p.x - cx) * sin + (p.y - cy) * cos,
  }));
}

function layoutSmallGraph(
  ids: string[],
  links: Array<[number, number]>,
  neighbours: number[][],
  isCompany: boolean[],
  previous?: Positions,
): Point[] {
  const hops = hopDistances(neighbours, isCompany);
  const toUnit = (p: Point) => ({ x: 0.5 + p.x * HOP, y: 0.5 + p.y * HOP });
  if (previous && ids.some((id) => previous.has(id))) {
    const known = ids.map((id) => {
      const p = previous.get(id);
      return p && { x: (p.x - 0.5) / HOP, y: (p.y - 0.5) / HOP };
    });
    const points = known.map((own, i) => {
      if (own) return own;
      const around = neighbours[i].map((j) => known[j]).filter((p): p is Point => Boolean(p));
      const from = spawnPoint({ x: 0, y: 0 }, around);
      const angle = hashUnit(ids[i], 1) * Math.PI * 2;
      return { x: from.x + Math.cos(angle), y: from.y + Math.sin(angle) };
    });
    relaxStress(points, hops);
    return points.map(toUnit);
  }
  let best: Point[] = [];
  let fewest = Number.POSITIVE_INFINITY;
  for (let attempt = 0; attempt < LAYOUT_ATTEMPTS && fewest > 0; attempt++) {
    const points = ids.map((id) => {
      const angle = hashUnit(id, 20 + attempt) * Math.PI * 2;
      const radius = 1 + hashUnit(id, 60 + attempt);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
    relaxStress(points, hops);
    const tangles = countTangles(points, links, 0.25);
    if (tangles < fewest) [best, fewest] = [points, tangles];
  }
  return levelled(best).map(toUnit);
}

/** Runs a bounded simulation once; `previous` positions are only gently relaxed. */
export function layoutGraph(
  nodes: TvConnectionNode[],
  edges: TvConnectionEdge[],
  previous?: Positions,
): Positions {
  const ids = nodes.map((node) => node.id).sort(byCodePoint);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const index = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const result: Positions = new Map();
  if (n === 0) return result;

  const links: Array<[number, number]> = [];
  const neighbours: number[][] = ids.map(() => []);
  const seen = new Set<string>();
  for (const edge of edges) {
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a === undefined || b === undefined || a === b) continue;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push([a, b]);
    neighbours[a].push(b);
    neighbours[b].push(a);
  }
  const isCompany = ids.map((id) => byId.get(id)?.kind === "company");
  if (n <= SMALL_GRAPH_MAX) {
    const points = layoutSmallGraph(ids, links, neighbours, isCompany, previous);
    const marks = ids.map((id) => {
      const node = byId.get(id);
      return node ? nodeRadius(node.degree, node.kind, markScale(n) / 1000) : 0;
    });
    clearLogos(ids, points, marks, isCompany);
    ids.forEach((id, i) => {
      result.set(id, points[i]);
    });
    return result;
  }

  const sections = detectSections(nodes, edges);
  const anchors = communityAnchors(sections.length);
  const centre = { x: 0.5, y: 0.5 };
  const community = new Int16Array(n).fill(-1);
  sections.forEach((section, c) => {
    for (const id of section.people) {
      const i = index.get(id);
      if (i !== undefined) community[i] = c;
    }
  });
  for (let i = 0; i < n; i++) {
    if (isCompany[i] || community[i] >= 0) continue;
    const votes = new Map<number, number>();
    for (const j of neighbours[i])
      if (!isCompany[j] && community[j] >= 0)
        votes.set(community[j], (votes.get(community[j]) ?? 0) + 1);
    let best = -1;
    let count = 0;
    for (const [c, v] of [...votes].sort((p, q) => p[0] - q[0]))
      if (v > count) [best, count] = [c, v];
    community[i] = best;
  }
  // Companies never join communities.
  let slot = 0;
  const diffuse = companyCount(isCompany) || 1;
  const companyAngle = (i: number, id: string): number => {
    const tally = new Map<number, number>();
    for (const j of neighbours[i])
      if (!isCompany[j] && community[j] >= 0)
        tally.set(community[j], (tally.get(community[j]) ?? 0) + 1);
    let total = 0;
    let top = 0;
    let topCommunity = -1;
    for (const [c, v] of [...tally].sort((p, q) => p[0] - q[0])) {
      total += v;
      if (v > top) [top, topCommunity] = [v, c];
    }
    if (total === 0) return hashUnit(id, 5) * Math.PI * 2;
    if (top / total >= 0.6)
      return Math.atan2(
        (anchors[topCommunity].y - 0.5) / RING.ry,
        (anchors[topCommunity].x - 0.5) / RING.rx,
      );
    const k = slot++;
    return -Math.PI / 2 + Math.PI / Math.max(1, sections.length) + (2 * Math.PI * k) / diffuse;
  };
  const home: Point[] = ids.map(() => centre);
  for (let i = 0; i < n; i++)
    if (!isCompany[i] && community[i] >= 0) home[i] = anchors[community[i]];
  const companyIdx = ids.map((_, i) => i).filter((i) => isCompany[i]);
  const preferred = companyIdx.map((i) => companyAngle(i, ids[i]));
  placeCompanyAngles(companyIdx, preferred).forEach((angle, k) => {
    home[companyIdx[k]] = {
      x: 0.5 + COMPANY_RING.rx * Math.cos(angle),
      y: 0.5 + COMPANY_RING.ry * Math.sin(angle),
    };
  });

  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const placed = new Uint8Array(n);
  const isKept = new Uint8Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    const old = previous?.get(ids[i]);
    if (old) {
      x[i] = old.x;
      y[i] = old.y;
      placed[i] = 1;
      isKept[i] = 1;
      kept++;
    }
  }
  // Several passes let chains of new nodes anchor on each other.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      if (placed[i] && (isKept[i] || pass < 2)) continue;
      let sx = 0;
      let sy = 0;
      let count = 0;
      for (const j of neighbours[i]) {
        if (isCompany[i] || !placed[j] || isCompany[j]) continue;
        sx += x[j];
        sy += y[j];
        count++;
      }
      if (count === 0 && pass < 2 && !isCompany[i]) continue; // logos seed on their ring slot
      const point = seedPoint(ids[i], count ? { x: sx / count, y: sy / count } : null, home[i]);
      x[i] = point.x;
      y[i] = point.y;
      placed[i] = 1;
    }
  }

  const mostlyKnown = kept / n > 0.8;
  const maxIterations = mostlyKnown ? 40 : 220;
  const iterations = Math.max(25, Math.min(maxIterations, Math.floor(PAIR_BUDGET / (n * n))));
  // `gap` is in unit-square coordinates (about 1000 px of world).
  const weight = new Float64Array(n);
  const gap = new Float64Array(n);
  const radius = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const node = byId.get(ids[i]);
    const r = node ? nodeRadius(node.degree, node.kind, 1) : 3;
    radius[i] = r / 1000;
    // The final pass keeps logos clear, so their weight stays low enough not to shove the graph
    // away.
    weight[i] = node?.kind === "company" ? 8 : (r / 4) ** 1.25;
    gap[i] = (r / 1000) * 1.5;
  }
  const rest = 0.6 / Math.sqrt(n);
  const repulsion = 0.25 / n;
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  let alpha = mostlyKnown ? 0.12 : 1;
  const cooling = (0.01 / alpha) ** (1 / iterations);
  const linkRest = new Float64Array(links.length);
  const linkStiff = new Float64Array(links.length);
  links.forEach(([a, b], k) => {
    if (isCompany[a] || isCompany[b]) {
      // Sponsor spokes must not collapse people onto the logo.
      linkRest[k] = rest * 3;
      linkStiff[k] = 0.004;
    } else if (community[a] >= 0 && community[a] === community[b]) {
      linkRest[k] = rest * 0.7;
      linkStiff[k] = 0.6;
    } else {
      linkRest[k] = rest * 4;
      linkStiff[k] = 0.02;
    }
  });

  for (let step = 0; step < iterations; step++) {
    fx.fill(0);
    fy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[i] - x[j];
        let dy = y[i] - y[j];
        let d2 = dx * dx + dy * dy;
        if (d2 > 0.16) continue; // beyond ~0.4 the push is negligible
        if (d2 < 1e-8) {
          dx = hashUnit(ids[i], 3 + step) - 0.5;
          dy = hashUnit(ids[j], 4 + step) - 0.5;
          d2 = dx * dx + dy * dy + 1e-8;
        }
        const w = Math.sqrt(weight[i] * weight[j]);
        let f = (repulsion * w) / d2;
        const min = gap[i] + gap[j];
        if (d2 < min * min) f += (repulsion * 4 * w) / d2;
        fx[i] += dx * f;
        fy[i] += dy * f;
        fx[j] -= dx * f;
        fy[j] -= dy * f;
      }
    }
    links.forEach(([a, b], k) => {
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const dist = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const f = ((dist - linkRest[k]) / dist) * linkStiff[k];
      // A logo is pulled by dozens of links, so damp it.
      const fa = isCompany[a] ? 1 / Math.sqrt(neighbours[a].length) : 1;
      const fb = isCompany[b] ? 1 / Math.sqrt(neighbours[b].length) : 1;
      fx[a] += dx * f * fa;
      fy[a] += dy * f * fa;
      fx[b] -= dx * f * fb;
      fy[b] -= dy * f * fb;
    });
    for (let i = 0; i < n; i++) {
      const pull = isCompany[i] ? 2.5 : community[i] >= 0 ? 1.1 : 0.12;
      fx[i] += (home[i].x - x[i]) * pull;
      fy[i] += (home[i].y - y[i]) * pull;
      const mag = Math.hypot(fx[i], fy[i]);
      const cap = 0.03 * alpha;
      const scale = mag > cap ? cap / mag : 1;
      // A hard clamp at the unit square piled nodes into straight columns.
      x[i] = Math.max(-0.6, Math.min(1.6, x[i] + fx[i] * scale * alpha));
      y[i] = Math.max(-0.6, Math.min(1.6, y[i] + fy[i] * scale * alpha));
    }
    alpha *= cooling;
  }

  const settled = ids.map((_, i) => ({ x: x[i], y: y[i] }));
  clearLogos(ids, settled, radius, isCompany);
  ids.forEach((id, i) => {
    result.set(id, settled[i]);
  });
  return result;
}

const MAX_STRETCH = 1.5;
/** Keeps two linked people from ending up at opposite corners of an almost empty wall. */
const MAX_FIT = 2.3;

/** Centers the layout in the box; a portrait screen gets it on its side. */
export function fitToBox(
  positions: Positions,
  width: number,
  height: number,
  pad: { x: number; top: number; bottom: number },
): Positions {
  const turned = height > width;
  const points = [...positions].map(([id, p]) => ({
    id,
    x: turned ? p.y : p.x,
    y: turned ? p.x : p.y,
  }));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const limit = MAX_FIT * Math.min(width, height);
  const freeX = Math.max(0, width - pad.x * 2);
  const freeY = Math.max(0, height - pad.top - pad.bottom);
  const fitX = Math.min(limit, freeX / Math.max(maxX - minX, 1e-6));
  const fitY = Math.min(limit, freeY / Math.max(maxY - minY, 1e-6));
  const scaleX = Math.min(fitX, fitY * MAX_STRETCH);
  const scaleY = Math.min(fitY, fitX * MAX_STRETCH);
  return new Map(
    points.map((p) => [
      p.id,
      {
        x: pad.x + freeX / 2 + (p.x - (minX + maxX) / 2) * scaleX,
        y: pad.top + freeY / 2 + (p.y - (minY + maxY) / 2) * scaleY,
      },
    ]),
  );
}

/** -1 is the overview, which also returns after every `every` sections. */
export function buildSequence(sectionCount: number, every = 3): number[] {
  const steps: number[] = [-1];
  for (let i = 0; i < sectionCount; i++) {
    steps.push(i);
    if ((i + 1) % every === 0 && i + 1 < sectionCount) steps.push(-1);
  }
  return sectionCount === 0 ? steps : [...steps, -1];
}

export interface Camera {
  zoom: number;
  cx: number;
  cy: number;
}

export function cameraFor(
  section: Section | null,
  world: Map<string, Point>,
  width: number,
  height: number,
): Camera {
  const overview = { zoom: 1, cx: width / 2, cy: height / 2 };
  if (!section) return overview;
  // A logo far from the section's people is left out rather than widening the frame.
  const pts = section.people.map((id) => world.get(id)).filter((p): p is Point => Boolean(p));
  if (pts.length === 0) return overview;
  const trim = pts.length >= 12 ? Math.floor(pts.length * 0.06) : 0;
  const range = (values: number[]): [number, number] => {
    const sorted = [...values].sort((p, q) => p - q);
    return [sorted[trim], sorted[sorted.length - 1 - trim]];
  };
  let [minX, maxX] = range(pts.map((p) => p.x));
  let [minY, maxY] = range(pts.map((p) => p.y));
  const padX = (maxX - minX) * 0.2;
  const padY = (maxY - minY) * 0.2;
  for (const id of section.companies) {
    const point = world.get(id);
    if (!point) continue;
    if (
      point.x >= minX - padX &&
      point.x <= maxX + padX &&
      point.y >= minY - padY &&
      point.y <= maxY + padY
    ) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  const span = Math.min(width, height) * 0.2;
  const zoom = Math.min(
    5,
    Math.max(
      1.3,
      Math.min(
        (width * 0.8) / Math.max(maxX - minX, span),
        (height * 0.7) / Math.max(maxY - minY, span),
      ),
    ),
  );
  return { zoom, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 + (height * 0.03) / zoom };
}

export interface LabelCandidate {
  id: string;
  text: string;
  x: number;
  y: number;
  r: number;
  priority: number;
}
export interface PlacedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
}
/** Screen space. */
export interface Obstacle {
  id: string;
  x: number;
  y: number;
  r: number;
}

type Box = [number, number, number, number];

function lengthInside([a, b]: [Point, Point], [left, top, right, bottom]: Box): number {
  let from = 0;
  let to = 1;
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, left, right],
    [a.y, b.y - a.y, top, bottom],
  ]) {
    if (delta === 0) {
      if (start < low || start > high) return 0;
      continue;
    }
    const t = [(low - start) / delta, (high - start) / delta];
    from = Math.max(from, Math.min(...t));
    to = Math.min(to, Math.max(...t));
  }
  return Math.max(0, to - from) * Math.hypot(b.x - a.x, b.y - a.y);
}

/** Each name takes the free side of its dot where it hides the least of the `lines`. */
export function selectLabels(
  candidates: LabelCandidate[],
  width: number,
  height: number,
  fontSize: number,
  max: number,
  obstacles: Obstacle[] = [],
  lines: Array<[Point, Point]> = [],
): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const boxes: Box[] = [];
  const margin = fontSize * 0.5;
  const sorted = [...candidates]
    .filter((c) => c.text.trim())
    .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  const hits = (a: number[], b: number[]) =>
    a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  for (const c of sorted) {
    if (placed.length >= max) break;
    if (c.x < 0 || c.x > width || c.y < 0 || c.y > height) continue;
    const textWidth = c.text.length * fontSize * 0.58;
    const half = fontSize * 0.7;
    const gap = c.r + fontSize * 0.3;
    const options: Array<{ anchor: PlacedLabel["anchor"]; x: number; y: number; left: number }> = [
      { anchor: "start", x: c.x + gap, y: c.y, left: c.x + gap },
      { anchor: "end", x: c.x - gap, y: c.y, left: c.x - gap - textWidth },
      { anchor: "middle", x: c.x, y: c.y - c.r - half, left: c.x - textWidth / 2 },
      { anchor: "middle", x: c.x, y: c.y + c.r + half, left: c.x - textWidth / 2 },
      ...[-1, 1].flatMap((up): typeof options => {
        const y = c.y + up * (c.r * 0.7 + half);
        const out = c.r * 0.7 + fontSize * 0.1;
        return [
          { anchor: "start", x: c.x + out, y, left: c.x + out },
          { anchor: "end", x: c.x - out, y, left: c.x - out - textWidth },
        ];
      }),
    ];
    let best: { box: Box; option: (typeof options)[number] } | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const option of options) {
      const box: Box = [
        option.left - 4,
        option.y - half,
        option.left + textWidth + 4,
        option.y + half,
      ];
      if (box[0] < margin || box[2] > width - margin || box[1] < margin || box[3] > height - margin)
        continue;
      if (boxes.some((o) => hits(box, o))) continue;
      if (
        obstacles.some(
          (o) => o.id !== c.id && hits(box, [o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r]),
        )
      )
        continue;
      const hidden = lines.reduce((sum, line) => sum + lengthInside(line, box), 0);
      if (hidden >= least) continue;
      best = { box, option };
      least = hidden;
      if (hidden === 0) break;
    }
    if (!best) continue;
    boxes.push(best.box);
    const { x, y, anchor } = best.option;
    placed.push({ id: c.id, text: c.text, x, y, anchor });
  }
  return placed;
}

const COMPANY_MIN = 34;
const COMPANY_MAX = 52;
const COMPANY_FULL_DEGREE = 400;
const PERSON_BASE = 2.9;
const PERSON_EXPONENT = 0.568;
/** Equal to COMPANY_MIN, which tanh never reaches, so companies stay bigger than people. */
const PERSON_SOFT_CAP = 34;

/** Absolute degree scale, so sizes do not change with the snapshot's max degree. */
export function personRadius(degree: number): number {
  const raw = PERSON_BASE * Math.max(1, degree) ** PERSON_EXPONENT;
  return PERSON_SOFT_CAP * Math.tanh(raw / PERSON_SOFT_CAP);
}

export function nodeRadius(degree: number, kind: "person" | "company", unit: number): number {
  // Log scale, so a popular sponsor reads bigger without swallowing the screen.
  if (kind === "company")
    return (
      unit *
      (COMPANY_MIN +
        (COMPANY_MAX - COMPANY_MIN) *
          Math.min(1, Math.log1p(degree) / Math.log1p(COMPANY_FULL_DEGREE)))
    );
  return unit * Math.max(8, personRadius(degree));
}

/** A handful of nodes gets bigger marks, so an early wall does not look empty. */
export const markScale = (count: number) =>
  Math.min(1.6, Math.max(1, Math.sqrt(40 / Math.max(1, count))));

/** Company squares grow with sqrt(zoom) so they never hide a zoomed section. */
export function apparentRadius(
  degree: number,
  kind: "person" | "company",
  unit: number,
  zoom: number,
): number {
  const r = nodeRadius(degree, kind, unit);
  return kind === "company" ? r * zoom ** 0.25 : r * zoom;
}

export interface Snapshot {
  nodes: TvConnectionNode[];
  edges: TvConnectionEdge[];
}

export const edgeKey = (e: TvConnectionEdge): string => `${e.source}|${e.target}`;

export function snapshotSignature(nodes: TvConnectionNode[], edges: TvConnectionEdge[]): string {
  const n = nodes.map(
    (x) => `${x.id}:${x.kind}:${x.label}:${x.degree}:${x.logoUrl ?? ""}:${x.logoNegativeUrl ?? ""}`,
  );
  return `${n.sort(byCodePoint).join("|")}#${edges.map(edgeKey).sort(byCodePoint).join("|")}`;
}

export interface SnapshotDiff {
  addedNodes: string[];
  removedNodes: string[];
  keptNodes: string[];
  addedEdges: string[];
  removedEdges: string[];
  keptEdges: string[];
}

export function diffSnapshots(prev: Snapshot | null, next: Snapshot): SnapshotDiff {
  const split = (before: string[], after: string[]) => {
    const was = new Set(before);
    const is = new Set(after);
    return {
      added: after.filter((k) => !was.has(k)),
      removed: before.filter((k) => !is.has(k)),
      kept: after.filter((k) => was.has(k)),
    };
  };
  const n = split(
    prev?.nodes.map((x) => x.id) ?? [],
    next.nodes.map((x) => x.id),
  );
  const e = split(prev?.edges.map(edgeKey) ?? [], next.edges.map(edgeKey));
  return {
    addedNodes: n.added,
    removedNodes: n.removed,
    keptNodes: n.kept,
    addedEdges: e.added,
    removedEdges: e.removed,
    keptEdges: e.kept,
  };
}

export function createCoalescer<T>() {
  let pending: T | null = null;
  return {
    /** Null means it was parked behind a running transition. */
    offer(next: T, busy: boolean): T | null {
      if (busy) {
        pending = next;
        return null;
      }
      pending = null;
      return next;
    },
    release(): T | null {
      const next = pending;
      pending = null;
      return next;
    },
  };
}

/** Never falls back to the origin. */
export function spawnPoint(own: Point, neighbours: Point[]): Point {
  if (neighbours.length === 0) return own;
  const x = neighbours.reduce((a, n) => a + n.x, 0) / neighbours.length;
  const y = neighbours.reduce((a, n) => a + n.y, 0) / neighbours.length;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : own;
}
