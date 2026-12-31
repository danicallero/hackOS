import { DESIGN_MIN_SIDE, type DesignBox } from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMATS, type CampaignFormatId } from "@hackos/shared/campaign-formats";

/** #1420, H55: how a layer of a design moves and changes size, in pixels of its format. */

export type Axis = "x" | "y";
/** Which edges a handle moves: -1 the left or top one, 1 the right or bottom one. */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}
export interface Guide {
  axis: Axis;
  at: number;
}
export type SnapLines = Readonly<Record<Axis, readonly number[]>>;
export interface Snapped {
  box: DesignBox;
  guides: Guide[];
}

export const HANDLES: readonly Handle[] = ([-1, 0, 1] as const).flatMap((y) =>
  ([-1, 0, 1] as const).flatMap((x) => (x === 0 && y === 0 ? [] : [{ x, y }])),
);

const AXES = ["x", "y"] as const;
const startOf = (box: DesignBox, axis: Axis) => (axis === "x" ? box.left : box.top);
const lengthOf = (box: DesignBox, axis: Axis) => (axis === "x" ? box.width : box.height);
/** Its start, middle and end. */
const linesOf = (box: DesignBox, axis: Axis) =>
  [0, 0.5, 1].map((part) => startOf(box, axis) + lengthOf(box, axis) * part);

/** The edges and the middle of the piece, its margins, and those of the other layers. */
export function snapLines(formatId: CampaignFormatId, others: readonly DesignBox[]): SnapLines {
  const { width, height, safe } = CAMPAIGN_FORMATS[formatId];
  const lines = (axis: Axis) => others.flatMap((box) => linesOf(box, axis));
  return {
    x: [0, width / 2, width, safe.left, width - safe.right, ...lines("x")],
    y: [0, height / 2, height, safe.top, height - safe.bottom, ...lines("y")],
  };
}

/** The shortest way from one of `own` to one of `lines`, when it is not farther than `reach`. */
function nearest(own: readonly number[], lines: readonly number[], reach: number) {
  let found: { by: number; at: number } | null = null;
  for (const line of lines) {
    for (const edge of own) {
      const by = line - edge;
      if (Math.abs(by) <= reach && (!found || Math.abs(by) < Math.abs(found.by))) {
        found = { by, at: line };
      }
    }
  }
  return found;
}

const whole = ({ left, top, width, height }: DesignBox): DesignBox => {
  const [x, y] = [Math.round(left), Math.round(top)];
  return {
    left: x,
    top: y,
    width: Math.max(DESIGN_MIN_SIDE, Math.round(left + width) - x),
    height: Math.max(DESIGN_MIN_SIDE, Math.round(top + height) - y),
  };
};

/** `reach` 0 or less moves it freely. Each axis finds its own line. */
export function moveBox(
  box: DesignBox,
  by: Readonly<Record<Axis, number>>,
  { lines, reach }: { lines: SnapLines; reach: number },
): Snapped {
  const moved = { ...box, left: box.left + by.x, top: box.top + by.y };
  const guides: Guide[] = [];
  if (reach > 0) {
    for (const axis of AXES) {
      const line = nearest(linesOf(moved, axis), lines[axis], reach);
      if (!line) continue;
      moved[axis === "x" ? "left" : "top"] += line.by;
      guides.push({ axis, at: line.at });
    }
  }
  return { box: whole(moved), guides };
}

export interface ResizeOptions {
  lines: SnapLines;
  reach: number;
  keepsRatio: boolean;
  fromCenter: boolean;
}

/** Only the edges the handle moves look for a line, so the opposite one never shifts. */
export function resizeBox(
  box: DesignBox,
  handle: Handle,
  by: Readonly<Record<Axis, number>>,
  { lines, reach, keepsRatio, fromCenter }: ResizeOptions,
): Snapped {
  const sides = fromCenter ? 2 : 1;
  const grown = { x: box.width, y: box.height };
  const found: Partial<Record<Axis, number>> = {};
  for (const axis of AXES) {
    const side = handle[axis];
    if (side === 0) continue;
    const edge = startOf(box, axis) + (side === 1 ? lengthOf(box, axis) : 0) + by[axis];
    const line = reach > 0 ? nearest([edge], lines[axis], reach) : null;
    if (line) found[axis] = line.at;
    const moved = by[axis] + (line?.by ?? 0);
    grown[axis] = Math.max(DESIGN_MIN_SIDE, lengthOf(box, axis) + moved * side * sides);
  }
  let snapped = AXES.filter((axis) => found[axis] !== undefined);
  if (keepsRatio) {
    const scale = { x: grown.x / box.width, y: grown.y / box.height };
    const leads: Axis =
      handle.x === 0 ? "y" : handle.y === 0 ? "x" : scale.x >= scale.y ? "x" : "y";
    // Neither side can end under the smallest one there is.
    const factor = Math.max(
      scale[leads],
      DESIGN_MIN_SIDE / box.width,
      DESIGN_MIN_SIDE / box.height,
    );
    grown.x = box.width * factor;
    grown.y = box.height * factor;
    snapped = snapped.filter((axis) => axis === leads);
  }
  const place = (axis: Axis) => {
    const [start, length] = [startOf(box, axis), lengthOf(box, axis)];
    if (fromCenter || handle[axis] === 0) return start + (length - grown[axis]) / 2;
    return handle[axis] === -1 ? start + length - grown[axis] : start;
  };
  return {
    box: whole({ left: place("x"), top: place("y"), width: grown.x, height: grown.y }),
    guides: snapped.map((axis) => ({ axis, at: found[axis] as number })),
  };
}
