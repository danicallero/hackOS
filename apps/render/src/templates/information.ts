import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { board, legs } from "../blocks/board.js";
import { paintedAt } from "../blocks/cast.js";
import { type Box, need } from "../blocks/poster.js";
import { rowWords } from "../blocks/rows.js";
import { drifts, groundOf, pavement, shadows, stars, wave } from "../blocks/setting.js";
import {
  arrives,
  type Block,
  besideLogo,
  bottomOf,
  type Color,
  code,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  INKS,
  linkItems,
  moved,
  moves,
  picture,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  setting,
  sheetDocument,
  slab,
  stack,
  words,
} from "../blocks/sheet.js";
import type { BrandAsset } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: two to six points to read, on a board planted where they happen: the road of the bus, the
 * beach, the sea or the coast at night. What each one is worth goes first, when it has a figure.
 */
export const informationTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.information,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¿Qué premios hay?",
    ...{ item1: "Mejor proyecto", item1Figure: "1.000 €" },
    ...{ item2: "Mejor proyecto abierto", item2Figure: "500 €" },
    ...{ item3: "Premio del público", item3Figure: "300 €" },
    ...{
      item4: "Mejor primera vez",
      item4Figure: "200 €",
      item4Detail: "Para equipos que se estrenan",
    },
  },
  compose: (input) => sheetDocument(input, informationSheet(input)),
};

export interface Point {
  title: string;
  detail: string | undefined;
  figure: string | undefined;
}

export const pointsIn = (fields: TemplateInput["fields"]): Point[] =>
  [1, 2, 3, 4, 5, 6].flatMap((index) => {
    const title = fields[`item${index}`];
    if (!title) return [];
    return [{ title, detail: fields[`item${index}Detail`], figure: fields[`item${index}Figure`] }];
  });

/** The points in rows with a line between them, and the figures in a column of their own. */
function table({ unit, type }: Frame, points: readonly Point[], all: Box): Block[] {
  const row = all.height / points.length;
  const line = 4 * unit;
  const pad = Math.min(24 * unit, row * 0.1);
  const room = row - line - pad * 2;
  const figureRoom = { ...all, width: all.width * 0.42, height: room };
  const figureOf = (figure: string, index: number, max: number) =>
    words(`figure${index + 1}`, figure, figureRoom, { max, lines: 1, color: "red" });
  const largest = 110 * type;
  const figureSize = Math.min(
    ...points.map(({ figure }, index) =>
      figure ? figureOf(figure, index, largest).size : largest,
    ),
  );
  const figures = points.map(({ figure }, index) =>
    figure ? figureOf(figure, index, figureSize) : null,
  );
  const widest = Math.max(0, ...figures.map((figure) => figure?.box.width ?? 0));
  const aside = widest > 0 ? widest + 36 * unit : 0;
  const topOf = (index: number) => all.top + index * row + line + pad;
  const said = rowWords(
    { type },
    points.map(({ title, detail }, index) => ({
      text: {
        title: { id: `item${index + 1}`, text: title },
        detail: { id: `detail${index + 1}`, text: detail },
      },
      box: {
        ...{ left: all.left + aside, top: topOf(index) },
        ...{ width: all.width - aside, height: room },
      },
    })),
    80,
  );
  return points.flatMap((_, index): Block[] => {
    const figure = figures[index];
    const text = said[index] ?? [];
    const top = topOf(index);
    const down = (room - (endOf(text, top) - top)) / 2;
    return [
      ...(index === 0
        ? []
        : [slab(`line${index + 1}`, { ...all, top: top - pad - line, height: line }, "navy")]),
      ...(figure
        ? [moved(figure, { left: all.left, top: top + (room - figure.box.height) / 2 })]
        : []),
      ...text.map((block) => ({
        ...moved(block, { top: block.box.top + down }),
        color: "navy" as const,
      })),
    ];
  });
}

interface Actor {
  id: string;
  art: readonly ["characters" | "illustrations", string];
  /** Of the height of the scene, and how much of it the water covers. */
  high: number;
  sunk?: number;
}

const FRIENDS = {
  octopus: { id: "octopus", art: ["characters", "octopus"], high: 1 },
  scallop: { id: "scallop", art: ["characters", "scallop"], high: 0.72 },
} as const satisfies Record<string, Actor>;

const chosen = (art: Actor["art"], high: number): Actor => ({ id: "illustration", art, high });
const swimming = (actor: Actor, sunk: number): Actor => ({ ...actor, sunk });

interface Place {
  color: Color;
  /** What the logo is over. */
  ground: Color;
  kind: "road" | "beach" | "sea" | "night" | "street";
  cast: readonly Actor[];
}

const COAST: Place = {
  ...{ color: "navy", ground: "sky", kind: "night" },
  cast: [
    swimming(FRIENDS.octopus, 0.34),
    swimming(FRIENDS.scallop, 0.2),
    chosen(["illustrations", "lighthouse"], 1.35),
  ],
};
const PLACES: Record<string, Place> = {
  lighthouse: COAST,
  bus: {
    ...{ color: "sky", ground: "navy", kind: "road" },
    cast: [chosen(["illustrations", "bus"], 1.3)],
  },
  compass: {
    ...{ color: "yellow", ground: "navy", kind: "street" },
    cast: [FRIENDS.octopus, chosen(["illustrations", "compassRose"], 1.2), FRIENDS.scallop],
  },
  crab: {
    ...{ color: "pale", ground: "yellow", kind: "beach" },
    cast: [FRIENDS.octopus, chosen(["characters", "crab"], 0.86), FRIENDS.scallop],
  },
  shrimp: {
    ...{ color: "pale", ground: "sky", kind: "sea" },
    cast: [
      swimming(FRIENDS.octopus, 0.34),
      swimming(FRIENDS.scallop, 0.2),
      swimming(chosen(["characters", "shrimp"], 0.9), 0.24),
    ],
  },
  seagull: {
    ...{ color: "sky", ground: "yellow", kind: "street" },
    cast: [FRIENDS.octopus, FRIENDS.scallop, chosen(["illustrations", "seagullWingsUp"], 1)],
  },
};

/** What is behind the board and under everyone, and what covers the feet of who swims. */
function around(
  frame: Frame,
  { kind, ground }: Place,
  { line, taken }: { line: number; taken: readonly Box[] },
): { behind: Drawing[]; before: Drawing[]; motion: string } {
  const { format, unit, shape } = frame;
  const length = 300 * unit;
  const { width } = format;
  if (kind === "night" || kind === "sea") {
    const isNight = kind === "night";
    const sky = { left: 0, top: 0, width, height: line };
    return {
      behind: [
        ...(isNight ? [stars(format, sky, taken, unit)] : []),
        wave("wave-back", format, {
          ...{ top: line - 62 * unit, length, rise: 22 * unit },
          color: shade(isNight ? "nightFront" : "seaMiddle"),
        }),
      ],
      before: [
        wave("wave-front", format, {
          ...{ top: line, length: length * 1.07, rise: 20 * unit, color: shade("skyPlain") },
        }),
      ],
      motion: drifts(["wave-back", "wave-front"], length),
    };
  }
  const floor = pavement(frame, line, shade(ground === "navy" ? "navy" : "yellow"));
  if (kind === "beach") {
    return {
      behind: [
        wave("bay", format, {
          ...{ top: line - 120 * unit, length, rise: 18 * unit, color: shade("seaMiddle") },
        }),
        wave("shore", format, {
          ...{ top: line - 52 * unit, length: length * 1.1, rise: 16 * unit },
          color: shade("skyPlain"),
        }),
        floor,
      ],
      before: [],
      motion: drifts(["bay", "shore"], length),
    };
  }
  const dashes = Array.from({ length: Math.ceil(width / (130 * unit)) }, (_, index) => {
    const left = index * 130 * unit + 30 * unit;
    return `<rect x="${left}" y="${line + 46 * unit}" width="${70 * unit}" height="${9 * unit}" rx="${4 * unit}" fill="${shade("yellow")}"/>`;
  });
  return {
    behind: [
      floor,
      ...(kind === "road" && shape !== "wide" ? [setting("dashes", format, dashes.join(""))] : []),
    ],
    before: [],
    motion: "",
  };
}

/** Side by side on the ground, as large as the room lets all of them be. */
function actors(
  input: TemplateInput,
  cast: readonly Actor[],
  { left, width, ground, most }: { left: number; width: number; ground: number; most: number },
  unit: number,
): Drawing[] {
  const { library } = input.brand;
  const ratios = cast.map(({ art: [group, name], high }) => {
    const art = need(library[group], name, library);
    return (high * art.width) / art.height;
  });
  const all = ratios.reduce((sum, ratio) => sum + ratio, 0);
  const least = 18 * unit;
  const size = Math.min(
    (width - least * (cast.length - 1)) / all,
    ...cast.map(({ high, sunk = 0 }) => most / (high * (1 - sunk))),
  );
  const gap = cast.length > 1 ? (width - size * all) / (cast.length - 1) : 0;
  let x = cast.length > 1 ? left : left + (width - size * all) / 2;
  return cast.map(({ id, art, high, sunk = 0 }, index) => {
    const across = (ratios[index] ?? 0) * size;
    const height = high * size;
    const drawn = paintedAt(
      input,
      id,
      art,
      { x: x + across / 2, ground: ground + height * sunk, height },
      { solid: [{ left: 0, top: 0, width: 1, height: 1 - sunk }] },
    );
    x += across + gap;
    return drawn;
  });
}

/** How high Emilia is on the board, and how high the scene at its foot can be. */
const EMILIA = { wide: 150, square: 130, post: 190, tall: 250 } as const;
const SCENE = { wide: 300, square: 190, post: 290, tall: 400 } as const;
/** Lower, the characters are only noise. */
const LEAST_SCENE = 120;
const ROW = { least: 108, most: 176 };
const PAD = 40;

const detailItems = (fields: TemplateInput["fields"], color: Color) =>
  [
    { id: "edition", text: fields.edition, face: "text" as const, max: 30, lines: 1 },
    ...linkItems(fields, { max: 34, gap: 14 }),
  ].map((item) => ({ ...item, color }));

const headItems = (fields: TemplateInput["fields"], max: number, lines: number) => [
  { id: "headline", text: fields.headline, max, lines },
  { id: "lead", text: fields.lead, face: "text" as const, max: 36, lines: 4, gap: 30 },
];

/** A story is read on the phone that would have to scan the code. */
function codeIn({ area, shape, unit }: Frame, target: string | undefined): Drawing | null {
  const isStory = shape === "tall" && area.top > 200 * unit;
  if (!target || isStory) return null;
  const side = 180 * unit;
  return code(target, {
    ...{ left: rightOf(area) - side, top: bottomOf(area) - side, width: side, height: side },
  });
}

export function informationSheet(input: TemplateInput): Sheet {
  const { photo } = input.images;
  return photo ? withPhoto(input, photo) : inPlace(input);
}

function inPlace(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { area, shape, type, unit } = frame;
  const isWide = shape === "wide";
  const place = PLACES[fields.illustration ?? ""] ?? COAST;
  const points = pointsIn(fields);
  const qr = codeIn(frame, fields.qr);
  const details = besideLogo(frame, detailItems(fields, INKS[place.ground].text), {
    ...{ right: (qr ? qr.box.left : rightOf(area)) - (qr ? 24 * unit : 0), rises: 130 },
  });
  const stand = Math.min(
    groundOf(frame).stand,
    ...(isWide ? [frame.logo.top - 14 * unit] : []),
    ...[...details, ...(qr ? [qr] : [])].map(({ box }) => box.top - 26 * unit),
  );
  const line = stand - (isWide ? 34 : 44) * unit;
  const isWater = place.kind === "night" || place.kind === "sea";
  const perched = EMILIA[shape] * unit;
  const comfortable = points.length * ROW.most * type + PAD * unit;

  const column = isWide ? area.width * 0.4 : area.width - perched * 0.56 - 40 * unit;
  const head = stack(
    frame,
    { ...area, width: column, height: (line - area.top) * (isWide ? 0.56 : 0.3) },
    headItems(fields, isWide ? 128 : 150, isWide ? 4 : 3),
  );
  const headEnd = endOf(head, area.top);

  const top = isWide
    ? area.top + perched * 0.9
    : Math.max(headEnd + 48 * unit, area.top + perched * 0.96);
  const needed = points.length * ROW.least * type + PAD * unit;
  // In a tall piece the scene is under the board, and what it leaves decides how large it is.
  const spare = line - top - needed;
  const scene = isWide
    ? Math.min(SCENE.wide * unit, line - headEnd - 30 * unit)
    : Math.min(SCENE[shape] * unit, Math.max(spare, line - top - comfortable));
  const hasCast = scene >= LEAST_SCENE * unit;
  const floor = isWide ? line - 46 * unit : hasCast ? line - scene - 14 * unit : line - 30 * unit;
  const height = Math.min(floor - top, comfortable);
  const left = isWide ? area.left + area.width * 0.45 : area.left;
  const box: Box = {
    ...{ left, top: isWide ? top + (floor - top - height) / 2 : top },
    ...{ width: rightOf(area) - left, height },
  };
  const rows = table(frame, points, {
    left: box.left + PAD * unit,
    top: box.top + (PAD / 2) * unit,
    width: box.width - PAD * 2 * unit,
    height: box.height - PAD * unit,
  });
  const cast = hasCast
    ? actors(
        input,
        place.cast,
        {
          left: area.left,
          width: isWide ? column : area.width,
          ...{ ground: isWater ? line : stand },
          most: isWide || isWater ? scene : scene + 30 * unit,
        },
        unit,
      )
    : [];
  const emilia = paintedAt(input, "emilia", ["characters", "emilia"], {
    ...{ x: rightOf(box) - perched * 0.34, ground: box.top + perched * 0.035, height: perched },
  });
  const taken = [...head.flatMap(rowsOf), box, emilia.box];
  const scenery = around(frame, place, { line, taken });
  return {
    ...{ color: place.color, ground: place.ground, frame },
    blocks: [
      ...scenery.behind,
      legs(frame, box, line + 20 * unit),
      ...(scenery.before.length > 0 ? [] : [shadows(frame, cast, 0.25, line)]),
      board("board", box, frame, {
        ...(place.kind === "night" && { edge: "yellow" as const }),
        touches: rows.map(({ id }) => id),
      }),
      ...cast,
      ...scenery.before,
      emilia,
      ...head,
      ...rows,
      ...details,
      ...(qr ? [qr] : []),
    ],
    motion: [
      scenery.motion,
      arrives("emilia", `translateY(-${Math.round(bottomOf(emilia.box) + 40)}px)`, {
        ...{ at: 700, lasts: 800 },
      }),
      ...cast.map(({ id }, index) =>
        place.kind === "road"
          ? arrives(id, `translateX(-${Math.round(format.width)}px)`, { at: 200, lasts: 1900 })
          : moves(id, `greets-${id}`, GREETS, {
              ...{ at: 900 + index * 220, lasts: 1300, turns: 3, easing: "ease-in-out" },
            }),
      ),
    ].join("\n      "),
  };
}

const GREETS = "0%, 100% { transform: none; } 50% { transform: translateY(-5%) rotate(-3deg); }";

/** The photo is the scene, and the points go beside it. */
function withPhoto(input: TemplateInput, photo: BrandAsset): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { area, body, shape, unit } = frame;
  const isWide = shape === "wide";
  const box: Box = isWide
    ? { left: format.width * 0.66, top: 0, width: format.width * 0.34, height: format.height }
    : { left: 0, top: 0, width: format.width, height: format.height * 0.28 };
  const right = isWide ? box.left - 50 * unit : rightOf(area);
  const scan = codeIn(frame, fields.qr);
  const qr = scan && moved(scan, { left: right - scan.box.width });
  const details = besideLogo(frame, detailItems(fields, "navy"), {
    ...{ right: qr ? qr.box.left - 24 * unit : right, rises: 130 },
  });
  const top = isWide ? area.top : Math.max(area.top, bottomOf(box) + 56 * unit);
  const end = Math.min(
    bottomOf(body),
    ...[...details, ...(qr ? [qr] : [])].map((block) => block.box.top - 36 * unit),
  );
  const width = right - area.left;
  const head = stack(
    frame,
    { left: area.left, top, width, height: (end - top) * 0.34 },
    headItems(fields, 120, 3),
  );
  const from = endOf(head, top) + 40 * unit;
  const rows = table(frame, pointsIn(fields), {
    ...{ left: area.left, top: from, width, height: end - from },
  });
  return {
    ...{ color: "paper", frame },
    blocks: [
      picture(input, photo, { id: "photo", box }, "object-fit:cover"),
      ...head,
      ...rows,
      ...details,
      ...(qr ? [qr] : []),
    ],
    motion: arrives("photo", isWide ? "translateX(100%)" : "translateY(-100%)"),
  };
}
