import type { Box } from "./poster.js";
import {
  besideLogo,
  type Color,
  type Drawing,
  type Frame,
  linkItems,
  rightOf,
  type StackItem,
  slab,
  type Words,
} from "./sheet.js";

/**
 * H42, #1420: a piece laid out as the screens of the venue: a blue block with what it is about, its
 * content on a plain ground up to the edges, and one line for each boundary. The block is over the
 * content, or on its left in a landscape piece.
 */
export interface Wall {
  /** The blue block, up to the edges of the piece. */
  head: Box;
  /** Where the words and the drawings of the block can go. */
  headArea: Box;
  content: Box;
  line: number;
  ink: Color;
  /** The ground with its lines, under everything else. */
  ground: Drawing[];
  /** What is beside the logo. */
  details: Words[];
}

const ASIDE = 0.4;

export function wallOf(
  frame: Frame,
  fields: Readonly<Record<string, string>>,
  { high, isDark = false }: { high: number; isDark?: boolean },
): Wall {
  const { format, area, shape, unit, logo } = frame;
  const { width, height } = format;
  const isWide = shape === "wide";
  const line = 5 * unit;
  const ink = isDark ? "paper" : "navy";
  const surface = isDark ? "navy" : "paper";
  const across = isWide ? width * ASIDE : width;
  const beside: StackItem[] = [
    { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 },
    ...linkItems(fields, { max: 34, gap: 14 }),
  ];
  const details = besideLogo(
    frame,
    beside.map((item) => ({ ...item, color: ink })),
    { right: isWide ? across - 40 * unit : rightOf(area), rises: 130 },
  );
  const foot = Math.min(logo.top, ...details.map(({ box }) => box.top)) - 44 * unit;
  const end = isWide ? foot : area.top + height * high;
  const content = isWide
    ? { left: across, top: 0, width: width - across, height }
    : { left: 0, top: end, width, height: foot - end };
  const right = isWide ? across - 36 * unit : rightOf(area);
  const under = { left: 0, top: end, width: across, height: height - end };
  return {
    head: { left: 0, top: 0, width: across, height: end },
    headArea: { left: area.left, top: area.top, width: right - area.left, height: end - area.top },
    ...{ content, line, ink, details },
    ground: [
      slab("floor", under, surface),
      ...(isWide ? [slab("floor", content, surface)] : []),
      slab("line-head", { ...under, height: line }, ink),
      isWide
        ? slab("line-side", { ...content, width: line }, ink)
        : slab("line-foot", { ...under, top: foot, height: line }, ink),
    ],
  };
}
