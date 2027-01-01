import type { BrandAsset } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import type { TemplateInput } from "../templates/template.js";
import { type Box, need } from "./poster.js";
import { bottomOf, type Drawing } from "./sheet.js";

/** The logos of one level by the name of their image. */
export type Floor = readonly (readonly [name: string, logo: BrandAsset])[];

/** #2207, H45: who is in each part of the house. Without levels, everybody has the same window. */
export interface Floors {
  gallery: Floor;
  windows: Floor;
  ground: Floor;
  hasLevels: boolean;
}

/** The opening of each drawing, as shares of it. */
const OPENINGS = {
  gallery3: { left: 0.38, top: 0.27, width: 0.24, height: 0.385 },
  gallery5: { left: 0.137, top: 0.155, width: 0.716, height: 0.7 },
  windowOpen: { left: 0.085, top: 0.165, width: 0.82, height: 0.67 },
} as const;
const GALLERY = 458.94 / 989.94;
const GROUND = 216.87 / 969.33;
/** The cornice, which is the top of the gallery and the roof of a house without it. */
const ROOF = 0.0225;
/** Between two drawings, as a share of the house. */
const GAP = 0.0085;
/** How high a window is for its width, and how wide the one at the end of a row is for its height. */
const WINDOW = 139.38 / 223.3;
const SIDE = 118.56 / 138.92;
/** Of the size the logos have without the gallery, what they can lose to have a whole house. */
const WORTH = 0.6;

/** In a row of windows with a narrow one at each end, in one of the ground floor and in any other. */
const MOST = { row: 3, ground: 6, columns: 4 };
/** The share of its opening a logo can fill, so each has air around it. */
const FILL = { width: 0.88, height: 0.8 };
/** The most surface of a logo against the ones of the level over it, so the levels can be told apart. */
const BELOW = 0.8;

const within = (box: Box, share: Box): Box => ({
  left: box.left + share.left * box.width,
  top: box.top + share.top * box.height,
  width: share.width * box.width,
  height: share.height * box.height,
});

/** The surface every one of these logos can have in an opening like this. */
const surfaceIn = (logos: Floor, { width, height }: Pick<Box, "width" | "height">) =>
  Math.min(
    ...logos.map(([, logo]) => {
      const ratio = logo.width / logo.height;
      return Math.min((width * FILL.width) ** 2 / ratio, (height * FILL.height) ** 2 * ratio);
    }),
  );

/** In the middle of its opening, whole and with this surface. */
function placed(logo: BrandAsset, opening: Box, surface: number): Box {
  const height = Math.sqrt((surface * logo.height) / logo.width);
  const width = surface / height;
  return {
    left: opening.left + (opening.width - width) / 2,
    top: opening.top + (opening.height - height) / 2,
    ...{ width, height },
  };
}

function cellsOf(box: Box, columns: number, count: number): Box[] {
  const rows = Math.ceil(count / columns);
  const width = box.width / columns;
  const height = box.height / rows;
  return Array.from({ length: rows * columns }, (_, index) => ({
    left: box.left + (index % columns) * width,
    top: box.top + Math.floor(index / columns) * height,
    ...{ width, height },
  }));
}

/** Of the ways to have from one column to `most`, the one with the largest logos. */
function largest<T>(most: number, way: (columns: number) => T, surfaceOf: (way: T) => number): T {
  const others = Array.from({ length: Math.max(0, most - 1) }, (_, index) => way(index + 2));
  return others.reduce(
    (best, other) => (surfaceOf(other) > surfaceOf(best) ? other : best),
    way(1),
  );
}

/** An opening that several share. */
const shared = (floor: Floor, opening: Box) =>
  largest(
    floor.length,
    (columns) => cellsOf(opening, columns, floor.length),
    ([cell = opening]) => surfaceIn(floor, cell),
  );

/** One row as on the site, and two even ones when they are more. */
const inRows = (floor: Floor, opening: Box) =>
  cellsOf(
    opening,
    floor.length > MOST.ground ? Math.ceil(floor.length / 2) : floor.length,
    floor.length,
  );

interface Plan {
  columns: number;
  hasGallery: boolean;
  hasSides: boolean;
  /** Of a window, as a share of the house. */
  wide: number;
  /** Of the house for its width. */
  high: number;
}

function planOf(
  { windows, ground }: Floors,
  {
    columns,
    hasGallery,
    hasSides = false,
  }: Pick<Plan, "columns" | "hasGallery"> & { hasSides?: boolean },
): Plan {
  const rows = Math.max(1, Math.ceil(windows.length / columns));
  const wide = hasSides
    ? (1 - GAP * (columns + 1)) / (columns + 2 * WINDOW * SIDE)
    : (1 - GAP * (columns - 1)) / columns;
  const high =
    (hasGallery ? GALLERY : ROOF) +
    rows * (wide * WINDOW + GAP) +
    (ground.length > 0 ? GROUND + GAP : 0);
  return { columns, hasGallery, hasSides, wide, high };
}

/** With levels, the rows of the site. Without them, the ones that make the logos largest. */
function bestPlan(floors: Floors, room: Box): Plan {
  const { gallery, windows, hasLevels } = floors;
  if (hasLevels) {
    // Four fill a row by themselves.
    const hasSides = windows.length === 0 || windows.length % MOST.columns !== 0;
    const columns = hasSides ? MOST.row : MOST.columns;
    return planOf(floors, { columns, hasSides, hasGallery: gallery.length > 0 });
  }
  const surfaceOf = ({ wide, high }: Plan) => {
    const width = wide * Math.min(room.width, room.height / high);
    return surfaceIn(windows, {
      width: width * OPENINGS.windowOpen.width,
      height: width * WINDOW * OPENINGS.windowOpen.height,
    });
  };
  const planWith = (hasGallery: boolean) =>
    largest(
      Math.min(MOST.columns, windows.length),
      (columns) => planOf(floors, { columns, hasGallery }),
      surfaceOf,
    );
  const [plain, whole] = [planWith(false), planWith(true)];
  return surfaceOf(whole) >= surfaceOf(plain) * WORTH ? whole : plain;
}

interface House {
  /** From the roof to the street, as large as its room lets it be without changing its shape. */
  box: Box;
  front: Drawing[];
  /** Where each logo goes, by the name of its image. */
  places: Map<string, Box>;
}

/**
 * #1420, #2207: the house of the sponsors of the public site, with its own drawings and in its
 * order: the gallery with its large opening, the windows, closed when they are for nobody, and the
 * ground floor that the others share.
 */
export function houseOf(
  { brand }: Pick<TemplateInput, "brand">,
  floors: Floors,
  room: Box,
  { isDark }: { isDark: boolean },
): House {
  const { illustrations } = brand.library;
  const { gallery, windows, ground } = floors;
  const front: Drawing[] = [];
  const places = new Map<string, Box>();
  let most = Number.POSITIVE_INFINITY;

  const draw = (name: string, box: Box, { shown = box.height, flip = false } = {}) => {
    const opening = OPENINGS[name as keyof typeof OPENINGS];
    const behind =
      isDark && opening && shown === box.height
        ? `<div style="position:absolute;left:${opening.left * 100 - 1}%;top:${opening.top * 100 - 2.5}%;width:${opening.width * 100 + 2}%;height:${opening.height * 100 + 5}%;background:${shade("navy")}"></div>`
        : "";
    const { src } = brand.use(need(illustrations, name, brand.library));
    front.push({
      ...{ kind: "drawing", role: "setting", id: `house-${front.length}` },
      box: { ...box, height: shown },
      html: `<div style="position:absolute;inset:0;overflow:hidden">${behind}<img src="${src}" alt="" style="position:absolute;left:0;top:0;width:${box.width}px;height:${box.height}px${flip ? ";transform:scaleX(-1)" : ""}" /></div>`,
    });
  };
  const put = (floor: Floor, openings: readonly Box[]) => {
    const [first] = openings;
    if (!first || floor.length === 0) return;
    most = Math.min(most * BELOW, surfaceIn(floor, first));
    for (const [index, [name, logo]] of floor.entries()) {
      places.set(name, placed(logo, openings[index] ?? first, most));
    }
  };

  const { columns, hasGallery, hasSides, wide, high } = bestPlan(floors, room);
  const width = Math.min(room.width, room.height / high);
  const gap = GAP * width;
  const box = {
    ...{ left: room.left + (room.width - width) / 2, top: bottomOf(room) - high * width },
    ...{ width, height: high * width },
  };

  const roof = { ...box, height: GALLERY * width };
  draw("gallery3", roof, hasGallery ? {} : { shown: ROOF * width });
  if (hasGallery) put(gallery, shared(gallery, within(roof, OPENINGS.gallery3)));

  const window = { width: wide * width, height: wide * width * WINDOW };
  const side = hasSides ? window.height * SIDE : 0;
  const first = {
    left: box.left + (hasSides ? side + gap : 0),
    top: box.top + (hasGallery ? GALLERY : ROOF) * width + gap,
  };
  const cells = Array.from(
    { length: Math.max(1, Math.ceil(windows.length / columns)) * columns },
    (_, index) => ({
      left: first.left + (index % columns) * (window.width + gap),
      top: first.top + Math.floor(index / columns) * (window.height + gap),
      ...window,
    }),
  );
  for (const [index, cell] of cells.entries()) {
    draw(index < windows.length ? "windowOpen" : "windowClosed", cell);
  }
  if (hasSides) {
    for (const cell of cells.filter((_, index) => index % columns === 0)) {
      draw("windowSide", { ...cell, left: box.left, width: side });
      draw("windowSide", { ...cell, left: box.left + width - side, width: side }, { flip: true });
    }
  }
  put(
    windows,
    cells.map((cell) => within(cell, OPENINGS.windowOpen)),
  );

  if (ground.length > 0) {
    const street = { ...box, top: bottomOf(box) - GROUND * width, height: GROUND * width };
    draw("gallery5", street);
    put(ground, inRows(ground, within(street, OPENINGS.gallery5)));
  }
  return { box, front, places };
}
