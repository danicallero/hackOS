import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Box } from "../blocks/poster.js";
import { gallery } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  linkItems,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  setting,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { BrandAsset } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420, #2207: everybody who makes the edition possible. Their logos are the piece, over the front
 * of a shop of the city, in a tint of the ground so that it does not compete with them.
 */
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
  const { columns, rows, area } = grids.reduce((best, grid) =>
    grid.area > best.area ? grid : best,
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

/** The sign of `gallery5` between its two posts, as shares of its width and height. */
const SIGN = { left: 0.118, top: 0.13 };

/** The logo is on the sign, which starts at the edge of the piece. */
function shopFront(
  input: TemplateInput,
  { format, logo, unit }: Frame,
  lowest: number,
  isDark: boolean,
): Drawing[] {
  const top = logo.top - 58 * unit;
  if (lowest > top - 24 * unit) return [];
  const width = (format.width + 12 * unit) / (1 - SIGN.left);
  const over = (share: number) =>
    `color-mix(in srgb, ${shade(isDark ? "skyPlain" : "navy")} ${share}%, ${shade(isDark ? "navy" : "paper")})`;
  const shop = gallery(
    input,
    "house",
    { left: format.width + 12 * unit - width, top, width },
    format.height,
    {
      art: "gallery5",
      front: over(16),
      wall: over(6),
    },
  );
  const end = bottomOf(shop.box) - 14 * unit;
  return [
    shop,
    setting(
      "street",
      format,
      `<rect y="${end}" width="${format.width}" height="${Math.max(0, format.height - end)}" fill="${over(16)}"/>`,
    ),
  ];
}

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
  const assets = logos.map(([, asset]) => asset);
  const [whole, raised] = [0, 44].map((less) =>
    logoGrid(assets, { ...place, height: place.height - less * unit }),
  ) as [Box[], Box[]];
  // Clear of the shop, unless that makes them smaller.
  const isAsLarge = (raised[0]?.width ?? 0) >= (whole[0]?.width ?? 0) * 0.94;
  const boxes = isAsLarge ? raised : whole;
  const drawn = logos.map(
    ([name, asset], index): Drawing => ({
      ...picture(input, asset, { id: name, box: boxes[index] as Box }),
      role: "mark",
    }),
  );
  const isDark = fields.logoSurface === "dark";
  const lowest = Math.max(...[...drawn, ...words, ...details].map(({ box }) => bottomOf(box)));
  const shop = shopFront(input, frame, lowest, isDark);
  return {
    color: isDark ? "navy" : "paper",
    frame,
    blocks: [...shop, ...drawn, ...words, ...details],
    motion: arrives("headline", "translateX(-110%)", { lasts: 700 }),
  };
}
