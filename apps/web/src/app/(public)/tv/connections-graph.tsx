"use client";

import {
  detectSections,
  type Section,
  TV_NAME_EVERYONE_MAX,
  type TvConnectionEdge,
  type TvConnectionNode,
} from "@hackos/shared/tv-connections";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useElementSize } from "@/hooks/use-element-size";
import { useInkLogo } from "@/lib/ink-logo";
import {
  apparentRadius,
  buildSequence,
  type Camera,
  cameraFor,
  createCoalescer,
  diffSnapshots,
  edgeKey,
  fitToBox,
  type LabelCandidate,
  layoutGraph,
  linkAlpha,
  linkWidth,
  markScale,
  nodeRadius,
  type Obstacle,
  type Positions,
  type Snapshot,
  selectLabels,
  snapshotSignature,
  spawnPoint,
} from "./connections-layout";

/** Steps follow the wall clock, so every screen shows the same group at the same moment. */
export const STEP_MS = 12_000;
export const MOVE_MS = 1_200;
export const LABEL_LEAD_MS = 300;
export const DATA_MS = 1_000;

/** Brand rule: flat colors only, no glow or gradient. */
const PALETTE = {
  person: "var(--brand-blue)",
  edge: "var(--brand-blue)",
  foreground: "var(--brand-cream)",
  neutral: "var(--brand-cream)",
  neutralRing: "var(--brand-blue)",
  neutralText: "var(--brand-ink)",
  halo: "var(--brand-ink)",
  canvas: "var(--brand-ink)",
  dark: true,
} as const;
type Palette = typeof PALETTE;

/** Same fallback rule as SponsorLogo. */
export function logoCandidates(node: TvConnectionNode, dark: boolean): string[] {
  const urls = dark ? [node.logoNegativeUrl, node.logoUrl] : [node.logoUrl];
  return urls.filter((u, i, all): u is string => Boolean(u) && all.indexOf(u) === i);
}

function LogoPlate({ logo, r }: { logo: string; r: number }) {
  // A white logo would vanish on the pale plate.
  const light = useInkLogo([logo])?.light;
  return (
    <>
      <rect
        x={-r}
        y={-r}
        width={r * 2}
        height={r * 2}
        fill={light ? PALETTE.canvas : PALETTE.neutral}
        stroke={PALETTE.neutralRing}
        strokeWidth={r * 0.08}
      />
      <image
        href={logo}
        x={-r * 0.78}
        y={-r * 0.78}
        width={r * 1.56}
        height={r * 1.56}
        preserveAspectRatio="xMidYMid meet"
      />
    </>
  );
}

/** Probed off-DOM so a dead URL falls back instead of drawing a broken image. */
function useResolvedLogos(nodes: TvConnectionNode[], dark: boolean): Map<string, string | null> {
  const [resolved, setResolved] = useState<Map<string, string | null>>(new Map());
  const started = useRef(new Set<string>());
  useEffect(() => {
    for (const node of nodes) {
      if (node.kind !== "company") continue;
      const key = `${dark ? "d" : "l"}|${node.id}|${node.logoUrl}|${node.logoNegativeUrl}`;
      if (started.current.has(key)) continue;
      started.current.add(key);
      const done = (url: string | null) =>
        setResolved((m) => new Map(m).set(`${dark}|${node.id}`, url));
      const urls = logoCandidates(node, dark);
      const attempt = (i: number) => {
        const url = urls[i];
        if (!url) return done(null);
        const img = new Image();
        img.onload = () => done(url);
        img.onerror = () => attempt(i + 1);
        img.src = url;
      };
      attempt(0);
    }
  }, [nodes, dark]);
  return resolved;
}

export function plateLines(name: string): string[] {
  const text = name.trim();
  if (text.length <= 12) return [text];
  const words = text.split(/\s+/);
  if (words.length < 2) return [`${text.slice(0, 11)}…`];
  let best = 1;
  for (let i = 1; i < words.length; i++)
    if (
      Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length) <
      Math.abs(words.slice(0, best).join(" ").length - words.slice(best).join(" ").length)
    )
      best = i;
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")].map((l) =>
    l.length > 14 ? `${l.slice(0, 13)}…` : l,
  );
}

/** In plate radii: a plate is 3 wide, and its longest line keeps a margin inside the border. */
export const plateFontSize = (lines: string[]) =>
  Math.min(0.56, 2.6 / (0.62 * Math.max(1, ...lines.map((line) => line.length))));

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function usePlayback(): { visible: boolean; reduced: boolean } {
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setVisible(!document.hidden);
      setReduced(Boolean(query?.matches));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    query?.addEventListener?.("change", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      query?.removeEventListener?.("change", sync);
    };
  }, []);
  return { visible, reduced };
}

interface NodeState {
  x: number;
  y: number;
  o: number;
  s: number;
  /** 0 = in focus, 1 = out of focus. */
  d: number;
}
/** Logos grow with sqrt(zoom); dimmed nodes keep their screen size. */
export function nodeScale(st: NodeState, company: boolean, zoom: number): number {
  const base = company ? zoom ** -0.75 : zoom ** -0.3;
  return st.s * (base + ((company ? 0.4 : 1) / zoom - base) * st.d);
}
const DIM_ALPHA = 0.28;
interface EdgeState {
  o: number;
  w: number;
}
/** Below this many people the overview draws everyone. */
const OVERVIEW_PEOPLE_MIN = 60;
const NO_GHOSTS = { nodes: [] as TvConnectionNode[], edges: [] as TvConnectionEdge[] };

export function ConnectionsGraph({
  nodes: inNodes,
  edges: inEdges,
  label,
  onStep,
}: {
  nodes: TvConnectionNode[];
  edges: TvConnectionEdge[];
  label: string;
  onStep?: (focus: { slot: number; rotates: boolean }) => void;
}) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const { visible, reduced } = usePlayback();
  const previous = useRef<Positions | undefined>(undefined);
  const worldRef = useRef<SVGGElement>(null);
  const camera = useRef<Camera | null>(null);
  const frame = useRef(0);
  // The rAF loop writes this straight to the DOM; React reads it only for initial attributes, so a
  // re-render never resets a fade or move.
  const scene = useRef({
    nodes: new Map<string, NodeState>(),
    edges: new Map<string, EdgeState>(),
  });
  const palette: Palette = PALETTE;
  const [slot, setSlot] = useState(() => Math.floor(Date.now() / STEP_MS));
  // Labels show only while the real camera is at the one they were laid out for.
  const [rest, setRest] = useState<{ step: number; camera: Camera } | null>(null);
  const [settled, setSettled] = useState(false);
  const [shown, setShown] = useState(false);

  // A poll returns fresh arrays every time; only changed content is an update.
  const signature = useMemo(() => snapshotSignature(inNodes, inEdges), [inNodes, inEdges]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: identity follows content
  const incoming = useMemo<Snapshot>(() => ({ nodes: inNodes, edges: inEdges }), [signature]);
  const [committed, setCommitted] = useState<Snapshot>(incoming);
  // Updates that land mid-transition are coalesced and applied when it ends.
  const queue = useRef(createCoalescer<Snapshot>());
  const animating = useRef(false);
  useEffect(() => {
    const next = queue.current.offer(incoming, animating.current);
    if (next) setCommitted(next);
  }, [incoming]);
  const { nodes, edges } = committed;

  const positions = useMemo(() => {
    const next = layoutGraph(nodes, edges, previous.current);
    previous.current = next;
    return next;
  }, [nodes, edges]);
  const sections = useMemo(() => detectSections(nodes, edges), [nodes, edges]);
  const sequence = useMemo(() => buildSequence(sections.length), [sections.length]);
  // If a data change removes the current section, the slot resolves to its successor and the camera
  // eases there.
  const step = sequence[slot % sequence.length] ?? -1;
  const section: Section | null = sections[step] ?? null;
  const shownSection: Section | null = rest ? (sections[rest.step] ?? null) : null;

  const unit = Math.max(0.5, Math.min(width, height) / 1000);
  const markUnit = unit * markScale(nodes.length);
  const world = useMemo(() => {
    // Never less than the widest name plate (1.5 radii per side).
    const logo = nodeRadius(Number.POSITIVE_INFINITY, "company", markUnit) * 1.6;
    const padX = Math.min(Math.max(logo, width * 0.06), width * 0.2);
    const padTop = Math.min(Math.max(logo, height * 0.06), height * 0.2);
    const padBottom = padTop + 70 * unit;
    return fitToBox(positions, width, height, { x: padX, top: padTop, bottom: padBottom });
  }, [positions, width, height, unit, markUnit]);

  // A hidden tab holds still and rejoins the clock when shown.
  useEffect(() => {
    if (!visible || sequence.length < 2) return;
    const current = Math.floor(Date.now() / STEP_MS);
    if (current !== slot) {
      setSlot(current);
      return;
    }
    const timer = window.setTimeout(
      () => setSlot(Math.floor(Date.now() / STEP_MS)),
      Math.max(50, (slot + 1) * STEP_MS - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [visible, sequence.length, slot]);
  const rotates = sequence.length > 1;
  useEffect(() => {
    onStep?.({ slot, rotates });
  }, [onStep, slot, rotates]);

  const target = useMemo(
    () => cameraFor(section, world, width, height),
    [section, world, width, height],
  );

  const adjacency = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const edge of edges) {
      map.set(edge.source, [...(map.get(edge.source) ?? []), edge.target]);
      map.set(edge.target, [...(map.get(edge.target) ?? []), edge.source]);
    }
    return map;
  }, [edges]);

  const kinds = useMemo(() => new Map(nodes.map((n) => [n.id, n.kind])), [nodes]);
  // A crowded overview shows only the best connected; a section brings back its quieter neighbors.
  const hubs = useMemo(() => {
    const people = nodes.filter((n) => n.kind === "person");
    if (people.length <= OVERVIEW_PEOPLE_MIN) return null;
    const keep = Math.max(OVERVIEW_PEOPLE_MIN, Math.ceil(people.length * 0.2));
    return new Set(
      [...people]
        .sort((a, b) => b.degree - a.degree || (a.id < b.id ? -1 : 1))
        .slice(0, keep)
        .map((n) => n.id),
    );
  }, [nodes]);
  // Links to hidden people must not thin out the few that are on screen.
  const drawnLinks = useMemo(() => {
    const drawn = (id: string) => !hubs || kinds.get(id) === "company" || hubs.has(id);
    return edges.filter((edge) => drawn(edge.source) && drawn(edge.target)).length;
  }, [edges, hubs, kinds]);
  const lit = useMemo(() => {
    if (!section) return null;
    const set = new Set<string>([...section.people, ...section.companies]);
    for (const id of section.people) for (const other of adjacency.get(id) ?? []) set.add(other);
    return set;
  }, [section, adjacency]);
  const members = useMemo(
    () => (section ? new Set([...section.people, ...section.companies]) : null),
    [section],
  );

  // Logos sit on a cream plate, where the plain variant reads.
  const dark = false;
  const logos = useResolvedLogos(nodes, dark);
  const degrees = useMemo(() => new Map(nodes.map((n) => [n.id, n.degree])), [nodes]);
  // By the person end, so hub bundles stay faint.
  const personDegree = useCallback(
    (a: string, b: string) =>
      Math.max(
        kinds.get(a) === "person" ? (degrees.get(a) ?? 1) : 1,
        kinds.get(b) === "person" ? (degrees.get(b) ?? 1) : 1,
      ),
    [kinds, degrees],
  );

  const companyDegree = useCallback(
    (a: string, b: string) =>
      kinds.get(a) === "company"
        ? (degrees.get(a) ?? 1)
        : kinds.get(b) === "company"
          ? (degrees.get(b) ?? 1)
          : undefined,
    [kinds, degrees],
  );

  // Only ids unknown to the scene are touched, so this is idempotent under StrictMode and
  // re-renders.
  useMemo(() => {
    const sc = scene.current;
    // Before the box is measured every position is the origin, and seeding would park nodes in the
    // top-left corner.
    if (width === 0 || height === 0) return;
    const first = sc.nodes.size === 0 && !camera.current;
    // When almost every id changes (the hourly rotation), crossfade in place.
    const known = nodes.filter((n) => sc.nodes.has(n.id)).length;
    const replaced = !first && known < nodes.length * 0.3;
    for (const node of nodes) {
      if (sc.nodes.has(node.id)) continue;
      const p = world.get(node.id);
      if (!p) continue;
      if (first) {
        sc.nodes.set(node.id, {
          x: p.x,
          y: p.y,
          o: hubs && node.kind === "person" && !hubs.has(node.id) ? 0 : 1,
          s: 1,
          d: 0,
        });
        continue;
      }
      const at = replaced
        ? p
        : spawnPoint(
            p,
            (adjacency.get(node.id) ?? [])
              .map((id) => sc.nodes.get(id))
              .filter((n): n is NodeState => Boolean(n)),
          );
      sc.nodes.set(node.id, { x: at.x, y: at.y, o: 0, s: replaced ? 1 : 0.3, d: 0 });
    }
    if (!first)
      for (const edge of edges)
        if (!sc.edges.has(edgeKey(edge)))
          sc.edges.set(edgeKey(edge), { o: 0, w: linkWidth(drawnLinks, false, unit) });
  }, [nodes, edges, world, adjacency, unit, width, height, hubs, drawnLinks]);

  const history = useRef<{ cur: Snapshot; prev: Snapshot | null }>({
    cur: committed,
    prev: null,
  });
  const ghostSet = useMemo(() => {
    if (history.current.cur !== committed)
      history.current = { cur: committed, prev: history.current.cur };
    const prev = history.current.prev;
    if (!prev) return NO_GHOSTS;
    const diff = diffSnapshots(prev, committed);
    const gone = new Set(diff.removedNodes);
    const goneEdges = new Set(diff.removedEdges);
    return {
      nodes: prev.nodes.filter((n) => gone.has(n.id)),
      edges: prev.edges.filter((e) => goneEdges.has(edgeKey(e))),
    };
  }, [committed]);
  const [dropped, setDropped] = useState<Snapshot | null>(null);
  const ghosts = dropped === committed ? NO_GHOSTS : ghostSet;

  // One rAF loop writes straight to stable DOM nodes, avoiding a React reconciliation of ~1500
  // elements per frame. Retargeting starts from the live camera, so nothing snaps back. `logos`
  // re-runs it when company elements are redrawn.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useLayoutEffect(() => {
    const group = worldRef.current;
    if (!group || width === 0 || height === 0) {
      animating.current = false;
      return;
    }
    const sc = scene.current;
    interface NodeEntry {
      el: SVGElement;
      id: string;
      st: NodeState;
      from: NodeState;
      to: NodeState;
      company: boolean;
      moves: boolean;
      fades: boolean;
    }
    const inFrame = (p: { x: number; y: number }, margin: number) => {
      const sx = (p.x - target.cx) * target.zoom + width / 2;
      const sy = (p.y - target.cy) * target.zoom + height / 2;
      return sx >= margin && sx <= width - margin && sy >= margin && sy <= height - margin;
    };
    const focused = new Map<string, boolean>();
    const nodeEntries: NodeEntry[] = [];
    const entryById = new Map<string, NodeEntry>();
    for (const el of group.querySelectorAll<SVGElement>("[data-nid]")) {
      const id = el.dataset.nid as string;
      const st = sc.nodes.get(id);
      if (!st) continue;
      const ghost = el.dataset.ghost !== undefined;
      const w = world.get(id);
      let to: NodeState;
      if (ghost || !w) to = { x: st.x, y: st.y, o: 0, s: 0.3, d: st.d };
      else if (!lit) {
        const quiet = hubs && el.dataset.company === undefined && !hubs.has(id);
        to = { x: w.x, y: w.y, o: quiet ? 0 : 1, s: 1, d: 0 };
      } else {
        const company = el.dataset.company !== undefined;
        const r = nodeRadius(degrees.get(id) ?? 0, company ? "company" : "person", markUnit);
        const seen = inFrame(w, (company ? r * target.zoom ** 0.25 : r * target.zoom) + 3);
        if (company) {
          if (lit.has(id) && seen) to = { x: w.x, y: w.y, o: 1, s: 1, d: 0 };
          else to = { x: w.x, y: w.y, o: seen ? DIM_ALPHA : 0, s: 1, d: 1 };
        } else if (lit.has(id) && seen) to = { x: w.x, y: w.y, o: 1, s: 1, d: 0 };
        // Quiet people are never drawn faint: they exist only inside a group's view.
        else
          to = { x: w.x, y: w.y, o: seen && !(hubs && !hubs.has(id)) ? DIM_ALPHA : 0, s: 1, d: 1 };
      }
      focused.set(id, to.d === 0 && to.o > 0);
      const from = { ...st };
      const entry: NodeEntry = {
        el,
        id,
        st,
        from,
        to,
        company: el.dataset.company !== undefined,
        moves: from.x !== to.x || from.y !== to.y || from.s !== to.s || from.d !== to.d,
        fades: from.o !== to.o,
      };
      nodeEntries.push(entry);
      entryById.set(id, entry);
    }
    interface EdgeEntry {
      el: SVGElement;
      a: NodeState;
      b: NodeState;
      es: EdgeState;
      from: EdgeState;
      to: EdgeState;
      moves: boolean;
      /** Unchanged edges are not rewritten per frame. */
      dirty: boolean;
    }
    const edgeEntries: EdgeEntry[] = [];
    for (const el of group.querySelectorAll<SVGElement>("[data-eid]")) {
      const aId = el.dataset.a as string;
      const bId = el.dataset.b as string;
      const a = sc.nodes.get(aId);
      const b = sc.nodes.get(bId);
      if (!a || !b) continue;
      const key = `${aId}|${bId}`;
      const pd = personDegree(aId, bId);
      const on = lit
        ? Boolean(focused.get(aId) && focused.get(bId)) &&
          Boolean(members?.has(aId) || members?.has(bId))
        : false;
      let es = sc.edges.get(key);
      if (!es) {
        es = {
          o: Number(el.getAttribute("stroke-opacity")) || 0,
          w: linkWidth(drawnLinks, on, unit),
        };
        sc.edges.set(key, es);
      }
      const ghost = el.dataset.ghost !== undefined;
      const to: EdgeState = ghost
        ? { o: 0, w: es.w }
        : {
            o:
              entryById.get(aId)?.to.o === 0 || entryById.get(bId)?.to.o === 0
                ? 0
                : linkAlpha(
                    pd,
                    lit ? (on ? "focus" : "dim") : "overview",
                    companyDegree(aId, bId),
                    drawnLinks,
                  ),
            w: linkWidth(drawnLinks, on, unit),
          };
      edgeEntries.push({
        el,
        a,
        b,
        es,
        from: { ...es },
        to,
        moves: Boolean(entryById.get(aId)?.moves || entryById.get(bId)?.moves),
        dirty: es.o !== to.o || es.w !== to.w,
      });
    }
    const paint = (c: Camera, e: number) => {
      camera.current = c;
      group.setAttribute(
        "transform",
        `translate(${width / 2} ${height / 2}) scale(${c.zoom}) translate(${-c.cx} ${-c.cy})`,
      );
      const zoomed = c.zoom !== 1;
      for (const n of nodeEntries) {
        if (n.moves) {
          n.st.x = n.from.x + (n.to.x - n.from.x) * e;
          n.st.y = n.from.y + (n.to.y - n.from.y) * e;
          n.st.s = n.from.s + (n.to.s - n.from.s) * e;
          n.st.d = n.from.d + (n.to.d - n.from.d) * e;
        }
        if (n.fades) {
          n.st.o = n.from.o + (n.to.o - n.from.o) * e;
          n.el.style.opacity = String(n.st.o);
        }
        if (n.moves || n.company || zoomed || n.st.d > 0)
          n.el.setAttribute(
            "transform",
            `translate(${n.st.x} ${n.st.y}) scale(${nodeScale(n.st, n.company, c.zoom)})`,
          );
      }
      for (const n of edgeEntries) {
        if (n.dirty) {
          n.es.o = n.from.o + (n.to.o - n.from.o) * e;
          n.es.w = n.from.w + (n.to.w - n.from.w) * e;
          // stroke-opacity, not opacity: group opacity per line forces an offscreen layer each.
          n.el.setAttribute("stroke-opacity", String(n.es.o));
          n.el.setAttribute("stroke-width", String(n.es.w));
        }
        if (n.moves) {
          n.el.setAttribute("x1", String(n.a.x));
          n.el.setAttribute("y1", String(n.a.y));
          n.el.setAttribute("x2", String(n.b.x));
          n.el.setAttribute("y2", String(n.b.y));
        }
      }
    };
    const settle = () => {
      animating.current = false;
      setRest({ step, camera: target });
      setSettled(true);
      setShown(true);
      setDropped(committed);
      const liveNodes = new Set(nodes.map((n) => n.id));
      for (const id of sc.nodes.keys()) if (!liveNodes.has(id)) sc.nodes.delete(id);
      const liveEdges = new Set(edges.map(edgeKey));
      for (const key of sc.edges.keys()) if (!liveEdges.has(key)) sc.edges.delete(key);
      const pending = queue.current.release();
      if (pending) setCommitted(pending);
    };
    const from = camera.current;
    const cameraNear =
      from &&
      Math.abs(from.cx - target.cx) < 0.5 &&
      Math.abs(from.cy - target.cy) < 0.5 &&
      Math.abs(from.zoom / target.zoom - 1) < 0.01;
    const sceneNear =
      nodeEntries.every(
        (n) =>
          Math.abs(n.from.x - n.to.x) < 0.5 &&
          Math.abs(n.from.y - n.to.y) < 0.5 &&
          Math.abs(n.from.o - n.to.o) < 0.02 &&
          Math.abs(n.from.s - n.to.s) < 0.01 &&
          Math.abs(n.from.d - n.to.d) < 0.02,
      ) &&
      edgeEntries.every(
        (n) => Math.abs(n.from.o - n.to.o) < 0.01 && Math.abs(n.from.w - n.to.w) < 0.01,
      );
    if (!from || reduced || (cameraNear && sceneNear)) {
      for (const n of nodeEntries) {
        n.moves = true;
        n.fades = true;
      }
      for (const n of edgeEntries) {
        n.moves = true;
        n.dirty = true;
      }
      paint(target, 1);
      settle();
      return;
    }
    animating.current = true;
    setSettled(false);
    const duration = cameraNear ? DATA_MS : MOVE_MS;
    const started = performance.now() + LABEL_LEAD_MS;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - started) / duration));
      const e = ease(t);
      paint(
        {
          zoom: from.zoom * (target.zoom / from.zoom) ** e,
          cx: from.cx + (target.cx - from.cx) * e,
          cy: from.cy + (target.cy - from.cy) * e,
        },
        e,
      );
      if (t < 1) frame.current = requestAnimationFrame(tick);
      else settle();
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [
    target,
    step,
    reduced,
    width,
    height,
    lit,
    members,
    personDegree,
    companyDegree,
    hubs,
    unit,
    markUnit,
    drawnLinks,
    logos,
    world,
    committed,
  ]);

  // Elements keep their DOM nodes for a whole snapshot, so render never depends on the camera or
  // the lit section.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `world` flips from unmeasured to measured after mount, and edges must redraw then
  const edgeEls = useMemo(() => {
    const sc = scene.current;
    const draw = (edge: TvConnectionEdge, ghost: boolean) => {
      const a = sc.nodes.get(edge.source);
      const b = sc.nodes.get(edge.target);
      if (!a || !b) return null;
      const key = edgeKey(edge);
      const now = sc.edges.get(key);
      return (
        <line
          key={key}
          data-eid=""
          data-ghost={ghost ? "" : undefined}
          data-a={edge.source}
          data-b={edge.target}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={palette.edge}
          strokeWidth={now?.w ?? linkWidth(drawnLinks, false, unit)}
          vectorEffect="non-scaling-stroke"
          strokeOpacity={
            now?.o ??
            linkAlpha(
              personDegree(edge.source, edge.target),
              "overview",
              companyDegree(edge.source, edge.target),
              drawnLinks,
            )
          }
        />
      );
    };
    return [...edges.map((e) => draw(e, false)), ...ghosts.edges.map((e) => draw(e, true))];
  }, [edges, ghosts, unit, personDegree, companyDegree, world, drawnLinks]);

  const nodeEls = useMemo(() => {
    const sc = scene.current;
    const zoom = camera.current?.zoom ?? 1;
    const draw = (node: TvConnectionNode, ghost: boolean) => {
      const st = sc.nodes.get(node.id);
      if (!st || (!ghost && !world.get(node.id))) return null;
      const r = nodeRadius(node.degree, node.kind, markUnit);
      const common = {
        "data-nid": node.id,
        "data-ghost": ghost ? "" : undefined,
        style: { opacity: st.o },
      };
      if (node.kind === "company") {
        const logo = logos.get(`${dark}|${node.id}`);
        const wanted = logoCandidates(node, dark).length > 0;
        // Draw nothing while probing, to avoid flashing the fallback.
        if (wanted && logo === undefined && !ghost) return null;
        return (
          <g
            key={node.id}
            {...common}
            data-company=""
            transform={`translate(${st.x} ${st.y}) scale(${nodeScale(st, true, zoom)})`}
          >
            {logo ? (
              <LogoPlate logo={logo} r={r} />
            ) : (
              <>
                <rect
                  x={-r * 1.5}
                  y={-r * 0.75}
                  width={r * 3}
                  height={r * 1.5}
                  fill={palette.neutral}
                  stroke={palette.neutralRing}
                  strokeWidth={r * 0.1}
                />
                {plateLines(node.label ?? "").map((line, index, all) => (
                  <text
                    // biome-ignore lint/suspicious/noArrayIndexKey: two lines of a name may be equal.
                    key={index}
                    y={(index - (all.length - 1) / 2) * r * 0.62}
                    dy="0.35em"
                    textAnchor="middle"
                    fontSize={r * plateFontSize(all)}
                    fontWeight={700}
                    fontFamily="inherit"
                    fill={palette.neutralText}
                  >
                    {line}
                  </text>
                ))}
              </>
            )}
          </g>
        );
      }
      return (
        <g
          key={node.id}
          {...common}
          transform={`translate(${st.x} ${st.y}) scale(${nodeScale(st, false, zoom)})`}
        >
          <circle r={r} fill={palette.person} />
        </g>
      );
    };
    const order = (a: TvConnectionNode, b: TvConnectionNode) =>
      Number(a.kind === "company") - Number(b.kind === "company") ||
      a.degree - b.degree ||
      (a.id < b.id ? -1 : 1);
    return [
      ...[...nodes].sort(order).map((n) => draw(n, false)),
      ...[...ghosts.nodes].sort(order).map((n) => draw(n, true)),
    ];
  }, [nodes, ghosts, world, logos, markUnit]);

  const placed = useMemo(() => {
    const cam = rest?.camera ?? cameraFor(null, world, width, height);
    const project = (id: string) => {
      const p = world.get(id);
      return p
        ? { x: (p.x - cam.cx) * cam.zoom + width / 2, y: (p.y - cam.cy) * cam.zoom + height / 2 }
        : null;
    };
    const candidates: LabelCandidate[] = [];
    const obstacles: Obstacle[] = [];
    // Biggest first, so zooming into a group leaves room to name more of its people.
    const own = shownSection ? new Set(shownSection.people) : null;
    const shownIds = shownSection
      ? new Set(
          [...shownSection.people, ...shownSection.companies].flatMap((id) => [
            id,
            ...(own?.has(id) ? (adjacency.get(id) ?? []) : []),
          ]),
        )
      : null;
    // A name needs its dot: people hidden or dimmed in this view are never named.
    const named = own ?? hubs;
    for (const node of nodes) {
      if (hubs && node.kind === "person" && !hubs.has(node.id) && !shownIds?.has(node.id)) continue;
      const at = project(node.id);
      if (!at) continue;
      const r = apparentRadius(node.degree, node.kind, markUnit, cam.zoom);
      obstacles.push({ id: node.id, x: at.x, y: at.y, r });
      const text = node.label?.trim();
      if (!text || node.kind !== "person" || (named && !named.has(node.id))) continue;
      candidates.push({
        id: node.id,
        text,
        x: at.x,
        y: at.y,
        r,
        priority: node.degree,
      });
    }
    const visible = new Map(obstacles.map((o) => [o.id, o]));
    const lines = edges.flatMap((edge): Array<[Obstacle, Obstacle]> => {
      if (own && !own.has(edge.source) && !own.has(edge.target)) return [];
      const a = visible.get(edge.source);
      const b = visible.get(edge.target);
      return a && b ? [[a, b]] : [];
    });
    const em = ref.current ? Number.parseFloat(getComputedStyle(ref.current).fontSize) || 16 : 16;
    const fontSize = Math.max(20, em * 1.9);
    return {
      labels: selectLabels(
        candidates,
        width,
        height,
        fontSize,
        shownSection ? 14 : candidates.length <= TV_NAME_EVERYONE_MAX ? TV_NAME_EVERYONE_MAX : 8,
        obstacles,
        lines,
      ),
      fontSize,
    };
  }, [rest, shownSection, world, width, height, nodes, edges, markUnit, ref, hubs, adjacency]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className="relative size-full min-h-0 min-w-0 overflow-hidden"
      style={{ background: palette.canvas }}
      data-testid="connections-graph"
    >
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            opacity: shown ? 1 : 0,
            transition: reduced ? undefined : "opacity var(--motion-base) var(--ease-fade)",
          }}
        >
          <g ref={worldRef}>
            <g>{edgeEls}</g>
            <g>{nodeEls}</g>
          </g>
          <g
            style={{
              opacity: settled ? 1 : 0,
              transition: reduced ? undefined : "opacity var(--motion-base) var(--ease-fade)",
            }}
            fontFamily="inherit"
            fontSize={placed.fontSize}
            fontWeight={700}
            fill="var(--brand-yellow)"
          >
            {placed.labels.map((l) => (
              <text
                key={l.id}
                x={l.x}
                y={l.y}
                dy="0.35em"
                textAnchor={l.anchor}
                stroke={palette.halo}
                strokeWidth={placed.fontSize * 0.4}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {l.text}
              </text>
            ))}
          </g>
        </svg>
      )}
    </div>
  );
}
