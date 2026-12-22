export interface Selection {
  start: number;
  end: number;
}

export interface TextEdit {
  text: string;
  selection: Selection;
}

const HEADING = /^#{1,6}\s+/;
const BULLET = /^[-*]\s+/;
const NUMBERED = /^\d+\.\s+/;

export function toggleWrap(text: string, { start, end }: Selection, marker: string): TextEdit {
  const before = text.slice(0, start);
  const selected = text.slice(start, end);
  const after = text.slice(end);
  if (before.endsWith(marker) && after.startsWith(marker)) {
    return {
      text: before.slice(0, -marker.length) + selected + after.slice(marker.length),
      selection: { start: start - marker.length, end: end - marker.length },
    };
  }
  return {
    text: before + marker + selected + marker + after,
    selection: { start: start + marker.length, end: end + marker.length },
  };
}

/**
 * Turns the selection into a link whose address is left selected, ready to type over; with nothing
 * selected the cursor waits for the link's text.
 */
export function insertLink(text: string, { start, end }: Selection): TextEdit {
  const address = "https://";
  const label = text.slice(start, end);
  const prefix = `${text.slice(0, start)}[${label}](`;
  return {
    text: `${prefix}${address})${text.slice(end)}`,
    selection:
      start === end
        ? { start: start + 1, end: start + 1 }
        : { start: prefix.length, end: prefix.length + address.length },
  };
}

function lineRange(text: string, { start, end }: Selection): Selection {
  const from = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end);
  return { start: from, end: next === -1 ? text.length : next };
}

function rewriteLines(
  text: string,
  selection: Selection,
  rewrite: (lines: string[]) => string[],
): TextEdit {
  const range = lineRange(text, selection);
  const lines = text.slice(range.start, range.end).split("\n");
  const next = rewrite(lines).join("\n");
  const edited = text.slice(0, range.start) + next + text.slice(range.end);
  if (selection.start !== selection.end) {
    return { text: edited, selection: { start: range.start, end: range.start + next.length } };
  }
  // A bare cursor stays on the same character, and never lands inside the new marker.
  const contentStart = range.start + next.length - stripMarkers(next).length;
  const shifted = selection.start + next.length - (range.end - range.start);
  const caret = Math.max(contentStart, shifted);
  return { text: edited, selection: { start: caret, end: caret } };
}

const stripMarkers = (line: string) =>
  line.replace(HEADING, "").replace(BULLET, "").replace(NUMBERED, "");

export function toggleHeading(text: string, selection: Selection, depth: 1 | 2): TextEdit {
  const prefix = `${"#".repeat(depth)} `;
  return rewriteLines(text, selection, (lines) =>
    lines.every((line) => line.startsWith(prefix))
      ? lines.map((line) => line.slice(prefix.length))
      : lines.map((line) => prefix + stripMarkers(line)),
  );
}

export function toggleList(text: string, selection: Selection, ordered: boolean): TextEdit {
  const marker = ordered ? NUMBERED : BULLET;
  return rewriteLines(text, selection, (lines) =>
    lines.every((line) => marker.test(line))
      ? lines.map((line) => line.replace(marker, ""))
      : lines.map((line, index) => `${ordered ? `${index + 1}. ` : "- "}${stripMarkers(line)}`),
  );
}

export type RunKind = "plain" | "marker" | "bold" | "italic" | "link" | "h1" | "h2" | "h3";

export interface Run {
  text: string;
  kind: RunKind;
}

const INLINE = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^[\]\n]*)\]\(([^[)\n]*)\)/g;
const LIST_MARKER = /^\s*(?:[-*]|\d+\.)\s+/;

function inlineRuns(text: string, base: RunKind): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const at = match.index ?? 0;
    if (at > last) runs.push({ text: text.slice(last, at), kind: base });
    if (match[1] !== undefined) {
      runs.push({ text: "**", kind: "marker" }, { text: match[1], kind: "bold" });
      runs.push({ text: "**", kind: "marker" });
    } else if (match[2] !== undefined) {
      runs.push({ text: "*", kind: "marker" }, { text: match[2], kind: "italic" });
      runs.push({ text: "*", kind: "marker" });
    } else {
      runs.push({ text: "[", kind: "marker" }, { text: match[3] ?? "", kind: "link" });
      runs.push({ text: `](${match[4] ?? ""})`, kind: "marker" });
    }
    last = at + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), kind: base });
  return runs.filter((run) => run.text.length > 0);
}

/**
 * The text split into styled runs, so the editor shows headings, bold, italic and links as they
 * will read while the Markdown stays editable. Joined, the runs are exactly the input, which keeps
 * the cursor where the person typed it.
 */
export function styledRuns(text: string): Run[] {
  return text.split(/(?<=\n)/).flatMap((line): Run[] => {
    const heading = line.match(/^(#{1,6})\s+/);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      const kind: RunKind = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
      return [
        { text: heading[0], kind: "marker" },
        ...inlineRuns(line.slice(heading[0].length), kind),
      ];
    }
    const bullet = line.match(LIST_MARKER);
    if (bullet) {
      return [
        { text: bullet[0], kind: "marker" },
        ...inlineRuns(line.slice(bullet[0].length), "plain"),
      ];
    }
    return inlineRuns(line, "plain");
  });
}

/** For readers that cannot render Markdown, such as a calendar: links keep their address. */
export function plainText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(HEADING, "")
        .replace(/^(\s*)\*\s+/, "$1- ")
        .replace(INLINE, (_match, bold, italic, label, address) =>
          address === undefined
            ? (bold ?? italic)
            : label && label !== address
              ? `${label} (${address})`
              : address,
        ),
    )
    .join("\n")
    .trim();
}

export function plainPreview(text: string): string | undefined {
  const plain = styledRuns(text)
    .filter((run) => run.kind !== "marker")
    .map((run) => run.text)
    .join("");
  return plain
    .split("\n")
    .find((line) => line.trim())
    ?.trim();
}

/**
 * Enter on a list line starts the next item (the next number for a numbered list); Enter on an
 * empty item ends the list. `selection` is where the cursor was before the keystroke; returns
 * null when the change is anything but a single newline typed there.
 */
export function continueList(
  previous: string,
  next: string,
  { start, end }: Selection,
): TextEdit | null {
  if (start !== end || next.length !== previous.length + 1 || next[start] !== "\n") return null;
  if (next.slice(0, start) !== previous.slice(0, start)) return null;
  const lineStart = previous.lastIndexOf("\n", start - 1) + 1;
  const line = previous.slice(lineStart, start);
  const item = line.match(/^(\s*)(?:([-*])|(\d+)\.)\s/);
  if (!item) return null;
  const after = previous.slice(start);
  if (line.slice(item[0].length).trim() === "") {
    return {
      text: previous.slice(0, lineStart) + after,
      selection: { start: lineStart, end: lineStart },
    };
  }
  const marker = item[2] ? `${item[1]}${item[2]} ` : `${item[1]}${Number(item[3]) + 1}. `;
  const inserted = `${previous.slice(0, start)}\n${marker}${after}`;
  const caret = start + 1 + marker.length;
  return { text: inserted, selection: { start: caret, end: caret } };
}
