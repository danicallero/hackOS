import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Box } from "../blocks/poster.js";
import {
  arrives,
  type Drawing,
  frameOf,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  slab,
  stack,
} from "../blocks/sheet.js";
import { wallOf } from "../blocks/wall.js";
import type { BrandAsset } from "../brand/library.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420, #2207: everybody who makes the edition possible. Their logos are the piece. */
export const sponsorsTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sponsors,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { headline: "Lo hacen posible" },
  compose: (input) => sheetDocument(input, sponsorsSheet(input)),
};

const MOST_COLUMNS = 4;
/** The share of its cell a logo can fill, so each has air around it. */
const FILL = { width: 0.72, height: 0.6 };

interface Grid {
  columns: number;
  rows: number;
  area: number;
}

/** One surface for every logo, as large as the cells of this grid let the most awkward one be. */
function gridOf(logos: readonly BrandAsset[], box: Box, columns: number): Grid {
  const rows = Math.ceil(logos.length / columns);
  const cell = {
    width: (box.width / columns) * FILL.width,
    height: (box.height / rows) * FILL.height,
  };
  const areas = logos.map(({ width, height }) => {
    const ratio = width / height;
    return Math.min(cell.width ** 2 / ratio, cell.height ** 2 * ratio);
  });
  return { columns, rows, area: Math.min(...areas) };
}

/** The cell of each logo, in their order, and the logo in its middle. A short last row fills its width. */
export function logoGrid(logos: readonly BrandAsset[], box: Box): { cell: Box; logo: Box }[] {
  const grids = Array.from({ length: Math.min(MOST_COLUMNS, logos.length) }, (_, index) =>
    gridOf(logos, box, index + 1),
  );
  const { columns, rows, area } = grids.reduce(
    (best, grid) => (grid.area > best.area ? grid : best),
    gridOf(logos, box, 1),
  );
  const high = box.height / rows;
  return logos.map(({ width, height }, index) => {
    const row = Math.floor(index / columns);
    const wide = box.width / Math.min(columns, logos.length - row * columns);
    const left = box.left + (index % columns) * wide;
    const cell = { left, top: box.top + row * high, width: wide, height: high };
    const drawn = Math.sqrt((area * height) / width);
    const across = (drawn * width) / height;
    return {
      cell,
      logo: {
        ...{ left: left + (wide - across) / 2, top: cell.top + (high - drawn) / 2 },
        ...{ width: across, height: drawn },
      },
    };
  });
}

/** The lines between cells: one for each boundary, and none around the grid. */
function linesOf(cells: readonly Box[], grid: Box, whole: Box, line: number): Box[] {
  return cells.flatMap((cell) => [
    ...(cell.left > grid.left
      ? [{ ...cell, left: cell.left - line / 2, width: line }]
      : cell.top > grid.top
        ? [{ ...whole, top: cell.top - line / 2, height: line }]
        : []),
  ]);
}

/** Of the height of a tall piece. */
const HEAD = { wide: 0, square: 0.25, post: 0.24, tall: 0.17 } as const;

const orderOf = (name: string) => Number(name.replace("logo", ""));

export function sponsorsSheet(input: TemplateInput): Sheet {
  const { fields, images } = input;
  const frame = frameOf(input);
  const { area, shape, unit } = frame;
  const isDark = fields.logoSurface === "dark";
  const wall = wallOf(frame, fields, { high: HEAD[shape], isDark });
  const { content, headArea, line, ink } = wall;
  const said = stack(
    frame,
    { ...headArea, height: headArea.height - 40 * unit },
    [
      { id: "headline", text: fields.headline, max: 132, lines: shape === "wide" ? 6 : 3 },
      { id: "lead", text: fields.lead, face: "text", max: 36, lines: 6, gap: 32 },
    ],
    shape === "wide" ? "top" : "middle",
  );
  // The grid of a profile cuts the sides of a square.
  const grid = shape === "square" ? { ...content, left: area.left, width: area.width } : content;
  const logos = Object.entries(images).sort(([a], [b]) => orderOf(a) - orderOf(b));
  const places = logoGrid(
    logos.map(([, asset]) => asset),
    grid,
  );
  const lines = linesOf(
    places.map(({ cell }) => cell),
    grid,
    content,
    line,
  );
  const drawn = logos.map(
    ([name, asset], index): Drawing => ({
      ...picture(input, asset, { id: name, box: (places[index] as { logo: Box }).logo }),
      role: "mark",
    }),
  );
  return {
    ...{ color: "sky", ground: isDark ? "navy" : "paper", frame },
    blocks: [
      ...wall.ground,
      ...lines.map((box, index) => slab(`line-${index + 1}`, box, ink)),
      ...drawn,
      ...said,
      ...wall.details,
    ],
    motion: arrives("headline", "translateX(-110%)", { lasts: 700 }),
  };
}
