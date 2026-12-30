import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  emiliaAs,
  type Friend,
  flatAt,
  flatSceneCss,
  friendAs,
  GRAPES,
  rowOf,
  type Tint,
} from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import {
  CLOCK,
  CLOCK_FACE,
  celebration,
  fallen,
  GALLERY_RATIO,
  gallery,
  groundOf,
  pavement,
  random,
  shadows,
  stars,
  wave,
} from "../blocks/setting.js";
import {
  type Color,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  moves,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  setting,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a greeting for a date or a moment of the edition, with everyone in it. */
export const greetingTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.greeting,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { headline: "¡Feliz 2027!", drawing: "newYear" },
  compose: (input) => sheetDocument(input, greetingSheet(input), CLOCK_CSS),
};

export type GreetingDrawing = (typeof CAMPAIGN_TEMPLATES.greeting.fieldValues.drawing)[number];

interface Place {
  frame: Frame;
  /** Where the ground starts, which everyone stands a little lower on. */
  floor: number;
  stand: number;
  /** What the words and the characters take. */
  taken: readonly Box[];
  /** The end of the words. */
  end: number;
}

interface Scene {
  color: Color;
  ground: Color;
  /** What her drawing takes, in its units, and where it stands. */
  view: Box;
  stands?: number;
  tints?: readonly Tint[];
  /** How much of her drawing, from the left, is in the air, with room for the others under it. */
  under?: number;
  hats?: boolean;
  friends: readonly Friend[];
  /** The edge of the pavement, where the wall behind does not already end it. */
  border?: string;
  behind: (input: TemplateInput, place: Place) => Drawing[];
  /** What is nearer than everyone, such as the water they swim in. */
  swim?: boolean;
  front?: (input: TemplateInput, place: Place) => Drawing[];
}

const SOLO: Box = { left: 38, top: -2, width: 92, height: 91 };

/** One house along the street, as high as the words leave. */
function street(
  input: TemplateInput,
  { frame, floor, end }: Place,
  look: Parameters<typeof gallery>[4],
): Drawing {
  const { width } = frame.format;
  const high = { wide: 300, square: 330, post: 460, tall: 580 }[frame.shape] * frame.unit;
  const top = Math.max(floor - high, Math.min(end + 40 * frame.unit, floor - 200 * frame.unit));
  return gallery(input, "house", { left: -10, top, width: width + 20 }, floor, {
    ...look,
    // A wide piece ends the house before its windows can be told.
    lit: frame.shape === "wide" ? [] : [0],
  });
}

function pennants({ frame }: Place): Drawing {
  const { format, unit, area } = frame;
  const drop = Math.min(area.top * 0.72, 90 * unit);
  const count = Math.round(format.width / (88 * unit));
  const each = format.width / count;
  const colors = [shade("yellow"), shade("skyPlain"), shade("paper")];
  const flags = Array.from({ length: count }, (_, index) => {
    const x = index * each;
    const y = drop * 0.12 + Math.sin((Math.PI * (index + 0.5)) / count) * drop * 0.16;
    return `<path d="M${x + each * 0.16} ${y}H${x + each * 0.84}L${x + each / 2} ${y + drop * 0.7}z" fill="${colors[index % 3]}"/>`;
  });
  const rope = `<path d="M0 ${drop * 0.12}Q${format.width / 2} ${drop * 0.44} ${format.width} ${drop * 0.12}" stroke="${shade("navy")}" stroke-width="${5 * unit}"/>`;
  return setting("pennants", format, `${flags.join("")}${rope}`);
}

/** The sea wall of the promenade, with the bay behind it. */
function promenade({ frame, floor }: Place): Drawing[] {
  const { format, unit } = frame;
  const wall = 96 * unit;
  const posts = Array.from({ length: Math.ceil(format.width / (120 * unit)) + 1 }, (_, index) => {
    const x = index * 120 * unit;
    return `<path d="M${x} ${floor - wall}V${floor}" stroke-width="${18 * unit}"/>`;
  });
  const rail = `<path d="M0 ${floor - wall}H${format.width}" stroke-width="${22 * unit}"/><path d="M0 ${floor - wall * 0.45}H${format.width}" stroke-width="${8 * unit}"/>`;
  return [
    wave("bay", format, {
      ...{ top: floor - 210 * unit, length: 170 * unit, rise: 20 * unit },
      color: shade("seaMiddle"),
    }),
    setting(
      "wall",
      format,
      `<g stroke="${shade("navy")}" stroke-linecap="butt">${posts.join("")}${rail}</g>`,
    ),
  ];
}

const sunset = ({ frame, floor }: Place): Drawing[] => {
  const { format, unit } = frame;
  const radius = (frame.shape === "wide" ? 330 : 380) * unit;
  const x = format.width * (frame.shape === "wide" ? 0.7 : 0.56);
  return [
    setting(
      "sun",
      format,
      `<circle cx="${x}" cy="${floor}" r="${radius}" fill="${shade("paper")}"/>`,
    ),
  ];
};

const SCENES: Record<GreetingDrawing, Scene> = {
  newYear: {
    ...{ color: "night", ground: "navy", hats: true, friends: ["shrimp", "scallop", "crab"] },
    border: shade("nightFront"),
    view: { left: 38, top: -26, width: 80, height: 115 },
    tints: [GRAPES, ["M80 14H112", shade("skyPlain")]],
    behind: (input, place) => {
      const { frame, taken } = place;
      const house = street(input, place, {
        ...{ front: shade("nightFront"), wall: shade("nightWall"), line: shade("navy") },
      });
      const sky = { left: 0, top: 0, width: frame.format.width, height: house.box.top };
      const hasClock = yearWithClock(input.fields.headline ?? "") !== null;
      return [
        celebration(frame.format, sky, taken, frame.unit),
        house,
        ...(hasClock ? [] : [clockOn(frame, house.box)]),
      ];
    },
    front: (_input, { frame, floor, taken }) => [fallen(frame, floor, [...taken, frame.logo])],
  },
  party: {
    ...{ color: "red", ground: "navy", hats: true, friends: ["crab", "shrimp", "scallop"] },
    view: { left: -3, top: -21, width: 115, height: 112 },
    stands: 89,
    under: 56,
    tints: [
      ["M45 6.500C51-1", shade("yellow")],
      ["M0-5H60V5H0z", shade("yellow")],
      ["M0 0A10 10", shade("skyPlain")],
      ["M2-2L-9-3.500", shade("skyPlain")],
    ],
    behind: (_input, place) => [pennants(place)],
  },
  gift: {
    ...{ color: "red", ground: "navy", friends: ["scallop", "crab"] },
    view: { left: -8, top: -2, width: 125, height: 93 },
    tints: [
      ["M9 58h34", shade("skyPlain")],
      ["M8 46h36", shade("skyPlain")],
      ["M26 45C19", shade("yellow")],
    ],
    behind: (input, place) => [
      street(input, place, { front: shade("redFold"), wall: shade("redPost") }),
    ],
  },
  favourite: {
    ...{ color: "night", ground: "navy", friends: ["scallop", "crab", "shrimp"] },
    view: SOLO,
    tints: [["M97 3L102.600", shade("yellow")]],
    behind: (_input, { frame, floor, taken }) => {
      const { format, unit } = frame;
      const sky = { left: 0, top: 0, width: format.width, height: floor };
      const hill = `<path d="M0 ${floor}V${floor - 60 * unit}Q${format.width * 0.6} ${floor - 230 * unit} ${format.width} ${floor - 90 * unit}V${floor}z" fill="${shade("nightFront")}"/>`;
      return [stars(format, sky, taken, unit), setting("hill", format, hill)];
    },
  },
  hello: {
    ...{ color: "sky", ground: "navy", friends: ["crab", "scallop", "shrimp"] },
    view: SOLO,
    behind: (_input, place) => promenade(place),
  },
  goodbye: {
    ...{ color: "yellow", ground: "navy", friends: ["scallop", "crab"] },
    view: { left: -9, top: -6, width: 140, height: 98 },
    stands: 90,
    tints: [
      ["M88-8L136 7", shade("red")],
      ["M42 70V-2", shade("red")],
      ["M45 70V1", shade("red")],
      ["M14 25C9", shade("red")],
      ["M-12 57h22", shade("skyPlain")],
    ],
    behind: (_input, place) => sunset(place),
  },
  ship: {
    ...{ color: "sky", ground: "navy", friends: ["shrimp", "scallop"], swim: true },
    view: { left: -6, top: -10, width: 139, height: 104 },
    stands: 88,
    tints: [
      ["M8 48C15", shade("red")],
      ["M-4 78q7", shade("seaMiddle")],
    ],
    behind: (_input, { frame, floor }) => [
      wave("sea-back", frame.format, {
        ...{ top: floor - 74 * frame.unit, length: 190 * frame.unit, rise: 24 * frame.unit },
        color: shade("seaMiddle"),
      }),
    ],
    front: (_input, { frame, floor }) => [
      wave("sea-front", frame.format, {
        ...{ top: floor - 22 * frame.unit, length: 160 * frame.unit, rise: 24 * frame.unit },
        color: shade("navy"),
      }),
    ],
  },
};

/** A character that no font has: the clock is drawn for it. */
const DIAL = "\ue000";

/**
 * The headline with the clock for the first 0 of its year, or null when it has none. A year that
 * ends it goes on its own, larger.
 */
export function yearWithClock(headline: string): { headline: string; year?: string } | null {
  const year = /(?<!\d)[1-9]\d{3}(?!\d)/.exec(headline);
  const zero = year?.[0].indexOf("0") ?? -1;
  if (!year || zero < 0) return null;
  const at = year.index + zero;
  const whole = `${headline.slice(0, at)}${DIAL}${headline.slice(at + 1)}`;
  const before = headline.slice(0, year.index).trim();
  const isLast = /^\P{L}*$/u.test(headline.slice(year.index + 4));
  return before && isLast
    ? { headline: before, year: whole.slice(year.index) }
    : { headline: whole };
}

const CLOCK_CSS = `.clock { display: inline-block; position: relative; width: 1em; height: 0.74em; }
      .dial { position: absolute; left: 0.07em; top: -0.05em; width: 0.84em; height: 0.84em; overflow: visible; }
      .minutes { animation: strikes 1900ms cubic-bezier(0.5, 0, 0.2, 1) 300ms both; }
      .hours { animation: nears 1900ms cubic-bezier(0.5, 0, 0.2, 1) 300ms both; }
      @keyframes strikes { from { transform: rotate(-330deg); } to { transform: none; } }
      @keyframes nears { from { transform: rotate(-28deg); } to { transform: none; } }
      .burst { animation: bursts 700ms cubic-bezier(0.2, 0, 0, 1) calc(2200ms + var(--burst) * 260ms) both; }
      @keyframes bursts { from { opacity: 0; transform: scale(0.1); } 40% { opacity: 1; } to { opacity: 1; transform: none; } }
      .papers { animation: papers 1900ms cubic-bezier(0.2, 0.4, 0.3, 1) 2200ms both; }
      @keyframes papers { from { opacity: 0; transform: translateY(-260px); } 30% { opacity: 1; } to { opacity: 1; transform: none; } }`;

/** On the building, between its first two windows, when no year has a place for it. */
function clockOn({ format }: Frame, house: Box): Drawing {
  const whole = house.width * GALLERY_RATIO;
  const size = whole * 0.33;
  const x = house.left + house.width * 0.233 - size / 2;
  const y = house.top + whole * 0.05;
  return setting(
    "clock",
    format,
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-118 -118 236 236">${CLOCK_FACE}</svg>`,
  );
}

/** The size of the year, which is as wide as its place. */
const YEAR = { wide: 262, square: 250, post: 305, tall: 236 } as const;
/** The most that the scene takes of the height, in units. */
const HIGHEST = { wide: 660, square: 460, post: 600, tall: 760 } as const;

export function greetingSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { area, format, shape, unit } = frame;
  const { width } = format;
  const isWide = shape === "wide";
  const name = (fields.drawing || "newYear") as GreetingDrawing;
  const scene = SCENES[name];
  const { view, stands, tints, ground, friends, hats = false, under = 0, swim = false } = scene;
  const { line: floor, stand } = groundOf(frame);
  const withClock = name === "newYear" ? yearWithClock(fields.headline ?? "") : null;
  const glyphs = { [DIAL]: `<span class="clock">${CLOCK}</span>` };
  const isBroad = view.width / view.height > 1.1;
  const share = under > 0 ? 0.66 : isBroad ? 0.62 : 0.54;

  const lowest = isWide ? 250 * unit : HIGHEST[shape] * unit * (isBroad ? 0.86 : 1);
  const words = stack(
    frame,
    {
      ...area,
      width: area.width * (isWide ? 0.56 : 1),
      height: Math.max(floor - lowest - area.top, (floor - area.top) * 0.44),
    },
    [
      { id: "edition", text: fields.edition, face: "text", max: 38, lines: 1 },
      {
        ...{
          id: "headline",
          text: withClock?.headline ?? fields.headline,
          lines: 4,
          grows: true,
          gap: 32,
        },
        ...{ max: withClock?.year ? 232 : 270, glyphs },
      },
      { id: "year", text: withClock?.year, max: YEAR[shape], lines: 1, gap: 50, glyphs },
      { id: "lead", text: fields.lead, face: "text", max: 48, lines: 4, gap: 40 },
    ],
    "middle",
  );
  const end = endOf(words, area.top);

  const pose = emiliaAs(input, name, { view, tints, ...(stands && { ground: stands }) });
  const right = width - 30 * unit;
  // Beside the logo there is room for the others too.
  const from = Math.max(
    ...words.map(({ box }) => rightOf(box) + 40 * unit),
    rightOf(frame.logo) + (isBroad && under === 0 ? 300 : 0) * unit,
  );
  const feet = swim ? floor : stand;
  const rise = isWide ? feet - 60 * unit : feet - end - 26 * unit;
  const scale = Math.min(
    rise / (pose.ground - view.top),
    (HIGHEST[shape] * unit) / (pose.ground - view.top),
    isWide ? (right - from) / view.width : (width * share) / view.width,
  );
  const emilia = flatAt("emilia", pose, {
    x: right - (view.width * scale) / 2,
    ground: feet,
    scale,
  });
  const start = isWide ? rightOf(frame.logo) + 24 * unit : 30 * unit;
  const cast = friends.map(
    (friend) =>
      [
        friend,
        friendAs(friend, { hat: hats, grapes: name === "newYear" && friend === "crab" }),
      ] as const,
  );
  const row = rowOf(cast, {
    left: start,
    width:
      emilia.box.left +
      (under || view.width * (shape === "tall" && !isBroad ? 0.36 : 0.08)) * scale -
      start,
    ground: swim ? floor - 8 * unit : stand,
    scale: Math.min(
      scale * (under > 0 ? 0.74 : 0.98),
      isWide ? (stand - end - 16 * unit) / 62 : Number.POSITIVE_INFINITY,
    ),
  });
  const taken = [...words.flatMap(rowsOf), emilia.box, ...row.map(({ box }) => box)];
  const place = { frame, floor, stand, taken, end };
  const next = random(7);
  return {
    color: scene.color,
    ground,
    frame,
    blocks: [
      ...scene.behind(input, place),
      ...(swim
        ? []
        : [
            pavement(frame, floor, shade("navy"), scene.border),
            shadows(frame, [emilia, ...row], 0.6),
          ]),
      emilia,
      ...row,
      ...(scene.front?.(input, place) ?? []),
      ...words,
    ],
    motion: [
      flatSceneCss(input, "emilia", pose, name === "newYear" ? 2.2 : 0.8),
      ...row.map(({ id }) =>
        moves(id, "hops", "0%, 100% { transform: none; } 40% { transform: translateY(-9%); }", {
          at: (name === "newYear" ? 2300 : 700) + Math.round(next() * 500),
          ...{ lasts: 620, turns: 3 },
        }),
      ),
    ].join("\n      "),
  };
}
