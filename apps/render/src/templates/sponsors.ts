import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Box } from "../blocks/poster.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Drawing,
  endOf,
  frameOf,
  linkItems,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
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
/** The share of its cell a logo can fill, so two never touch. */
const FILL = { width: 0.88, height: 0.66 };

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

/** Where each logo goes: in columns, from the left, in their order. */
export function logoGrid(logos: readonly BrandAsset[], box: Box): Box[] {
  const grids = Array.from({ length: Math.min(MOST_COLUMNS, logos.length) }, (_, index) =>
    gridOf(logos, box, index + 1),
  );
  const { columns, rows, area } = grids.reduce(
    (best, grid) => (grid.area > best.area ? grid : best),
    gridOf(logos, box, 1),
  );
  const step = { x: box.width / columns, y: box.height / rows };
  return logos.map(({ width, height }, index) => {
    const drawn = Math.sqrt((area * height) / width);
    return {
      left: box.left + (index % columns) * step.x,
      top: box.top + Math.floor(index / columns) * step.y + (step.y - drawn) / 2,
      width: (drawn * width) / height,
      height: drawn,
    };
  });
}

const orderOf = (name: string) => Number(name.replace("logo", ""));

export function sponsorsSheet(input: TemplateInput): Sheet {
  const { fields, images } = input;
  const frame = frameOf(input);
  const { body: all, shape, unit } = frame;
  const isWide = shape === "wide";
  const details = besideLogo(
    frame,
    [
      { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 },
      ...linkItems(fields, { max: 34, gap: 14 }),
    ],
    { rises: 170 },
  );
  const floor = Math.min(bottomOf(all), ...details.map(({ box }) => box.top - 40 * unit));
  const body = { ...all, height: floor - all.top };
  const words = stack(
    frame,
    isWide ? { ...body, width: body.width * 0.34 } : { ...body, height: body.height * 0.34 },
    [
      { id: "headline", text: fields.headline, max: isWide ? 100 : 132, lines: isWide ? 6 : 3 },
      { id: "lead", text: fields.lead, face: "text", max: 36, lines: 6, gap: 36 },
    ],
  );
  const top = endOf(words, body.top) + 60 * unit;
  const place = isWide
    ? { ...body, left: body.left + body.width * 0.4, width: body.width * 0.6 }
    : { ...body, top, height: body.top + body.height - top };
  const logos = Object.entries(images).sort(([a], [b]) => orderOf(a) - orderOf(b));
  const boxes = logoGrid(
    logos.map(([, asset]) => asset),
    place,
  );
  const drawn = logos.map(
    ([name, asset], index): Drawing => ({
      ...picture(input, asset, { id: name, box: boxes[index] as Box }),
      role: "mark",
    }),
  );
  return {
    color: fields.logoSurface === "dark" ? "navy" : "paper",
    frame,
    blocks: [...drawn, ...words, ...details],
    motion: arrives("headline", "translateX(-110%)", { lasts: 700 }),
  };
}
