import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  FLAT_CSS,
  FLAT_RATIO,
  FLAT_TONES,
  type FlatEntry,
  flatEmilia,
  flatMotionCss,
} from "../blocks/flat-emilia.js";
import { POP } from "../blocks/motion.js";
import { at, type Box, img, need } from "../blocks/poster.js";
import { canvasAt, type Fitted, fitText, sceneDocument, textBlock } from "../blocks/scene.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

const DURATION = 10;

/**
 * #1420: the wall of flat Emilias with the logo in the middle, for when there is little to say:
 * a cover, a teaser, the screen of an empty room. The colors and the drawings are always there, so
 * a screen never goes blank; only the gestures play.
 */
export const mosaicTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.mosaic,
  durationSeconds: DURATION,
  stillAtSeconds: 6.8,
  sampleFields: { headline: "Nos vemos en febrero" },
  compose: composeMosaic,
};

/** Those of the published wall first; `sad` and the scenes with a broken router are for errors. */
const DRAWINGS = [
  ...["lostMap", "search", "list", "trophy", "party", "done", "queueWaiting", "megaphone"],
  ...["clock", "binoculars", "gift", "diploma", "lostBox", "chart", "blocks", "envelope"],
  ...["favourite", "help", "build", "hello", "schedule"],
];

type ToneName = keyof typeof FLAT_TONES;
const TONES = Object.keys(FLAT_TONES) as ToneName[];

export interface Tile {
  box: Box;
  tone: ToneName;
  name: string;
}

export interface MosaicLayout {
  tiles: Tile[];
  logo: { tile: Box; art: Box; name: "compact" | "vertical" };
  headline: { tile: Box; text: Box & { fitted: Fitted } } | null;
}

interface Grid {
  columns: number;
  rows: number;
  /** Column, row, columns and rows it takes. */
  logo: readonly [number, number, number, number];
  headline: readonly [number, number, number, number] | null;
}

function gridOf({ width, height }: CampaignFormat, hasHeadline: boolean): Grid {
  const ratio = width / height;
  if (ratio > 1.5) {
    return hasHeadline
      ? { columns: 6, rows: 3, logo: [2, 0, 2, 1], headline: [1, 1, 4, 1] }
      : { columns: 6, rows: 3, logo: [2, 1, 2, 1], headline: null };
  }
  if (ratio > 0.9) {
    return hasHeadline
      ? { columns: 4, rows: 4, logo: [1, 1, 2, 1], headline: [0, 2, 4, 1] }
      : { columns: 4, rows: 4, logo: [1, 1, 2, 2], headline: null };
  }
  if (ratio > 0.7) {
    return hasHeadline
      ? { columns: 4, rows: 5, logo: [1, 1, 2, 1], headline: [0, 2, 4, 1] }
      : { columns: 4, rows: 5, logo: [1, 2, 2, 1], headline: null };
  }
  return hasHeadline
    ? { columns: 3, rows: 6, logo: [1, 1, 1, 2], headline: [0, 3, 3, 1] }
    : { columns: 3, rows: 6, logo: [1, 2, 1, 2], headline: null };
}

const LOGO_RATIO = { compact: 956.32 / 378, vertical: 431.42 / 702.12 };

function inTile(tile: Box, ratio: number, part: number): Box {
  const width = Math.min(tile.width * part, tile.height * part * ratio);
  const height = width / ratio;
  return {
    left: tile.left + (tile.width - width) / 2,
    top: tile.top + (tile.height - height) / 2,
    width,
    height,
  };
}

/** A tile's color: the least used so far of the ones no neighbor has. */
function toneFor(near: readonly (ToneName | undefined)[], used: Map<ToneName, number>): ToneName {
  const free = TONES.filter((tone) => !near.includes(tone));
  const tone = free.reduce(
    (best, each) => ((used.get(each) ?? 0) < (used.get(best) ?? 0) ? each : best),
    free[0] ?? "navy",
  );
  used.set(tone, (used.get(tone) ?? 0) + 1);
  return tone;
}

export function mosaicLayout(format: CampaignFormat, headline: string | undefined): MosaicLayout {
  const { columns, rows, ...blocks } = gridOf(format, Boolean(headline));
  const step = { x: format.width / columns, y: format.height / rows };
  // Whole pixels, so no line of the background shows between two tiles.
  const boxOf = ([column, row, across, down]: readonly [number, number, number, number]): Box => {
    const left = Math.round(column * step.x);
    const top = Math.round(row * step.y);
    return {
      left,
      top,
      width: Math.round((column + across) * step.x) - left,
      height: Math.round((row + down) * step.y) - top,
    };
  };
  const tones: (ToneName | undefined)[] = Array.from({ length: columns * rows });
  const taken = new Set<number>();
  const reserve = (
    [column, row, across, down]: readonly [number, number, number, number],
    tone: ToneName,
  ) => {
    for (let y = row; y < row + down; y += 1) {
      for (let x = column; x < column + across; x += 1) {
        tones[y * columns + x] = tone;
        taken.add(y * columns + x);
      }
    }
  };
  reserve(blocks.logo, "sky");
  if (blocks.headline) reserve(blocks.headline, "red");
  const used = new Map<ToneName, number>();
  const tiles: Tile[] = [];
  for (let index = 0; index < columns * rows; index += 1) {
    if (taken.has(index)) continue;
    const column = index % columns;
    const near = [
      column > 0 ? tones[index - 1] : undefined,
      column < columns - 1 ? tones[index + 1] : undefined,
      tones[index - columns],
      tones[index + columns],
    ];
    const tone = toneFor(near, used);
    tones[index] = tone;
    const name = DRAWINGS[tiles.length % DRAWINGS.length] ?? "hello";
    tiles.push({ box: boxOf([column, Math.floor(index / columns), 1, 1]), tone, name });
  }
  const logoTile = boxOf(blocks.logo);
  const name = logoTile.width / logoTile.height > 1.3 ? "compact" : "vertical";
  return {
    tiles,
    logo: {
      tile: logoTile,
      art: inTile(safePart(logoTile, format, logoTile.width * 0.1), LOGO_RATIO[name], 1),
      name,
    },
    headline:
      blocks.headline && headline ? headlineIn(boxOf(blocks.headline), headline, format) : null,
  };
}

const HEADLINE_LINE = 1.14;

/** The part of a tile inside the format's safe zone, `pad` from the tile's edges. */
function safePart(tile: Box, { width, height, safe }: CampaignFormat, pad: number): Box {
  const left = Math.max(tile.left + pad, safe.left);
  const top = Math.max(tile.top + pad, safe.top);
  return {
    left,
    top,
    width: Math.min(tile.left + tile.width - pad, width - safe.right) - left,
    height: Math.min(tile.top + tile.height - pad, height - safe.bottom) - top,
  };
}

function headlineIn(tile: Box, headline: string, format: CampaignFormat) {
  const room = safePart(tile, format, tile.height * 0.12);
  const fitted = fitText("arvoBold", headline, {
    max: tile.height * 0.36,
    width: room.width,
    height: room.height,
    line: HEADLINE_LINE,
  });
  return {
    tile,
    text: {
      left: room.left,
      top: room.top + (room.height - fitted.height) / 2,
      width: fitted.width,
      height: fitted.height,
      fitted,
    },
  };
}

const ENTRY = { first: 0.3, step: 0.11 };

function composeMosaic(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const { tiles, logo, headline } = mosaicLayout(format, fields.headline);
  const { library } = brand;
  const entries = tiles.map(
    ({ name }, index): FlatEntry => ({
      id: `emilia-${index}`,
      name,
      start: ENTRY.first + ((index * 5) % tiles.length) * ENTRY.step,
    }),
  );
  const wall = tiles.map(({ box, tone, name }, index) => {
    const art = inTile(box, FLAT_RATIO, 0.9);
    return `<div class="tile" style="${at(box)};background:${FLAT_TONES[tone].ground}"></div>
      ${flatEmilia(library, name, art, { id: `emilia-${index}`, tone: FLAT_TONES[tone] })}`;
  });
  const asset = need(library.logos, `${logo.name}-navy`, library);
  const stage = `${wall.join("\n      ")}
      <div class="tile" style="${at(logo.tile)};background:${FLAT_TONES.sky.ground}"></div>
      ${img(brand, asset, logo.art, "logo")}
      ${headline ? `<div class="tile" style="${at(headline.tile)};background:${FLAT_TONES.red.ground}"></div>${textBlock("headline", headline.text.fitted, headline.text)}` : ""}`;
  const css = `${FLAT_CSS}
      #headline { font-family: Arvo, Inter, serif; font-weight: 700; line-height: ${HEADLINE_LINE}; text-align: center; text-wrap: balance; color: ${FLAT_TONES.red.ink}; }
      #logo { animation: beat 900ms ${POP} 400ms 1; }
      @keyframes beat { 40% { transform: scale(1.05); } }
      ${flatMotionCss(library, entries)}`;
  return sceneDocument(input, canvasAt(format, 1), {
    seconds: DURATION,
    sky: FLAT_TONES.navy.ground,
    css,
    stage,
  });
}
