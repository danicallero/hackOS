import { type Box, SMALLEST_TEXT } from "./poster.js";
import { bottomOf, endOf, type Frame, type StackItem, stack, type Words } from "./sheet.js";

interface Said {
  id: string;
  text: string | undefined;
}

/** What a row of a list says: a title and, under it, a detail. */
export interface RowText {
  title: Said;
  detail: Said;
}

/** More than any piece is high: what a text takes before anything makes it smaller. */
const NO_LIMIT = 100_000;

/** The detail is never larger than its title, which is always what is read first. */
function itemsOf({ title, detail }: RowText, max: number, least: number): StackItem[] {
  const small = Math.max(least, Math.min(36, max * 0.72));
  return [
    { ...title, max, lines: 2 },
    { ...detail, face: "text", max: small, lines: 2, gap: Math.min(16, max * 0.36) },
  ];
}

/** All the titles of a list at the largest size at which every row is whole in its box. */
export function rowWords(
  { type }: Pick<Frame, "type">,
  rows: readonly { text: RowText; box: Box }[],
  max: number,
): Words[][] {
  const least = SMALLEST_TEXT / type;
  const at = (size: number) =>
    rows.map(({ text, box }) =>
      stack({ type }, { ...box, height: NO_LIMIT }, itemsOf(text, size, least)),
    );
  const sizeOf = (said: readonly Words[][]) =>
    Math.min(...said.map(([title]) => title?.size ?? 0)) / type;
  for (let size = max; size >= least; size -= 1) {
    const said = at(Math.min(size, sizeOf(at(size))));
    if (rows.every(({ box }, index) => endOf(said[index] ?? [], 0) <= bottomOf(box))) return said;
  }
  // Six long rows do not leave room to read their details.
  return rows.map(({ text, box }) => {
    const items = itemsOf(text, least, least);
    const both = stack({ type }, box, items);
    return endOf(both, box.top) <= bottomOf(box) ? both : stack({ type }, box, items.slice(0, 1));
  });
}
