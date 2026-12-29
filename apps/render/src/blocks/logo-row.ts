import type { Box } from "./poster.js";

interface Size {
  width: number;
  height: number;
}

const GAP = { x: 46, y: 10 };
/** A wide logo stops growing here, so few of them do not fill the card. */
const LARGEST_AREA = 160 ** 2;

/** The same surface for every logo, unless a tall one would leave its row. */
function sizeIn(rowHeight: number, { width, height }: Size): Size {
  const ratio = width / height;
  const drawn = Math.min(Math.sqrt(LARGEST_AREA / ratio), rowHeight);
  return { width: drawn * ratio, height: drawn };
}

const widthOf = (row: readonly Size[]) => row.reduce((sum, { width }) => sum + width, 0);
const gapsOf = (row: readonly Size[]) => GAP.x * (row.length - 1);

/** The logos in this many rows, all shrunk alike until the widest row fits. */
function arrange(logos: readonly Size[], box: Box, rowCount: number): Box[] {
  const rowHeight = (box.height - GAP.y * (rowCount - 1)) / rowCount;
  const perRow = Math.ceil(logos.length / rowCount);
  const sizes = logos.map((logo) => sizeIn(rowHeight, logo));
  const rows = Array.from({ length: rowCount }, (_, index) =>
    sizes.slice(index * perRow, (index + 1) * perRow),
  );
  const scale = Math.min(1, ...rows.map((row) => (box.width - gapsOf(row)) / widthOf(row)));
  return rows.flatMap((row, index) => {
    const middle = box.top + index * (rowHeight + GAP.y) + rowHeight / 2;
    let left = box.left;
    return row.map((size) => {
      const [width, height] = [size.width * scale, size.height * scale];
      const placed = { left, top: middle - height / 2, width, height };
      left += width + GAP.x;
      return placed;
    });
  });
}

const smallestOf = (boxes: readonly Box[]) =>
  Math.min(...boxes.map(({ width, height }) => width * height));

/**
 * #2207: where each logo goes, in order and with its own proportions: on one row or two, whichever
 * draws the smallest of them larger.
 */
export function logoRow(logos: readonly Size[], box: Box): Box[] {
  if (logos.length === 0) return [];
  const one = arrange(logos, box, 1);
  if (logos.length < 3) return one;
  const two = arrange(logos, box, 2);
  return smallestOf(two) > smallestOf(one) ? two : one;
}
