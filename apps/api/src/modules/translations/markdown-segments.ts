/**
 * Splits Markdown so only prose reaches the provider (H50): it bills every character, and a
 * translated marker is a broken one. Block markers, code, URLs and fences stay here; formatting
 * inside a sentence travels as short tags because its position depends on the translation.
 */

type Inline =
  | { kind: "text"; text: string }
  | { kind: "opaque"; raw: string; inSentence: boolean }
  | { kind: "pair"; open: string; close: string; children: Inline[] };

export interface Segment {
  /** What the provider receives. */
  payload: string;
  format: "text" | "html";
  nodes: Inline[];
}

export type Part = string | Segment;

const HAS_LETTER = /\p{L}/u;
const LINE_PREFIX = /^\s*(?:(?:#{1,6}\s+|>\s?|[-*+]\s+|\d{1,9}[.)]\s+)(?:\[[ xX]\]\s+)?)*/;
const FENCE = /^\s*(```|~~~)/;
/** Inline tags the provider keeps in place; one letter first because tags are billed too. */
const TAGS = ["a", "b", "i", "q", "s", "u", "em", "sub", "sup", "var", "kbd", "dfn", "bdi", "cite"];

const INLINE = new RegExp(
  [
    String.raw`(?<code>(?<!\x60)(?<ticks>\x60{1,3})(?!\x60)[^\n]*?[^\x60]\k<ticks>(?!\x60))`,
    String.raw`(?<escape>\\[\\\x60*_{}[\]()#+\-.!~|>])`,
    String.raw`(?<link>!?\[(?<label>(?:\\.|[^\]\\\n])+)\](?<target>\((?:[^()\s]|\([^()\s]*\))+(?:\s+"[^"\n]*")?\)))`,
    String.raw`(?<url><?(?:https?:\/\/|mailto:)[^\s<>)]*[^\s<>).,;:!?]>?|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)`,
    String.raw`(?<placeholder>\{[\w.]+\})`,
    String.raw`(?<strong>(?<sm>\*\*|__|~~)(?=\S)(?<st>.+?)(?<=\S)\k<sm>)`,
    String.raw`(?<em>(?:(?<![\p{L}\p{N}_])_(?=[^\s_])(?<eu>[^_\n]*[^\s_])_(?![\p{L}\p{N}_])|(?<!\*)\*(?=[^\s*])(?<ea>[^*\n]*[^\s*])\*(?!\*)))`,
  ].join("|"),
  "gu",
);

function matchedInline(groups: Record<string, string | undefined>, raw: string): Inline {
  if (groups.placeholder) return { kind: "opaque", raw, inSentence: true };
  if (groups.link && groups.label !== undefined)
    return {
      kind: "pair",
      open: raw.startsWith("!") ? "![" : "[",
      close: `]${groups.target}`,
      children: parseInline(groups.label),
    };
  if (groups.strong && groups.sm)
    return {
      kind: "pair",
      open: groups.sm,
      close: groups.sm,
      children: parseInline(groups.st ?? ""),
    };
  if (groups.em) {
    const marker = raw.charAt(0);
    return {
      kind: "pair",
      open: marker,
      close: marker,
      children: parseInline(groups.eu ?? groups.ea ?? ""),
    };
  }
  return { kind: "opaque", raw, inSentence: false };
}

function parseInline(source: string): Inline[] {
  const nodes: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(INLINE)) {
    if (match.index > last) nodes.push({ kind: "text", text: source.slice(last, match.index) });
    nodes.push(matchedInline(match.groups ?? {}, match[0]));
    last = match.index + match[0].length;
  }
  if (last < source.length) nodes.push({ kind: "text", text: source.slice(last) });
  return nodes;
}

function rawOf(node: Inline): string {
  if (node.kind === "text") return node.text;
  if (node.kind === "opaque") return node.raw;
  return node.open + node.children.map(rawOf).join("") + node.close;
}

function hasProse(node: Inline): boolean {
  if (node.kind === "text") return HAS_LETTER.test(node.text);
  return node.kind === "pair" && node.children.some(hasProse);
}

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

function unescapeHtml(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (raw, decimal, hex, name) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    return NAMED_ENTITIES[name] ?? raw;
  });
}

/** Marks in reading order, the order their tags are handed out in. */
function marksOf(nodes: Inline[]): Exclude<Inline, { kind: "text" }>[] {
  return nodes.flatMap((node) =>
    node.kind === "text" ? [] : [node, ...(node.kind === "pair" ? marksOf(node.children) : [])],
  );
}

function encode(nodes: Inline[], marks: ReturnType<typeof marksOf>): string {
  return nodes
    .map((node) => {
      if (node.kind === "text") return escapeHtml(node.text);
      const index = marks.indexOf(node);
      const tag = TAGS[index];
      // A digit reads as a noun, so the sentence around an untranslatable token stays natural.
      const content = node.kind === "opaque" ? String(index) : encode(node.children, marks);
      return `<${tag}>${content}</${tag}>`;
    })
    .join("");
}

/** Text and marks around the prose of a line stay local, whatever their depth. */
function peel(nodes: Inline[]): { before: string; nodes: Inline[]; after: string } {
  let before = "";
  let after = "";
  let rest = [...nodes];
  const isLocal = (node: Inline | undefined): boolean =>
    node !== undefined && !hasProse(node) && !(node.kind === "opaque" && node.inSentence);
  for (;;) {
    while (isLocal(rest[0])) before += rawOf(rest.shift() as Inline);
    while (isLocal(rest.at(-1))) after = rawOf(rest.pop() as Inline) + after;
    const only = rest.length === 1 ? rest[0] : undefined;
    if (only?.kind !== "pair") break;
    before += only.open;
    after = only.close + after;
    rest = [...only.children];
  }
  return { before, nodes: rest, after };
}

function trimEdges(nodes: Inline[]): { before: string; nodes: Inline[]; after: string } {
  const copy = [...nodes];
  let before = "";
  let after = "";
  const first = copy[0];
  if (first?.kind === "text") {
    before = /^\s*/.exec(first.text)?.[0] ?? "";
    copy[0] = { kind: "text", text: first.text.slice(before.length) };
  }
  const last = copy.at(-1);
  if (last?.kind === "text") {
    after = last.text.slice(last.text.trimEnd().length);
    copy[copy.length - 1] = {
      kind: "text",
      text: last.text.slice(0, last.text.length - after.length),
    };
  }
  return { before, nodes: copy, after };
}

function toSegment(nodes: Inline[]): Segment {
  const marks = marksOf(nodes);
  return marks.length === 0
    ? { payload: nodes.map(rawOf).join(""), format: "text", nodes }
    : { payload: encode(nodes, marks), format: "html", nodes };
}

function inlineParts(source: string): Part[] {
  const parsed = parseInline(source);
  if (!parsed.some(hasProse)) return [source];
  const peeled = peel(parsed);
  const trimmed = trimEdges(peeled.nodes);
  const before = peeled.before + trimmed.before;
  const after = trimmed.after + peeled.after;
  // Too many marks for the tag list: each run of text goes on its own.
  const middle =
    marksOf(trimmed.nodes).length > TAGS.length
      ? plainRuns(trimmed.nodes)
      : [toSegment(trimmed.nodes)];
  return [before, ...middle, after].filter((part) => part !== "");
}

function lineParts(line: string): Part[] {
  if (line.trimStart().startsWith("|"))
    return line.split(/((?<!\\)\|)/).flatMap((cell) => (cell === "|" ? [cell] : inlineParts(cell)));
  const prefix = LINE_PREFIX.exec(line)?.[0] ?? "";
  return [...(prefix ? [prefix] : []), ...inlineParts(line.slice(prefix.length))];
}

/** Joining the parts, with each segment's own source, gives `source` back exactly. */
export function segmentMarkdown(source: string): Part[] {
  const parts: Part[] = [];
  let fence: string | null = null;
  source.split("\n").forEach((line, index) => {
    if (index > 0) parts.push("\n");
    const marker = FENCE.exec(line)?.[1];
    if (fence !== null || marker) {
      if (marker && fence === null) fence = marker;
      else if (marker === fence) fence = null;
      parts.push(line);
      return;
    }
    parts.push(...lineParts(line));
  });
  return parts;
}

/**
 * The segment as separate runs of prose with every mark left out, for a provider that lost or
 * crossed a tag: each run loses its context, never its formatting.
 */
export function plainRuns(nodes: Inline[]): Part[] {
  return nodes.flatMap((node): Part[] => {
    if (node.kind === "opaque") return [node.raw];
    if (node.kind === "pair") return [node.open, ...plainRuns(node.children), node.close];
    if (!HAS_LETTER.test(node.text)) return [node.text];
    const { before, nodes: inner, after } = trimEdges([node]);
    return [before, toSegment(inner), after];
  });
}

interface OpenTag {
  tag: string | null;
  index: number;
  output: string;
}

/** Emphasis markers must touch their text, so spaces the provider moved inside go outside. */
function closePair(node: Extract<Inline, { kind: "pair" }>, content: string): string | null {
  const inner = content.trim();
  if (inner === "") return null;
  const lead = content.slice(0, content.length - content.trimStart().length);
  const trail = content.slice(content.trimEnd().length);
  return lead + node.open + inner + node.close + trail;
}

const SPACED_PUNCTUATION = /\s[,.;:!?)\]»”…]|[([¿¡«“]\s/u;

/** The provider pads tags with spaces, which splits a mark from the punctuation it touched. */
function joinAtTag(before: string, after: string): string {
  const [head, tail] = [before.trimEnd(), after.trimStart()];
  const touches = /^[,.;:!?)\]»”…]/u.test(tail) || /[([¿¡«“]$/u.test(head);
  return touches ? head + tail : before + after;
}

/** Null when a tag is missing, repeated or crossed: the formatting would not survive. */
export function decodeSegment(segment: Segment, translated: string): string | null {
  if (segment.format === "text") return translated.trim() === "" ? null : translated.trim();
  const marks = marksOf(segment.nodes);
  const join = SPACED_PUNCTUATION.test(segment.nodes.map(rawOf).join(""))
    ? (before: string, after: string) => before + after
    : joinAtTag;
  const seen = new Set<number>();
  const stack: OpenTag[] = [{ tag: null, index: -1, output: "" }];
  for (const piece of translated.split(/(<[^<>]*>)/)) {
    const top = stack.at(-1) as OpenTag;
    const tag = /^<\s*(?:(\/)\s*)?([a-z]+)(?![a-z])[^<>]*>$/i.exec(piece);
    if (!tag) {
      top.output = join(top.output, unescapeHtml(piece));
      continue;
    }
    const name = (tag[2] as string).toLowerCase();
    if (!tag[1]) {
      const index = TAGS.indexOf(name);
      if (index < 0 || index >= marks.length || seen.has(index)) return null;
      seen.add(index);
      stack.push({ tag: name, index, output: "" });
      continue;
    }
    if (top.tag !== name) return null;
    stack.pop();
    const node = marks[top.index] as (typeof marks)[number];
    const closed = node.kind === "opaque" ? node.raw : closePair(node, top.output);
    if (closed === null) return null;
    const parent = stack.at(-1) as OpenTag;
    parent.output = join(parent.output, closed);
  }
  const result = stack[0]?.output.trim() ?? "";
  return stack.length === 1 && seen.size === marks.length && result !== "" ? result : null;
}
