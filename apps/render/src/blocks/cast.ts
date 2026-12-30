import {
  EMILIA_PARTS,
  EMILIA_SPARK,
  EMILIA_STROKES,
  FRIEND_DRAWINGS,
  FRIEND_PARTS,
  SUITCASE_DRAWING,
} from "@hackos/shared/mascot-art";
import { shade } from "../brand/shades.js";
import type { TemplateInput } from "../templates/template.js";
import { flatMotionCss } from "./flat-emilia.js";
import { type Box, need } from "./poster.js";
import { type Drawing, picture, rightOf, type Words } from "./sheet.js";
import { textWidth } from "./text-fit.js";

/**
 * #1420: the characters of the scenes, in the two ways they are drawn: painted, with the files of
 * the brand, and flat, with the lines of the empty states filled in. A scene uses one of the two.
 */

/** Who they are does not depend on the colors of an edition: nobody has a blue crab. */
const PAINT = {
  shaded: "#d9deee",
  beak: "#e8912d",
  feet: "#f0b93a",
  grape: "#a9d36a",
  crab: ["#f58a8a", "#d95a5a"],
  scallop: ["#f7d9bb", "#eebf92"],
  shrimp: ["#ff8a66", "#e8583a"],
} as const;

export type Friend = keyof typeof FRIEND_DRAWINGS;

export type Contact = readonly [middle: number, reach: number];

/** A character in the units of its drawing. */
export interface Pose {
  /** What it takes, with its light edge. */
  view: Box;
  /** The vertical it stands on. */
  ground: number;
  /** What touches the ground, by its middle and half of its width: the whole view without it. */
  contacts?: readonly Contact[];
  /** What is drawn, over the shape that has the light edge when it has one. */
  art: string;
  outline?: string;
  /** What its light and its dark parts take. */
  tones: readonly string[];
  /** Its drawing in the library, when it has a gesture of its own. */
  gesture?: string;
}

/** A cup is gold whatever the colors of the edition. */
export const GOLD = "#f2c14e";

const LINE = 2.8;
/** The room that every `view` leaves for the light edge, in the units of the drawing. */
const ROOM = 3.2;

/** The light edge around every character of a piece, in its pixels whatever the size of each one. */
export const edgeOf = (unit: number) => 15 * unit;

const drawn = (
  { left, top, width, height }: Box,
  markup: string,
  [light, dark]: readonly string[],
) =>
  `<svg class="cast" viewBox="${left} ${top} ${width} ${height}" aria-hidden="true" style="--background:${light};--muted:${dark}">${markup}</svg>`;

const TAG = /<(\/?)(\w+)([^<>\w][^<>]*)?>/g;
const attribute = (attributes: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1];

/**
 * Everything a character is, in one light shape behind it. A line that is thicker, or drawn at
 * another scale such as the one of a hat, needs a stroke of its own for the edge to be even.
 */
export function silhouette(markup: string, edge: number): string {
  const paper = shade("paper");
  const open = [{ scale: 1, line: LINE, stroke: "currentColor", fill: "none" }];
  const shape = markup.replace(TAG, (tag, closes, name, inside = "") => {
    if (closes) {
      open.pop();
      return tag;
    }
    const ends = inside.endsWith("/") ? "/" : "";
    const all = ends ? inside.slice(0, -1) : inside;
    const outer = open.at(-1) ?? { scale: 1, line: LINE, stroke: "currentColor", fill: "none" };
    const scale = /scale\((-?[\d.]+)/.exec(attribute(all, "transform") ?? "")?.[1] ?? 1;
    const own = {
      scale: outer.scale * Math.abs(Number(scale)),
      line: Number(attribute(all, "stroke-width") ?? outer.line),
      stroke: attribute(all, "stroke") ?? outer.stroke,
      fill: attribute(all, "fill") ?? outer.fill,
    };
    if (!ends) open.push(own);
    const rest = all.replace(/\s(?:stroke|stroke-width|fill)="[^"]*"/g, "").trimEnd();
    if (name === "g" || name === "svg") return `<${name}${rest}${ends}>`;
    const line = own.stroke === "none" ? 0 : own.line;
    const width = (line + (2 * edge) / own.scale).toFixed(2);
    return `<${name}${rest} fill="${own.fill === "none" ? "none" : paper}" stroke="${paper}" stroke-width="${width}"${ends}>`;
  });
  return `<g class="edge">${shape}</g>`;
}

export const CAST_CSS = `.cast { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; color: ${shade("navy")};
        stroke: currentColor; stroke-width: ${LINE}; stroke-linecap: round; stroke-linejoin: round; }
      .cast .turn-firework, .cast .turn-firework-late, .cast .turn-confetti { display: none; }`;

/** The color of a thing in a drawing, by how its outline starts. */
export type Tint = readonly [outline: string, color: string];

export function tinted(markup: string, tints: readonly Tint[]): string {
  return tints.reduce((all, [outline, color]) => {
    const shapes = all.split(/(?=<)/);
    const isPainted = (shape: string) =>
      (shape.startsWith(`<path d="${outline}`) || shape.includes(` r="${outline}"`)) &&
      /var\(--(muted|background)\)/.test(shape);
    if (!shapes.some(isPainted)) throw new Error(`Nothing to paint starts with ${outline}`);
    return shapes
      .map((shape) =>
        isPainted(shape) ? shape.replace(/var\(--(muted|background)\)/, color) : shape,
      )
      .join("");
  }, markup);
}

/**
 * In the empty states the shade of a shape is the shape moved a little to one side. That is a style
 * in lines of one color; painted, it would be color out of its outline, so it stays inside.
 */
function shadedInside(markup: string, name: string): string {
  let clips = 0;
  const inside = (outline: string, move: string) => {
    clips += 1;
    const id = `${name}-shade-${clips}`;
    return `<clipPath id="${id}"><path d="${outline}"/></clipPath><g clip-path="url(#${id})"><path d="${outline}" transform="${move}" fill="var(--muted)" stroke="none"/></g>`;
  };
  return markup
    .replace(
      /<g transform="(translate\([^)]+\))"><path d="([^"]+)" fill="var\(--muted\)" stroke="none" ?\/><\/g>/g,
      (_whole, move: string, outline: string) => inside(outline, move),
    )
    .replace(
      /<path d="([^"]+)" transform="(translate\([^)]+\))" fill="var\(--muted\)" stroke="none" ?\/>/g,
      (_whole, outline: string, move: string) => inside(outline, move),
    );
}

/** Its shapes without the shades, which would make the edge thicker on one side. */
const withoutShades = (markup: string) =>
  markup
    .replace(/<clipPath.*?<\/clipPath>|<g clip-path=.*?<\/g>/g, "")
    .replace(
      /<g transform="translate\([^)]+\)"><path d="[^"]+" fill="[^"]+" stroke="none" ?\/><\/g>/g,
      "",
    )
    .replace(/<path d="[^"]+" transform="translate\([^)]+\)" fill="[^"]+" stroke="none" ?\/>/g, "");

const outlineOf = (part: string) => /<path d="([^"]+)"/.exec(part)?.[1] ?? "";
const BODY = outlineOf(EMILIA_PARTS.body);

interface Hat {
  x: number;
  y: number;
  tilt: number;
  size: number;
}

/**
 * The hat of everybody, resting on the head. Its outline goes last and as thick as the lines of who
 * wears it, over a band that ends where the cone does.
 */
function hatOf(id: string, { x, y, tilt, size }: Hat): string {
  const n = (value: number) => (value * size).toFixed(2);
  const cone = `M${n(-11)} 0L0 ${n(-23)}L${n(11)} 0Q0 ${n(5.5)} ${n(-11)} 0z`;
  const band = `M${n(-14)} ${n(-5.5)}Q0 ${n(1)} ${n(14)} ${n(-5.5)}`;
  return `<g transform="translate(${x} ${y}) rotate(${tilt})"><clipPath id="${id}-hat"><path d="${cone}"/></clipPath><path d="${cone}" fill="${shade("red")}" stroke="none"/><g clip-path="url(#${id}-hat)"><path d="${band}" stroke="${shade("yellow")}" stroke-width="${n(4.6)}"/></g><path d="${cone}"/><circle cy="${n(-24.5)}" r="${n(4.2)}" fill="${shade("yellow")}"/></g>`;
}
const EMILIA_HAT = hatOf("emilia", { x: 56.2, y: 2.7, tilt: 5, size: 0.74 });

const grapeAt = ([x, y]: readonly [x: number, y: number]) =>
  `<circle cx="${x}" cy="${y}" r="3.700" fill="${PAINT.grape}" stroke-width="2"/><path d="M${x - 1.6} ${y - 1.2}q.6-1 1.6-1" stroke="${shade("paper")}" stroke-width="1"/>`;

/** With the one in her beak, the twelve that are eaten in Spain with the bells of midnight. */
const GRAPES_IN_GLASS = [
  ...([
    [92.5, -2.5],
    [99.5, -2.5],
  ] as const),
  ...([
    [85.8, 4.5],
    [92.6, 3.5],
    [99.4, 3.5],
    [106.2, 4.5],
  ] as const),
  ...([
    [84.5, 11],
    [90.3, 10.4],
    [96, 10],
    [101.7, 10.4],
    [107.5, 11],
  ] as const),
];
const BOWL = "M80 14H112C112 26 105 32 96 32C87 32 80 26 80 14z";
const GLASS_STEM = "M96 31V46M87 48H105";
const GLASS_OF_GRAPES = [
  `<path d="${GLASS_STEM}" stroke-width="7.600"/><path d="${GLASS_STEM}" stroke="${shade("skyPlain")}" stroke-width="3"/>`,
  ...GRAPES_IN_GLASS.map(grapeAt),
  `<path d="${BOWL}" fill="${shade("skyPlain")}"/><path d="M86 19c1 4 3 6 5 7.500" stroke="${shade("paper")}" stroke-width="2.400"/><path d="${BOWL}" stroke="${shade("paper")}" stroke-width="1.600"/>`,
].join("");

/** Her parts are the same in every drawing, so painting each one paints all of them. */
const PAINTED: readonly (readonly [part: string, painted: string])[] = [
  [
    EMILIA_PARTS.body,
    `<path d="${BODY}" fill="${shade("paper")}" stroke="none"/><g fill="${PAINT.shaded}" stroke="none">${EMILIA_PARTS.shade}</g><path d="${BODY}"/>`,
  ],
  [EMILIA_PARTS.beak, EMILIA_PARTS.beak.replace("currentColor", PAINT.beak)],
  [EMILIA_PARTS.feet, `<g stroke="${PAINT.feet}">${EMILIA_PARTS.feet}</g>`],
  [
    EMILIA_PARTS.heldWing,
    EMILIA_PARTS.heldWing.replace(/^<g.*?<\/g>/, "").replace("var(--muted)", shade("paper")),
  ],
  [EMILIA_PARTS.hat, EMILIA_HAT],
  [EMILIA_PARTS.partyHat, EMILIA_HAT],
  [
    'M95 40v9M85 52h20" fill="none" />',
    `" fill="none"/><path d="M95 41V52M86 52h18" stroke-width="6.600"/><path d="M95 41V52M86 52h18" stroke="${GOLD}" stroke-width="2.200"/>`,
  ],
  [EMILIA_PARTS.grapeInBeak, grapeAt([54.5, 23])],
  [EMILIA_PARTS.glassOfGrapes, GLASS_OF_GRAPES],
];

const EMILIA_COLORS = [shade("paper"), PAINT.shaded];

/** With a light edge each stroke would be a loose white shape, so they take a color of the scene. */
const STROKES = new RegExp(
  `<g class="(?:${EMILIA_STROKES.join("|")})">(<path d="[^"]+"(?: stroke-width="[^"]+")? ?/>)</g>`,
  "g",
);

/**
 * Emilia in one of her drawings, painted, with a light edge that takes her out of the scene. What
 * she is in, such as a train, belongs to the scene and has no edge.
 */
export function emiliaAs(
  { brand }: Pick<TemplateInput, "brand">,
  name: string,
  {
    view,
    ground = 87,
    tints = [],
    without = [],
    hasEdge = true,
    contacts,
    strokes = "currentColor",
  }: {
    view: Box;
    ground?: number;
    tints?: readonly Tint[];
    /** What her drawing brings and the scene draws in its place. */
    without?: readonly string[];
    hasEdge?: boolean;
    contacts?: readonly Contact[];
    strokes?: string;
  },
): Pose {
  const whole = need(brand.library.flat, name, brand.library);
  const plain = [EMILIA_SPARK, ...without].reduce((all, part) => all.replaceAll(part, ""), whole);
  const colored = PAINTED.reduce((markup, [part, paint]) => markup.replaceAll(part, paint), plain);
  const painted = tinted(shadedInside(colored, name), tints).replace(STROKES, (group) =>
    group.replace("<path", `<path stroke="${strokes}"`),
  );
  return {
    ...{ view, ground, contacts, gesture: name, art: painted, tones: EMILIA_COLORS },
    // What clips the paper of the blower would cut its edge square.
    ...(hasEdge && {
      outline: withoutShades(colored.replace(STROKES, "")).replaceAll(
        'overflow="hidden"',
        'overflow="visible"',
      ),
    }),
  };
}

/** What each one takes and where its hat rests. */
const FRIENDS = {
  crab: {
    view: { left: -25, top: -41, width: 50, height: 45 },
    // On top of its eyes, which stand on the edge of its shell.
    hat: { x: 0, y: -26.9, tilt: 0, size: 0.68 },
  },
  scallop: {
    view: { left: -21, top: -36, width: 43, height: 41 },
    hat: { x: 0, y: -29.5, tilt: -6, size: 0.62 },
  },
  shrimp: {
    view: { left: -28, top: -50, width: 52, height: 54 },
    hat: { x: 0, y: -37.5, tilt: -4, size: 0.66 },
  },
} as const satisfies Record<Friend, { view: Box; hat: Hat }>;

const HELD_GRAPES = [-18.5, 18.5]
  .map((x) => `<circle cx="${x}" cy="-38.500" r="4" fill="${PAINT.grape}" stroke-width="2.600"/>`)
  .join("");

export function friendAs(
  name: Friend,
  { hat = false, grapes = false }: { hat?: boolean; grapes?: boolean } = {},
): Pose {
  const { view, hat: place } = FRIENDS[name];
  const drawing = hat
    ? FRIEND_DRAWINGS[name].replace(FRIEND_PARTS.shrimpCap, "")
    : FRIEND_DRAWINGS[name];
  const worn = hat ? hatOf(name, place) : "";
  const more = `${worn}${grapes ? HELD_GRAPES : ""}`;
  const hatTop = place.y - 28.7 * place.size - LINE / 2 - ROOM;
  const rise = Math.max(hat ? view.top - hatTop : 0, grapes ? 6 : 0);
  return {
    view: { ...view, top: view.top - rise, height: view.height + rise },
    ...{ ground: 0, art: `${shadedInside(drawing, name)}${more}`, tones: PAINT[name] },
    outline: withoutShades(`${drawing}${more}`),
  };
}

/** The luggage of who leaves. */
export function suitcase(): Pose {
  const sized = (markup: string) => `<g transform="translate(0 17.4) scale(0.8)">${markup}</g>`;
  return {
    view: { left: -16, top: 53, width: 31, height: 38 },
    ground: 87,
    art: sized(shadedInside(SUITCASE_DRAWING, "suitcase")),
    outline: sized(withoutShades(SUITCASE_DRAWING)),
    tones: [shade("paper"), shade("skyPlain")],
  };
}

/** Someone in the audience, seen from the stage: only a shape against the light. */
export function silhouetteOf(name: Friend): Pose {
  const { view } = FRIENDS[name];
  return {
    ...{ view, ground: 0 },
    ...{ art: FRIEND_DRAWINGS[name], tones: ["currentColor", "currentColor"] },
  };
}

export interface Spot {
  /** The middle of the character. */
  x: number;
  /** What it stands on. */
  ground: number;
  /** Pixels for each unit of its drawing. */
  scale: number;
  /** Pixels of its light edge. */
  edge: number;
}

export function flatAt(
  id: string,
  { view, ground, art, outline, tones, contacts }: Pose,
  { x, ground: floor, scale, edge }: Spot,
  more: Partial<Drawing> = {},
): Drawing {
  const units = edge / scale;
  const room = outline ? Math.max(0, units - ROOM) : 0;
  const shown = {
    left: view.left - room,
    top: view.top - room,
    width: view.width + room * 2,
    height: view.height + room * 2,
  };
  const middle = view.left + view.width / 2;
  const box = {
    left: x + (shown.left - middle) * scale,
    top: floor + (shown.top - ground) * scale,
    width: shown.width * scale,
    height: shown.height * scale,
  };
  const stands = (contacts ?? [[middle, view.width * 0.42] as const]).map(([at, reach]) => ({
    ...{ x: x + (at - middle) * scale, y: floor, reach: reach * scale },
  }));
  const html = drawn(shown, `${outline ? silhouette(outline, units) : ""}${art}`, tones);
  return { ...{ kind: "drawing", role: "art", family: "flat", id, box, html, stands }, ...more };
}

/** Characters side by side, as large as `scale` lets them and the room holds. */
export function rowOf(
  cast: readonly (readonly [id: string, pose: Pose])[],
  { left, width, ground, scale, edge }: Omit<Spot, "x"> & { left: number; width: number },
): Drawing[] {
  const total = cast.reduce((sum, [, { view }]) => sum + view.width, 0);
  // Close to each other their edges overlap: they are together, not in a row of stickers.
  const size = Math.min(scale, width / (total * 0.88));
  const spare = width - total * size;
  const gap =
    spare < 0 ? spare / (cast.length - 1) : Math.min(spare / (cast.length + 1), 10 * size);
  let x = left + (width - total * size - gap * (cast.length - 1)) / 2;
  return cast.map(([id, pose]) => {
    const taken = pose.view.width * size;
    const place = flatAt(id, pose, { x: x + taken / 2, ground, scale: size, edge });
    x += taken + gap;
    return place;
  });
}

/** Her gesture in the app, with what else a flat scene needs. */
export const flatSceneCss = (
  { brand }: Pick<TemplateInput, "brand">,
  id: string,
  { gesture }: Pose,
  start: number,
) =>
  [
    CAST_CSS,
    ...(gesture ? [flatMotionCss(brand.library, [{ id, name: gesture, start }])] : []),
  ].join("\n      ");

/** Of her painted drawing: where her feet are across it, and how far they sink into what is under. */
const FEET = { middle: 0.4, sink: 0.035 };

export function paintedAt(
  input: Pick<TemplateInput, "brand">,
  id: string,
  [group, name]: readonly ["characters" | "illustrations", string],
  { x, ground, height }: { x: number; ground: number; height: number },
  { tilt = 0, flip = false, ...more }: Partial<Drawing> & { tilt?: number; flip?: boolean } = {},
): Drawing {
  const { library } = input.brand;
  const art = need(library[group], name, library);
  const width = (height * art.width) / art.height;
  // Her breast and her tail reach out of her feet to a different length.
  const middle = name === "emilia" ? x + (FEET.middle - 0.5) * width : x;
  const turn = [...(tilt ? [`rotate(${tilt}deg)`] : []), ...(flip ? ["scaleX(-1)"] : [])];
  return picture(
    input,
    art,
    {
      ...{ id, box: { left: x - width / 2, top: ground - height, width, height } },
      ...{ stands: [{ x: middle, y: ground, reach: width * 0.42 }], ...more },
    },
    `object-fit:contain${turn.length > 0 ? `;transform:${turn.join(" ")}` : ""}`,
  );
}

/** Emilia on the last digit, whatever its width. */
export function onDigit(
  input: Pick<TemplateInput, "brand">,
  number: Words,
  { height, right }: { height: number; right: number },
): Drawing {
  const { library } = input.brand;
  const { width: wide, height: high } = need(library.characters, "emilia", library);
  const width = (height * wide) / high;
  const digit = textWidth("arvoBold", number.text.slice(-1)) * number.size;
  const middle = rightOf(number.box) - digit / 2 - width * (FEET.middle - 0.5);
  const ground = number.box.top + height * FEET.sink;
  const x = Math.min(middle, right - width / 2);
  return paintedAt(
    input,
    "emilia",
    ["characters", "emilia"],
    { x, ground, height },
    { touches: [number.id] },
  );
}
