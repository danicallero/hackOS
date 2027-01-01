import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { onDigit, paintedAt } from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import { drifts, stars, wave } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  code,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  moved,
  moves,
  picture,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  setting,
  sheetDocument,
  stack,
  type Words,
  words,
} from "../blocks/sheet.js";
import { textWidth } from "../blocks/text-fit.js";
import type { BrandAsset } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: few places left. The Tower of Hercules lights the number, Emilia stands on it and the
 * others are already swimming over. With a photo, the photo takes the place of the coast.
 */
export const placesLeftTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES["places-left"],
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { before: "Quedan", count: "80", after: "plazas" },
  compose: (input) => sheetDocument(input, placesLeftSheet(input)),
};

/** The lamp of the tower and its glass, as shares of the drawing. */
const LAMP = { x: 0.258, y: 0.305 };
const GLASS = [
  [0.151, 0.272],
  [0.38, 0.272],
  [0.368, 0.347],
  [0.139, 0.347],
] as const;
const TOWER_RATIO = 253.25 / 383.43;

/** The water: how far each wave is over the light one, which has the logo in it. */
const DEPTH = {
  wide: { middle: 62, back: 128, swimmers: 0.84 },
  square: { middle: 70, back: 146, swimmers: 0.9 },
  post: { middle: 82, back: 172, swimmers: 1 },
  tall: { middle: 86, back: 180, swimmers: 1.05 },
} as const;
/** How far the ones who swim show over the back wave. */
const HEADS = 128;

function coast(input: TemplateInput, { format, unit, shape }: Frame, sea: number) {
  const { width } = format;
  const height = Math.min(
    sea * 0.88,
    { wide: 600, square: 440, post: 522, tall: 640 }[shape] * unit,
  );
  const across = height * TOWER_RATIO;
  const box = {
    left: width - across * (shape === "wide" ? 0.92 : 1),
    top: sea - height + 14 * unit,
    width: across,
    height,
  };
  const tower = paintedAt(
    input,
    "tower",
    ["illustrations", "lighthouse"],
    { x: box.left + across / 2, ground: bottomOf(box), height },
    { role: "setting", leaves: true },
  );
  const glass = GLASS.map(([x, y]) => `${box.left + x * across},${box.top + y * height}`);
  return {
    tower,
    glass: setting(
      "lamp",
      format,
      `<polygon points="${glass.join(" ")}" fill="${shade("yellow")}"/>`,
    ),
    lamp: { x: box.left + LAMP.x * across, y: box.top + LAMP.y * height },
    left: box.left + 0.08 * across,
  };
}

const beam = ({ format, unit }: Frame, { x, y }: { x: number; y: number }, lit: Box) =>
  setting(
    "beam",
    format,
    `<polygon points="${x},${y} -60,${lit.top - 170 * unit} -60,${bottomOf(lit) + 110 * unit}" fill="${shade("beam")}"/>`,
  );

/** Everyone in the water, between the waves that hide what is under it. */
function sea(
  input: TemplateInput,
  { format, unit, shape }: Frame,
  { light, swimmers }: { light: number; swimmers: readonly string[] },
): Drawing[] {
  const { width } = format;
  const depth = DEPTH[shape];
  const middle = light - depth.middle * unit;
  const back = light - depth.back * unit;
  const size = depth.swimmers * unit;
  const swims = (id: string, x: number, height: number, up: number, tilt = 0) =>
    swimmers.includes(id)
      ? [
          paintedAt(
            input,
            id,
            ["characters", id === "crab" ? "crabLaptop" : id],
            { x: x * width, ground: back + (height - up) * size, height: height * size },
            { tilt },
          ),
        ]
      : [];
  const [octopus, scallop, crab, shrimp] =
    shape === "wide" ? [0.5, 0.61, 0.715, 0.89] : [0.165, 0.373, 0.593, 0.838];
  const length = 320 * unit;
  return [
    wave("wave-back", format, { top: back, length, rise: 24 * unit, color: shade("nightFront") }),
    ...swims("octopus", octopus, 226, 108, -6),
    ...swims("scallop", scallop, 156, 48, 5),
    ...swims("crab", crab, 247, 112),
    wave("wave-middle", format, {
      ...{ top: middle, length: length * 1.06, rise: 24 * unit, color: shade("seaMiddle") },
    }),
    ...swims("shrimp", shrimp, 151, -38, -10),
    wave("wave-front", format, { top: light, length, rise: 24 * unit, color: shade("skyPlain") }),
  ];
}

const LARGEST = { wide: 640, square: 420, post: 640, tall: 700 } as const;
const TITLE = { wide: 118, square: 104, post: 150, tall: 128 } as const;

/** Below this, in the units of the piece, the number is no longer what is seen first. */
const SMALLEST_NUMBER = 150;

/**
 * In a tall piece what follows the number is read right under it. With long words there is no
 * room for both, and it goes with the small text instead.
 */
export function placesLeftSheet(input: TemplateInput): Sheet {
  const { unit } = frameOf(input);
  const sheet = sheetWith(input, true);
  const count = sheet.blocks.find(({ id }) => id === "count");
  const isLarge = count?.kind === "words" && count.size >= SMALLEST_NUMBER * unit;
  return isLarge ? sheet : sheetWith(input, false);
}

function sheetWith(input: TemplateInput, followsNumber: boolean): Sheet {
  const { fields, images, format } = input;
  const start = frameOf(input);
  const { area, shape, unit, type } = start;
  const isWide = shape === "wide";
  const isOverLogo =
    shape === "tall" ||
    (shape === "square" && Boolean(fields.status || fields.dates || fields.place || fields.cta));
  // Under the number they would leave it no height.
  const isAside = isWide || shape === "square";
  const logo =
    isWide || isOverLogo ? start.logo : { ...start.logo, left: rightOf(area) - start.logo.width };
  const frame = { ...start, logo };
  const codeSide = fields.qr && shape !== "tall" ? 176 * unit : 0;
  const after: StackItem = {
    ...{ id: "after", text: fields.after, lines: 2, max: isWide ? 200 : isAside ? 96 : 112 },
    ...(isAside ? { grows: true } : {}),
  };
  const ink = { color: "navy" } as const;
  const details: StackItem[] = [
    { id: "status", text: fields.status, face: "text", max: 30, lines: 2, gap: 26, ...ink },
    { id: "dates", text: fields.dates, face: "text", max: 30, lines: 1, gap: 26, ...ink },
    { id: "place", text: fields.place, face: "text", max: 30, lines: 3, gap: 12, ...ink },
    { id: "cta", text: fields.cta, max: 34, lines: 1, gap: 20, color: "red" },
  ];

  // The light water is as deep as what is written on it, which never takes the place of the number.
  const deepest = format.height * 0.28;
  const writtenEnd = isOverLogo ? Math.min(bottomOf(area), logo.top - 34 * unit) : bottomOf(area);
  const written = isWide
    ? besideLogo(frame, details, {
        ...{ right: rightOf(area) - (codeSide ? codeSide + 30 * unit : 0), rises: 200 },
      })
    : stack(
        frame,
        {
          ...{ left: area.left, top: writtenEnd - deepest, height: deepest },
          width: isOverLogo
            ? area.width - (codeSide ? codeSide + 30 * unit : 0)
            : logo.left - area.left - 40 * unit,
        },
        [...(isAside || followsNumber ? [] : [{ ...after, ...ink }]), ...details],
        "bottom",
      );
  const scan =
    codeSide &&
    code(fields.qr as string, {
      left: rightOf(area) - codeSide,
      top: isWide || isOverLogo ? bottomOf(area) - codeSide : logo.top - 28 * unit - codeSide,
      ...{ width: codeSide, height: codeSide },
    });
  const light =
    Math.min(
      logo.top,
      ...written.map(({ box }) => box.top),
      ...(scan && !isWide && !isOverLogo ? [scan.box.top] : []),
    ) -
    (isWide ? 26 : 52) * unit;
  const back = light - DEPTH[shape].back * unit;
  const { photo } = images;
  const shore = photo ? null : coast(input, frame, back);
  const overWaves = photo ? light - 40 * unit : back - 56 * unit;
  const overHeads = back - (HEADS * DEPTH[shape].swimmers + 6) * unit;
  const besidePhoto = format.width * 0.56;
  const right = shore ? shore.left - 24 * unit : isWide ? besidePhoto : rightOf(area);
  const top =
    photo && !isWide
      ? Math.max(format.height * 0.16, Math.min(format.height * 0.36, overWaves - 380 * unit))
      : area.top;

  const beforeIn = (width: number, height = 210 * unit) =>
    stack(frame, { ...area, top, width: Math.max(1, width), height: Math.max(1, height) }, [
      { id: "before", text: fields.before, max: (TITLE[shape] * unit) / type, lines: 2 },
    ]);
  const whole = beforeIn((right - area.left) * (isWide ? 0.6 : 1));
  const from = endOf(whole, top);
  const hasMore = Boolean(fields.after);
  const numberOn = (floor: number, width: number) => {
    const room = floor - from - (whole.length > 0 ? 18 : 0) * unit;
    const height = room * (photo ? 1 : isWide ? 0.84 : 0.61);
    const count = words(
      "count",
      fields.count ?? "",
      { left: area.left, top: 0, width, height },
      { max: LARGEST[shape] * unit, lines: 1, color: "yellow" },
    );
    return moved(count, { top: floor - count.box.height });
  };
  const width = right - area.left;
  // Read on from the number: among the small text by the logo nobody joins the two.
  const under = isAside || !followsNumber ? [] : stack(frame, { ...area, width }, [after]);
  const underHeight = under.reduce((sum, { box }) => sum + box.height + 26 * unit, 0);
  const numberAt = (floor: number) =>
    numberOn(floor - underHeight, width * (isAside && hasMore ? 0.54 : 1));
  // The number comes before the ones who swim: they leave when they would make it small.
  const isAlone =
    Boolean(photo) ||
    numberAt(overWaves).size > numberAt(overHeads).size * (isWide ? 2 : isAside ? 1.1 : 1.3);
  const heads = isAlone ? overWaves : overHeads;
  const over = numberAt(heads);
  // In a wide piece everyone swims on the right, so a short number can go down to the water.
  const low = isWide && !photo ? numberOn(back - 24 * unit, format.width * 0.41 - area.left) : over;
  const number = low.size > over.size ? low : over;

  const beside = isAside
    ? besideNumber(number)
    : under.map((block) => moved(block, { top: bottomOf(number.box) + 26 * unit }));
  function besideNumber({ box }: Words): Words[] {
    const column = {
      left: rightOf(box) + 44 * unit,
      top: box.top,
      width: right - rightOf(box) - 60 * unit,
      height: Math.min(bottomOf(box), heads) - box.top,
    };
    return stack(frame, column, [after], "middle");
  }

  const digit = textWidth("arvoBold", number.text.slice(-1)) * number.size;
  const large = number.box.height * (isWide ? 0.56 : shape === "tall" ? 0.9 : 0.68);
  const high = Math.min(large, number.box.top - 24 * unit);
  // She looks over the words when they leave her room, on her left or else over what follows the
  // number, and stands under them when they do not.
  const column = rightOf(number.box) + 44 * unit;
  const follows = Math.min(...beside.map(({ box }) => box.top), bottomOf(number.box));
  const places = [
    beforeIn(
      rightOf(number.box) - digit / 2 - high * 0.3 - area.left,
      number.box.top - 14 * unit - top,
    ),
    beforeIn(right - column - 16 * unit, follows - 36 * unit - top).map((block) =>
      moved(block, { left: column }),
    ),
  ];
  const besideHer = isWide
    ? places.find(([block]) => (block?.size ?? 0) >= (whole[0]?.size ?? 0) * 0.52)
    : undefined;
  const isBeside = besideHer !== undefined;
  const standing = Math.min(large, number.box.top - from - 14 * unit);
  const height = isBeside ? high : standing;
  const spare = isBeside || photo ? 0 : number.box.top - from - standing - 14 * unit;
  const before = (besideHer ?? whole).map((block) => moved(block, { top: block.box.top + spare }));
  const emilia = photo ? null : onDigit(input, number, { height, right });
  const said = [...before, number, ...beside, ...written];
  // The code takes the place of the shrimp at the end of the water.
  const swimmers = [
    ...(isAlone ? [] : ["octopus", "scallop", "crab"]),
    ...(photo || (isWide && scan) ? [] : ["shrimp"]),
  ];
  const water = sea(input, frame, { light, swimmers });
  const sky = { left: 0, top: 0, width: format.width, height: back };
  const taken = said.flatMap(rowsOf);
  const lit = isWide ? { ...number.box, height: number.box.height * 0.96 } : number.box;
  return {
    ...{ color: "navy", ground: "sky", frame },
    blocks: [
      ...(shore
        ? [
            stars(format, sky, [...taken, shore.tower.box, ...(emilia ? [emilia.box] : [])], unit),
            beam(frame, shore.lamp, lit),
            shore.tower,
            shore.glass,
            ...water,
          ]
        : [
            ...(photo
              ? [photoIn(input, photo, isWide ? besidePhoto : 0, isWide ? light : top - 44 * unit)]
              : []),
            ...water.filter(({ id }) => id === "wave-front"),
          ]),
      ...said,
      ...(scan ? [scan] : []),
      ...(emilia ? [emilia] : []),
    ],
    motion: motionOf(frame, shore, emilia),
  };
}

function photoIn(input: TemplateInput, photo: BrandAsset, left: number, height: number): Drawing {
  const box: Box = { left, top: 0, width: input.format.width - left, height };
  return picture(input, photo, { id: "photo", box }, "object-fit:cover;object-position:50% 55%");
}

/** The light comes round, the number is lit, and she lands on it. */
function motionOf(
  { unit }: Frame,
  shore: ReturnType<typeof coast> | null,
  emilia: Drawing | null,
): string {
  const water = drifts(["wave-back", "wave-middle", "wave-front"], 320 * unit);
  if (!shore || !emilia) return water;
  const { x, y } = shore.lamp;
  const bobs = "0%, 100% { transform: none; } 50% { transform: translateY(7%) rotate(-3deg); }";
  return [
    water,
    moves("beam", "sweeps", "from { transform: rotate(38deg); } to { transform: none; }", {
      ...{ at: 200, lasts: 1500, origin: `${x}px ${y}px` },
    }),
    moves(
      "count",
      "lights",
      `from { color: ${shade("seaFront")}; } to { color: ${shade("yellow")}; }`,
      {
        ...{ at: 1200, lasts: 500 },
      },
    ),
    arrives("emilia", `translateY(-${Math.round(bottomOf(emilia.box) + 40)}px)`, {
      ...{ at: 1700, lasts: 800 },
    }),
    ...["octopus", "scallop", "crab", "shrimp"].map((id, index) =>
      moves(id, "bobs", bobs, {
        at: 200 + index * 250,
        lasts: 1600,
        turns: 3,
        easing: "ease-in-out",
      }),
    ),
  ].join("\n      ");
}
