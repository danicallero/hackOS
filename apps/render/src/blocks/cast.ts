import { EMILIA_PARTS, EMILIA_SPARK, FRIEND_DRAWINGS } from "@hackos/shared/mascot-art";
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

/** A character in the units of its drawing. */
export interface Pose {
  /** What it takes, with its light edge. */
  view: Box;
  /** The vertical it stands on. */
  ground: number;
  html: string;
  /** Its drawing in the library, when it has a gesture of its own. */
  gesture?: string;
}

/** A cup is gold whatever the colors of the edition. */
export const GOLD = "#f2c14e";

const LINE = 2.8;
const EDGE = 3.2;

const drawn = (
  { left, top, width, height }: Box,
  markup: string,
  [light, dark]: readonly string[],
) =>
  `<svg class="cast" viewBox="${left} ${top} ${width} ${height}" aria-hidden="true" style="--background:${light};--muted:${dark}">${markup}</svg>`;

export const CAST_CSS = `.cast { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; color: ${shade("navy")};
        stroke: currentColor; stroke-width: ${LINE}; stroke-linecap: round; stroke-linejoin: round; }
      .cast .edge * { fill: ${shade("paper")}; stroke: ${shade("paper")}; stroke-width: ${LINE + EDGE * 2}; }
      .cast .turn-firework, .cast .turn-firework-late, .cast .turn-confetti { display: none; }`;

/** The color of a thing in a drawing, by how its outline starts. */
export type Tint = readonly [outline: string, color: string];
export const GRAPES: Tint = ["3.700", PAINT.grape];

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
    .replace(
      /<g transform="translate\([^)]+\)"><path d="[^"]+" fill="[^"]+" stroke="none" ?\/><\/g>/g,
      "",
    )
    .replace(/<path d="[^"]+" transform="translate\([^)]+\)" fill="[^"]+" stroke="none" ?\/>/g, "");

const outlineOf = (part: string) => /<path d="([^"]+)"/.exec(part)?.[1] ?? "";
const BODY = outlineOf(EMILIA_PARTS.body);

const hatOf = (cone: string, band: string, ball: string, scale: number) =>
  `<path d="${cone}" fill="${shade("red")}"/><path d="${band}" stroke="${shade("yellow")}" stroke-width="${3.6 * scale}"/>${ball.replace("/>", ` fill="${shade("yellow")}" stroke-width="${2.2 * scale}"/>`)}`;
const EMILIA_HAT = hatOf(
  outlineOf(EMILIA_PARTS.hat),
  "M52.500-2.500c5-1.200 11 .6 15.600 4",
  `<circle cx="62" cy="-18.500" r="4"/>`,
  1,
);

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
  [
    'M95 40v9M85 52h20" fill="none" />',
    `" fill="none"/><path d="M95 41V52M86 52h18" stroke-width="6.600"/><path d="M95 41V52M86 52h18" stroke="${GOLD}" stroke-width="2.200"/>`,
  ],
  [
    EMILIA_PARTS.glassFoot,
    `<path d="M96 31V46M88 47.500H104" stroke-width="6.600"/><path d="M96 31V46M88 47.500H104" stroke="${shade("skyPlain")}" stroke-width="2.200"/>`,
  ],
];

const EMILIA_COLORS = [shade("paper"), PAINT.shaded];

/** Emilia in one of her drawings, painted, with a light edge that takes her out of the scene. */
export function emiliaAs(
  { brand }: Pick<TemplateInput, "brand">,
  name: string,
  { view, ground = 87, tints = [] }: { view: Box; ground?: number; tints?: readonly Tint[] },
): Pose {
  const plain = need(brand.library.flat, name, brand.library).replaceAll(EMILIA_SPARK, "");
  const edge = withoutShades(plain)
    .replaceAll(EMILIA_PARTS.feet, "")
    .replace(EMILIA_PARTS.hat, EMILIA_HAT);
  const colored = PAINTED.reduce((markup, [part, paint]) => markup.replaceAll(part, paint), plain);
  const painted = tinted(shadedInside(colored, name), tints);
  const markup = `<g class="edge">${edge}</g>${painted}`;
  return { view, ground, gesture: name, html: drawn(view, markup, EMILIA_COLORS) };
}

/** What each one takes, where its hat sits and how it is tilted. */
const FRIENDS = {
  crab: { view: { left: -25, top: -41, width: 50, height: 45 }, hat: [0, -28, 4] },
  scallop: { view: { left: -21, top: -36, width: 43, height: 41 }, hat: [0, -29, -8] },
  shrimp: { view: { left: -28, top: -50, width: 52, height: 54 }, hat: [3, -40, 14] },
} as const satisfies Record<Friend, { view: Box; hat: readonly [number, number, number] }>;

const FRIEND_HAT = hatOf(
  "M-12 0L0-24L12 0Q0 5-12 0z",
  "M-9.400-6Q0-1.500 9.400-6",
  `<circle cx="0" cy="-25" r="4"/>`,
  1.3,
);
const HELD_GRAPES = [-18.5, 18.5]
  .map((x) => `<circle cx="${x}" cy="-38.500" r="4" fill="${PAINT.grape}" stroke-width="2.600"/>`)
  .join("");

export function friendAs(
  name: Friend,
  { hat = false, grapes = false }: { hat?: boolean; grapes?: boolean } = {},
): Pose {
  const { view, hat: place } = FRIENDS[name];
  const [x, y, tilt] = place;
  const worn = hat
    ? `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(.62)" stroke-width="3.600">${FRIEND_HAT}</g>`
    : "";
  const more = `${worn}${grapes ? HELD_GRAPES : ""}`;
  const body = shadedInside(FRIEND_DRAWINGS[name], name);
  const rise = Math.max(hat ? -y + 18 + view.top + EDGE : 0, grapes ? 6 : 0);
  return {
    view: { ...view, top: view.top - rise, height: view.height + rise },
    ground: 0,
    html: drawn(
      { ...view, top: view.top - rise, height: view.height + rise },
      `<g class="edge">${withoutShades(FRIEND_DRAWINGS[name])}${more}</g>${body}${more}`,
      PAINT[name],
    ),
  };
}

/** Someone in the audience, seen from the stage: only a shape against the light. */
export function silhouetteOf(name: Friend): Pose {
  const { view } = FRIENDS[name];
  return {
    view,
    ground: 0,
    html: drawn(view, FRIEND_DRAWINGS[name], ["currentColor", "currentColor"]),
  };
}

export interface Spot {
  /** The middle of the character. */
  x: number;
  /** What it stands on. */
  ground: number;
  /** Pixels for each unit of its drawing. */
  scale: number;
}

export function flatAt(
  id: string,
  { view, ground, html }: Pose,
  spot: Spot,
  more: Partial<Drawing> = {},
): Drawing {
  const box = {
    left: spot.x - (view.width * spot.scale) / 2,
    top: spot.ground + (view.top - ground) * spot.scale,
    width: view.width * spot.scale,
    height: view.height * spot.scale,
  };
  const stands = { x: spot.x, y: spot.ground, reach: view.width * spot.scale * 0.42 };
  return { ...{ kind: "drawing", role: "art", family: "flat", id, box, html, stands }, ...more };
}

/** Characters side by side, as large as `scale` lets them and the room holds. */
export function rowOf(
  cast: readonly (readonly [id: string, pose: Pose])[],
  { left, width, ground, scale }: { left: number; width: number; ground: number; scale: number },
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
    const place = flatAt(id, pose, { x: x + taken / 2, ground, scale: size });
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
  const turn = [...(tilt ? [`rotate(${tilt}deg)`] : []), ...(flip ? ["scaleX(-1)"] : [])];
  return picture(
    input,
    art,
    {
      ...{ id, box: { left: x - width / 2, top: ground - height, width, height } },
      ...{ stands: { x, y: ground, reach: width * 0.42 }, ...more },
    },
    `object-fit:contain${turn.length > 0 ? `;transform:${turn.join(" ")}` : ""}`,
  );
}

/** Of her painted drawing: where her feet are across it, and how far they sink into what is under. */
const FEET = { middle: 0.4, sink: 0.035 };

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
