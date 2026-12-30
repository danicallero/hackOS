import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { shade } from "../brand/shades.js";
import type { TemplateInput } from "../templates/template.js";
import { type Box, need } from "./poster.js";
import { bottomOf, type Drawing, type Frame, moves, rightOf, setting } from "./sheet.js";

/** #1420: where the scenes happen: the galleries, the sea and the sky of A Coruña. */

/** The same places every time: a piece has to come out identical when it is made again. */
export function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const near = (x: number, y: number, { left, top, width, height }: Box) =>
  Math.hypot(Math.max(left - x, 0, x - left - width), Math.max(top - y, 0, y - top - height));

/** How far a point is from the closest of these. */
const clearance = (x: number, y: number, taken: readonly Box[]) =>
  Math.min(Number.POSITIVE_INFINITY, ...taken.map((box) => near(x, y, box)));

export interface Spark {
  x: number;
  y: number;
  radius: number;
}

/** The emptiest places of the sky for these, the largest first. One that does not fit is left out. */
export function emptiest(sky: Box, taken: readonly Box[], radii: readonly number[]): Spark[] {
  const found: Spark[] = [];
  for (const radius of radii) {
    const step = radius / 4;
    let best: (Spark & { room: number }) | null = null;
    for (let y = sky.top + radius; y <= bottomOf(sky) - radius; y += step) {
      for (let x = sky.left + radius; x <= rightOf(sky) - radius; x += step) {
        const apart = Math.min(
          Number.POSITIVE_INFINITY,
          ...found.map((each) => Math.hypot(each.x - x, each.y - y) - each.radius),
        );
        const room = Math.min(clearance(x, y, taken), apart);
        if (room >= radius && (!best || room > best.room)) best = { x, y, radius, room };
      }
    }
    if (best) found.push(best);
  }
  return found;
}

/**
 * The place of a drawing in what the words leave, as large as it can be, or null when it would be
 * smaller than `least`: then the piece goes without it, and the words keep their size.
 */
export function placeFor(
  ratio: number,
  {
    most,
    least,
    clear,
    taken,
    places,
    solid = [WHOLE],
  }: {
    /** Of its height. */
    most: number;
    least: number;
    /** How far it stays from what is taken. */
    clear: number;
    taken: readonly Box[];
    /** Where its box can go for a size, the best first. */
    places: (size: { width: number; height: number }) => readonly { left: number; top: number }[];
    /** The parts of the drawing that cannot be over anything, from 0 to 1. */
    solid?: readonly Box[];
  },
): Box | null {
  for (let height = most; height >= least; height -= Math.max(2, most / 60)) {
    const size = { width: height * ratio, height };
    const isFree = (box: Box) =>
      solid.every((part) => {
        const left = box.left + part.left * box.width - clear;
        const top = box.top + part.top * box.height - clear;
        const right = left + part.width * box.width + clear * 2;
        const bottom = top + part.height * box.height + clear * 2;
        return taken.every(
          (other) =>
            right <= other.left ||
            left >= rightOf(other) ||
            bottom <= other.top ||
            top >= bottomOf(other),
        );
      });
    const found = places(size)
      .map((place) => ({ ...place, ...size }))
      .find(isFree);
    if (found) return found;
  }
  return null;
}
const WHOLE: Box = { left: 0, top: 0, width: 1, height: 1 };

/** Places along a line, from one end to the other. */
export const along = (from: number, to: number, steps = 24): number[] =>
  Array.from({ length: steps + 1 }, (_, index) => from + ((to - from) * index) / steps);

/** Paper in the air, or lying flat on the ground. */
function papersIn(
  { left, top, width, height }: Box,
  taken: readonly Box[],
  { unit, seed, flat = false }: { unit: number; seed: number; flat?: boolean },
): string {
  const next = random(seed);
  const count = Math.round((width * height) / (13_000 * unit * unit));
  return Array.from({ length: count }, () => {
    const [x, y] = [left + next() * width, top + next() * height];
    const [turn, color] = [Math.round(next() * 180), PAPERS[Math.floor(next() * PAPERS.length)]];
    if (clearance(x, y, taken) < 30 * unit) return "";
    const [wide, high] = [21 * unit, 11 * unit];
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1 ${flat ? 0.5 : 1})"><rect x="${(-wide / 2).toFixed(1)}" y="${(-high / 2).toFixed(1)}" width="${wide.toFixed(1)}" height="${high.toFixed(1)}" rx="2" transform="rotate(${turn})" fill="${color}"/></g>`;
  }).join("");
}

export const fallen = ({ format, unit }: Frame, floor: number, taken: readonly Box[]): Drawing => {
  const margin = 24 * unit;
  const ground = {
    ...{ left: margin, top: floor + margin, width: format.width - 2 * margin },
    height: format.height - floor - 2 * margin,
  };
  return setting(
    "fallen",
    format,
    `<g class="papers">${papersIn(ground, taken, { unit, seed: 31, flat: true })}</g>`,
  );
};

const around = ({ x, y, radius }: Spark): Box => ({
  left: x - radius,
  top: y - radius,
  width: radius * 2,
  height: radius * 2,
});

const BURSTS = [shade("yellow"), shade("skyPlain"), "#ff6b4a"];
const PAPERS = [...BURSTS, shade("paper"), "#a9d36a"];

const polar = ({ x, y }: Spark, angle: number, distance: number) =>
  `${(x + Math.cos(angle) * distance).toFixed(1)} ${(y + Math.sin(angle) * distance).toFixed(1)}`;

function firework(spark: Spark, index: number): string {
  const { x, y, radius } = spark;
  const rays = radius > 100 ? 16 : 12;
  const color = BURSTS[index % BURSTS.length];
  const line = Math.max(3, radius * 0.075);
  const drawn = Array.from({ length: rays }, (_, ray) => {
    const angle = (2 * Math.PI * ray) / rays;
    const reach = radius * (ray % 2 ? 0.95 : 0.75);
    const [cx, cy] = polar(spark, angle, reach).split(" ");
    return `<path d="M${polar(spark, angle, radius * 0.32)}L${polar(spark, angle, reach * 0.8)}"/><circle cx="${cx}" cy="${cy}" r="${(line * 0.55).toFixed(1)}" fill="${color}" stroke="none"/>`;
  });
  return `<g class="burst" stroke="${color}" stroke-width="${line.toFixed(1)}" style="transform-origin:${x.toFixed(1)}px ${y.toFixed(1)}px;--burst:${index}">${drawn.join("")}</g>`;
}

/** Fireworks and paper in what the words and the characters leave of the sky. */
export function celebration(
  format: CampaignFormat,
  sky: Box,
  taken: readonly Box[],
  unit: number,
): Drawing {
  const bursts = emptiest(
    sky,
    taken.map((box) => grown(box, 20 * unit)),
    [165, 150, 125, 105, 90, 75].map((radius) => radius * unit),
  );
  const margin = 24 * unit;
  const air = {
    left: margin,
    top: margin,
    width: sky.width - 2 * margin,
    height: sky.height - margin,
  };
  const papers = papersIn(air, [...taken, ...bursts.map(around)], { unit, seed: 20270101 });
  return setting(
    "celebration",
    format,
    `<g class="papers">${papers}</g>${bursts.map(firework).join("")}`,
  );
}

export const grown = ({ left, top, width, height }: Box, by: number): Box => ({
  left: left - by,
  top: top - by,
  width: width + by * 2,
  height: height + by * 2,
});

/** Stars where nothing is written. */
export function stars(format: CampaignFormat, sky: Box, taken: readonly Box[], unit: number) {
  const next = random(80);
  const count = Math.round((sky.width * sky.height) / (18_000 * unit * unit));
  const dots = Array.from({ length: count }, () => {
    const [x, y] = [sky.left + next() * sky.width, sky.top + next() * sky.height];
    const radius = ([2.5, 3.5, 5][Math.floor(next() * 3)] ?? 3) * unit;
    if (clearance(x, y, taken) < 22 * unit) return "";
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius.toFixed(1)}"/>`;
  });
  return setting("stars", format, `<g fill="${shade("skyPlain")}">${dots.join("")}</g>`);
}

/** Water from this height to the edge of the piece, a little wider so that it can move. */
export function wave(
  id: string,
  { width, height }: CampaignFormat,
  { top, length, rise, color }: { top: number; length: number; rise: number; color: string },
): Drawing {
  const crests = Math.ceil((width + 4 * length) / length);
  const half = length / 2;
  const line = `q${half / 2} ${-rise} ${half} 0t${half} 0`.repeat(crests);
  return {
    ...setting(
      id,
      { width, height, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
      `<path d="M${-2 * length} ${top}${line}V${height + 60}H${-2 * length}z" fill="${color}"/>`,
    ),
  };
}

/** The waves come in, each at its own pace. */
export const drifts = (ids: readonly string[], length: number) =>
  ids
    .map((id, index) =>
      moves(
        id,
        `drifts-${id}`,
        `from { transform: translateX(${index % 2 ? "-" : ""}${Math.round(length * 0.8)}px); } to { transform: none; }`,
        {
          ...{ at: 0, lasts: 5400 + index * 200, easing: "cubic-bezier(0.3, 0.2, 0.5, 1)" },
        },
      ),
    )
    .join("\n      ");

/** The first floor of `gallery1`: its windows, as shares of its width and height. */
const WINDOWS = [0.0647, 0.2344, 0.648, 0.817];
const WINDOW = { width: 0.1172, top: 0.245, height: 0.475 };
export const GALLERY_RATIO = 441.4 / 989.53;
/** The opening in the middle, without a window. */
export const OPENING = { left: 0.374, width: 0.249, top: 0.28, height: 0.41 };

export interface GalleryLook {
  /** Of the wood, of what is behind the glass and of the lines between them. */
  front: string;
  wall: string;
  line?: string;
  lit?: readonly number[];
  light?: string;
  art?: "gallery1" | "gallery5";
}

/** A front of galleries in the colors of the scene; what does not fit over the floor is not seen. */
export function gallery(
  input: Pick<TemplateInput, "brand">,
  id: string,
  { left, top, width }: { left: number; top: number; width: number },
  floor: number,
  { front, wall, line, lit = [], light = shade("yellow"), art: name = "gallery1" }: GalleryLook,
): Drawing {
  const { library } = input.brand;
  const art = need(library.illustrations, name, library);
  const height = (width * art.height) / art.width;
  const shown = Math.min(height, floor - top);
  const lights = lit.map((index) => {
    const x = (WINDOWS[index] ?? 0) * width;
    return `<div style="position:absolute;left:${x}px;top:${WINDOW.top * height}px;width:${WINDOW.width * width}px;height:${WINDOW.height * height}px;background:${light}"></div>`;
  });
  const outline = line
    ? `<feMorphology in="SourceAlpha" operator="dilate" radius="1" result="wide"/><feFlood style="flood-color:${line}"/><feComposite in2="wide" operator="in" result="line"/>`
    : "";
  const tint = `<svg width="0" height="0" style="position:absolute"><filter id="${id}-wood" color-interpolation-filters="sRGB">${outline}<feFlood style="flood-color:${front}"/><feComposite in2="SourceAlpha" operator="in" result="wood"/>${line ? `<feMerge><feMergeNode in="line"/><feMergeNode in="wood"/></feMerge>` : ""}</filter></svg>`;
  return {
    ...{ kind: "drawing", role: "setting", id },
    box: { left, top, width, height: shown },
    html: `<div style="position:absolute;inset:0;overflow:hidden"><div style="position:absolute;inset:${0.018 * width}px 0 0;background:${wall}"></div>${lights.join("")}${tint}<img src="${input.brand.use(art).src}" alt="" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;filter:url(#${id}-wood)" /></div>`,
  };
}

const TICKS = Array.from({ length: 12 }, (_, hour) => {
  const angle = (Math.PI * hour) / 6;
  const [x, y] = [Math.sin(angle), -Math.cos(angle)];
  return `<path d="M${(x * 78).toFixed(1)} ${(y * 78).toFixed(1)}L${(x * 91).toFixed(1)} ${(y * 91).toFixed(1)}" stroke-width="${hour % 3 === 0 ? 11 : 7}"/>`;
}).join("");

/** A clock striking twelve, on a canvas of 236 around its middle. */
export const CLOCK_FACE = `<g fill="none" stroke="${shade("navy")}" stroke-linecap="round"><circle r="108" fill="${shade("paper")}" stroke="${shade("yellow")}" stroke-width="20"/>${TICKS}<path class="minutes" d="M0 0V-62" stroke-width="15"/><path class="hours" d="M0 0V-40" stroke-width="22"/><circle r="14" fill="${shade("navy")}" stroke="none"/></g>`;
export const CLOCK = `<svg class="dial" viewBox="-118 -118 236 236">${CLOCK_FACE}</svg>`;

/** Where the ground starts and where on it everyone stands, with room for the logo. */
export function groundOf({ logo, shape, unit }: Frame): { line: number; stand: number } {
  const stand = shape === "wide" ? logo.top + 16 * unit : logo.top - 62 * unit;
  return { line: stand - (shape === "wide" ? 50 : 60) * unit, stand };
}

/** The ground, down to the edge, with its border and the logo in it. */
export const pavement = (
  { format, unit }: Frame,
  floor: number,
  color: string,
  border?: string,
): Drawing =>
  setting(
    "ground",
    format,
    `<rect y="${floor}" width="${format.width}" height="${format.height - floor}" fill="${color}"/>${border ? `<path d="M0 ${floor}H${format.width}" stroke="${border}" stroke-width="${10 * unit}"/>` : ""}`,
  );

/** The flat shadow of each one, which is what puts them on the ground: never over the wall behind. */
export const shadows = (
  { format, unit }: Frame,
  cast: readonly Drawing[],
  darkness: number,
  ground = 0,
): Drawing => {
  const ellipses = cast
    .flatMap(({ stands = [] }) => stands)
    .map(
      ({ x, y, reach }) =>
        `<ellipse cx="${x}" cy="${y}" rx="${reach}" ry="${Math.min(reach * 0.13, 20 * unit)}"/>`,
    );
  return setting(
    "shadows",
    format,
    `<clipPath id="ground-only"><rect y="${ground}" width="${format.width}" height="${format.height - ground}"/></clipPath><g clip-path="url(#ground-only)" fill="#000" fill-opacity="${darkness}">${ellipses.join("")}</g>`,
  );
};
