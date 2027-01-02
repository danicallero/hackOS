import { shade } from "../brand/shades.js";
import type { Box } from "./poster.js";
import { bottomOf, type Color, colorOf, type Drawing, type Frame, mark, setting } from "./sheet.js";

/** #1420: a panel with a thick frame, the thing that carries the words inside a scene. */
export const board = (
  id: string,
  box: Box,
  { unit }: Pick<Frame, "unit">,
  { edge = "navy", touches }: { edge?: Color; touches: readonly string[] },
): Drawing => ({
  ...mark(
    id,
    box,
    `<div style="position:absolute;inset:0;border-radius:${26 * unit}px;border:${12 * unit}px solid ${colorOf(edge)};background:${shade("paper")}"></div>`,
  ),
  touches,
});

/** The two legs that plant a board in the ground. */
export const legs = ({ format, unit }: Frame, box: Box, ground: number): Drawing => {
  const wide = 26 * unit;
  const drawn = [0.31, 0.69].map(
    (share) =>
      `<rect x="${box.left + share * box.width - wide / 2}" y="${bottomOf(box) - 20 * unit}" width="${wide}" height="${Math.max(0, ground - bottomOf(box) + 20 * unit)}" fill="${shade("seaFront")}" stroke="${shade("ink")}" stroke-width="${4 * unit}"/>`,
  );
  return setting("legs", format, drawn.join(""));
};
