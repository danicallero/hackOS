import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import { type Box, need } from "../blocks/poster.js";
import { along, placeFor } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  moves,
  picture,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  setting,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a meal. Its dishes are on a long table and everyone is behind it, waiting to start. */
export const mealTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.meal,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¡A comer!",
    time: "14:00",
    day: "Sábado 27",
    place: "Cafetería",
    dish1: "Hamburguesa",
    dish1Drawing: "burger",
    dish2: "Tortilla",
    dish2Drawing: "tortilla",
  },
  compose: (input) => sheetDocument(input, mealSheet(input)),
};

/** How high over the table the tallest friend and Emilia are, and the height of a dish. */
const HIGH = {
  wide: { friends: 250, emilia: 500, dish: 146, from: 0.47 },
  square: { friends: 204, emilia: 400, dish: 120, from: 0 },
  post: { friends: 268, emilia: 500, dish: 146, from: 0 },
  tall: { friends: 272, emilia: 600, dish: 160, from: 0 },
} as const;

/** Each one behind the table: across what the scene takes, its height and how much it hides. */
const GUESTS = [
  ["octopus", "octopus", 0.158, 1.16, 0.16],
  ["scallop", "scallop", 0.37, 0.92, 0.04],
  ["crab", "crabLaptop", 0.6, 1.16, 0.03],
] as const;
/** Between the guests, so no dish hides a face. */
const PLACES: Record<number, readonly number[]> = {
  1: [0.485],
  2: [0.26, 0.5],
  3: [0.26, 0.49, 0.725],
};
/** What a dish is drawn as when nobody has chosen it: an empty table says there is nothing to eat. */
const NAMED: readonly (readonly [RegExp, string])[] = [
  [/burg/i, "burger"],
  [/tortilla/i, "tortilla"],
  [/churro/i, "churros"],
];
const drawingOf = (fields: TemplateInput["fields"], slot: number) =>
  fields[`dish${slot}Drawing`] ||
  NAMED.find(([name]) => name.test(fields[`dish${slot}`] ?? ""))?.[1];

/** A burger is as tall as a plate is wide. */
const SHARE: Record<string, number> = { burger: 1, churros: 1.02, tortilla: 0.84 };

/** The streetlight: its arms, which go over the heads, and its post, which goes behind the guests. */
const LIGHT = [
  { left: 0, top: 0, width: 1, height: 0.27 },
  { left: 0.27, top: 0.27, width: 0.14, height: 0.1 },
];

/** The head and neck of Emilia, much narrower than the rest of her. */
const partsOf = ({ left, top, width, height }: Box): Box[] => [
  { left: left + width * 0.28, top, width: width * 0.52, height: height * 0.5 },
  { left, top: top + height * 0.5, width, height: height * 0.5 },
];

/** On the terrace, behind the table, in the widest gap over the guests. */
function streetlight(
  input: TemplateInput,
  { unit }: Frame,
  ground: number,
  { from, to, taken }: { from: number; to: number; taken: readonly Box[] },
): Drawing | null {
  const { library } = input.brand;
  const art = need(library.illustrations, "streetlight", library);
  const box = placeFor(art.width / art.height, {
    ...{ most: 600 * unit, least: 250 * unit, clear: 26 * unit, taken, solid: LIGHT },
    places: ({ width, height }) =>
      along(to - width, from).map((left) => ({ left, top: ground - height })),
  });
  return box && picture(input, art, { id: "streetlight", box, solid: LIGHT });
}

/** The cloth: its checkered border on the top of the table, and the rest hanging down to the edge. */
function table({ format, unit }: Frame, top: number): Drawing {
  const side = 36 * unit;
  const columns = Math.ceil(format.width / side);
  const squares = [0, 1].flatMap((row) =>
    Array.from({ length: columns }, (_, column) =>
      (row + column) % 2 === 0
        ? `<rect x="${column * side}" y="${top + row * side}" width="${side}" height="${side}" fill="${shade("red")}"/>`
        : "",
    ),
  );
  const { width, height } = format;
  const hem = top + 2 * side;
  return setting(
    "table",
    format,
    `<rect y="${top}" width="${width}" height="${2 * side}" fill="${shade("paper")}"/>${squares.join("")}<rect y="${hem}" width="${width}" height="${height - hem}" fill="${shade("red")}"/><path d="M0 ${top}H${width}" stroke="${shade("ink")}" stroke-width="${4 * unit}"/>`,
  );
}

export function mealSheet(input: TemplateInput): Sheet {
  const { fields, format, brand } = input;
  const frame = frameOf(input);
  const { area, shape, unit, logo } = frame;
  const isWide = shape === "wide";
  const high = HIGH[shape];
  const details = besideLogo(frame, [
    { id: "edition", text: fields.edition, face: "text", max: 32, lines: 1, color: "paper" },
  ]);
  const top =
    Math.min(logo.top, ...details.map(({ box }) => box.top)) - (isWide ? 104 : 124) * unit;
  const slots = [1, 2, 3];
  const drawn = [...new Set(slots.flatMap((slot) => drawingOf(fields, slot) || []))];

  /** The table hides the rest of whoever is behind it. */
  const over = (sunk: number) => ({ solid: [{ left: 0, top: 0, width: 1, height: 1 - sunk }] });
  const left = high.from * format.width;
  const across = (share: number) => left + share * (format.width - left);
  const guests = GUESTS.map(([id, slot, x, height, sunk]) =>
    paintedAt(
      input,
      id,
      ["characters", slot],
      {
        ...{ x: across(x), height: high.friends * height * unit },
        ground: top + high.friends * height * sunk * unit,
      },
      over(sunk),
    ),
  );
  const { emilia: art } = brand.library.characters;
  const tall = high.emilia * 1.36 * unit;
  const reach = art ? (tall * art.width) / art.height / 2 : 0;
  const emilia = paintedAt(
    input,
    "emilia",
    ["characters", "emilia"],
    {
      ...{ x: Math.min(across(0.845), format.width - reach - 6 * unit), height: tall },
      ground: top + high.emilia * 0.36 * unit,
    },
    over(0.36 / 1.36),
  );
  const dishes = drawn.map((name, index) => {
    const art = need(brand.library.illustrations, name, brand.library);
    const height = high.dish * (SHARE[name] ?? 1) * unit;
    const width = (height * art.width) / art.height;
    const limit = (format.width - left) * 0.23;
    const fits = Math.min(1, limit / width);
    const x = across(PLACES[drawn.length]?.[index] ?? 0.5);
    const box = {
      left: x - (width * fits) / 2,
      top: top + 64 * unit - height * fits,
      width: width * fits,
      height: height * fits,
    };
    return picture(input, art, { id: `dish-${index}`, box });
  });

  const what: StackItem = {
    id: "headline",
    text: fields.headline,
    max: 220,
    lines: 3,
    grows: true,
  };
  const rest: StackItem[] = [
    { id: "time", text: fields.time, max: 130, lines: 2, color: "red", gap: 48 },
    { id: "day", text: fields.day, max: 46, lines: 1, gap: 28 },
    { id: "place", text: fields.place, max: 46, lines: 3, gap: 14 },
    ...slots.map(
      (slot, index): StackItem => ({
        ...{ id: `dish${slot}`, text: fields[`dish${slot}`], face: "text" },
        ...{ max: 36, lines: 2, gap: index === 0 ? 34 : 12 },
      }),
    ),
  ];
  const heads = Math.min(...guests.map(({ box }) => box.top)) - 26 * unit;
  const words = isWide
    ? stack(
        frame,
        { ...area, width: left - area.left - 20 * unit, height: top - area.top - 40 * unit },
        [what, ...rest],
        "middle",
      )
    : overTable();
  /** The headline is over Emilia and the rest beside her. */
  function overTable() {
    const title = stack(frame, { ...area, height: emilia.box.top - area.top - 24 * unit }, [what]);
    const start = endOf(title, area.top) + 46 * unit;
    const beside = { ...area, top: start, width: emilia.box.left - area.left - 30 * unit };
    return [...title, ...stack(frame, { ...beside, height: heads - start }, rest)];
  }

  const lamp = streetlight(input, frame, top + 10 * unit, {
    ...{ from: 20 * unit, to: format.width - 20 * unit },
    taken: [...words.flatMap(rowsOf), ...guests.map(({ box }) => box), ...partsOf(emilia.box)],
  });
  return {
    ...{ color: "paper", ground: "red", frame },
    blocks: [
      ...(lamp ? [lamp] : []),
      emilia,
      ...guests,
      table(frame, top),
      ...dishes,
      ...words,
      ...details,
    ],
    motion: [
      ...dishes.map(({ id, box }, index) =>
        arrives(id, `translateY(-${Math.round(box.top + box.height)}px)`, {
          ...{ at: 300 + index * 350, lasts: 700 },
        }),
      ),
      ...[...guests, emilia].map(({ id }, index) =>
        moves(id, "peeks", "0%, 100% { transform: none; } 45% { transform: translateY(-2.5%); }", {
          ...{ at: 1500 + index * 160, lasts: 700, turns: 3, easing: "ease-in-out" },
        }),
      ),
    ].join("\n      "),
  };
}
