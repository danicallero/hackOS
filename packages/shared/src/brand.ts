/**
 * #2138: the files the brand of a deployment is made of. Templates ask for them by slot, so another
 * event only needs its own drawings; the ones that are part of a template are not here.
 */

export const BRAND_GROUPS = ["logos", "characters", "illustrations", "organizer"] as const;
export type BrandGroup = (typeof BRAND_GROUPS)[number];

export interface BrandSlot {
  key: string;
  group: BrandGroup;
  name: string;
  /** The file's name without its extension, in the folder of the brand. */
  fileName: string;
  /** Layouts are made for this shape: any size with the same proportions fits. */
  width: number;
  height: number;
}

export const BRAND_LOGO_LAYOUTS = ["horizontal", "compact", "vertical"] as const;
export type BrandLogoLayout = (typeof BRAND_LOGO_LAYOUTS)[number];

export const BRAND_LOGO_COLORS = ["navy", "cream", "blue", "red", "black"] as const;
export type BrandLogoColor = (typeof BRAND_LOGO_COLORS)[number];

type Shape = readonly [fileName: string, width: number, height: number];

const LOGO_SIZES: Record<BrandLogoLayout, readonly [width: number, height: number]> = {
  horizontal: [2004.75, 306.68],
  compact: [956.32, 378],
  vertical: [431.42, 702.12],
};

const LOGOS = Object.fromEntries(
  BRAND_LOGO_LAYOUTS.flatMap((layout) =>
    BRAND_LOGO_COLORS.map((color): [string, Shape] => [
      `${layout}-${color}`,
      [`${layout}-${color}`, ...LOGO_SIZES[layout]],
    ]),
  ),
);

const SHAPES: Record<BrandGroup, Record<string, Shape>> = {
  logos: LOGOS,
  characters: {
    emilia: ["emilia", 559, 1331],
    emiliaKick: ["emilia-kick", 1363, 1600],
    emiliaWave: ["emilia-wave", 700, 821],
    crab: ["crab", 1145, 554],
    crabLaptop: ["crab-laptop", 730, 901],
    shrimp: ["shrimp", 642, 359],
    scallop: ["scallop", 531, 486],
    octopus: ["octopus", 946, 996],
  },
  illustrations: {
    cloud: ["cloud", 900, 457],
    lighthouse: ["lighthouse", 253.25, 383.43],
    streetlight: ["streetlight", 762.57524, 801.76925],
    seagullWingsUp: ["seagull-wings-up", 430.29, 395.3],
    seagullWingsDown: ["seagull-wings-down", 430.29, 395.3],
    compassRose: ["compass-rose", 1600, 1186],
    gallery1: ["gallery-1", 989.53, 441.4],
    gallery2: ["gallery-2", 989.94, 987.2],
    gallery3: ["gallery-3", 989.94, 458.94],
    gallery4: ["gallery-4", 960.3, 291.43],
    gallery5: ["gallery-5", 969.33, 216.87],
    windowOpen: ["window-open", 223.3, 139.38],
    windowClosed: ["window-closed", 222.66, 138.68],
    windowSide: ["window-side", 118.56, 138.92],
  },
  organizer: {
    logo: ["organizer", 414, 417],
    logoCream: ["organizer-cream", 157.11, 150.94],
  },
};

export const BRAND_SLOTS: readonly BrandSlot[] = BRAND_GROUPS.flatMap((group) =>
  Object.entries(SHAPES[group]).map(([name, [fileName, width, height]]) => ({
    key: `${group}.${name}`,
    ...{ group, name, fileName, width, height },
  })),
);

const byKey = new Map(BRAND_SLOTS.map((slot) => [slot.key, slot]));

export const brandSlot = (key: string): BrandSlot | null => byKey.get(key) ?? null;

/** A typeface of the pieces: one for the titles, and one file for each weight of the texts. */
export interface BrandFont {
  key: string;
  group: "fonts";
  name: string;
  fileName: string;
  weight: number;
}

const FONTS: Record<string, readonly [fileName: string, weight: number]> = {
  title: ["title-font", 700],
  textRegular: ["text-regular", 400],
  textSemibold: ["text-semibold", 600],
  textBold: ["text-bold", 700],
  textExtrabold: ["text-extrabold", 800],
  textBlack: ["text-black", 900],
};

/** An edition can leave these empty: its pieces use the typefaces of hackOS (`brandFontUsed`). */
export const BRAND_FONTS: readonly BrandFont[] = Object.entries(FONTS).map(
  ([name, [fileName, weight]]) => ({
    ...{ key: `fonts.${name}`, group: "fonts", name, fileName, weight },
  }),
);
export const BRAND_TITLE_FONT = BRAND_FONTS[0] as BrandFont;
const TEXT_FONTS = BRAND_FONTS.slice(1);

/**
 * The font a piece takes for this one: its own file, or the uploaded text weight nearest to it, so
 * the texts of a piece never mix two typefaces. Null when it takes the one of hackOS.
 */
export function brandFontUsed(
  font: BrandFont,
  isThere: (key: string) => boolean,
): BrandFont | null {
  if (isThere(font.key)) return font;
  if (font === BRAND_TITLE_FONT) return null;
  const distance = ({ weight }: BrandFont) => Math.abs(weight - font.weight);
  const present = TEXT_FONTS.filter(({ key }) => isThere(key));
  return present.sort((a, b) => distance(a) - distance(b))[0] ?? null;
}

/** Where a file of the brand goes. */
export type BrandPlace = BrandSlot | BrandFont;
export const BRAND_PLACES: readonly BrandPlace[] = [...BRAND_FONTS, ...BRAND_SLOTS];

export const brandPlace = (key: string): BrandPlace | null =>
  brandSlot(key) ?? BRAND_FONTS.find((font) => font.key === key) ?? null;

/**
 * What a file is for, by its name: `hackudc-2027-horizontal-navy.svg` is the horizontal navy
 * logo. The longest name wins, so `emilia-wave.png` is not taken for `emilia`.
 */
export function brandPlaceOfFile(fileName: string): BrandPlace | null {
  const words = `-${fileName
    .replace(/\.[a-z][a-z0-9]*$/i, "")
    .toLowerCase()
    .replace(/[\s_]+/g, "-")}-`;
  const named = BRAND_PLACES.filter((place) => words.includes(`-${place.fileName}-`));
  return named.sort((a, b) => b.fileName.length - a.fileName.length)[0] ?? null;
}

const BRAND_FILE = /\.(png|svg|ttf|otf)$/i;

/** The files of a brand folder by the key of their place; what names none is not of the brand. */
export function brandFilesByPlace(paths: readonly string[]): Record<string, string> {
  const files: Record<string, string> = {};
  for (const path of paths) {
    const key = BRAND_FILE.test(path) && brandPlaceOfFile(path.split(/[\\/]/).at(-1) ?? "")?.key;
    if (!key) continue;
    if (files[key]) throw new Error(`${files[key]} and ${path} are both for ${key}`);
    files[key] = path;
  }
  return files;
}

export type BrandDrawingType = "image/png" | "image/svg+xml";
export type BrandFontType = "font/ttf" | "font/otf";

/** What the templates and people write in the languages of hackOS. A font without one of these
 * would leave a letter of another typeface in the middle of a word. */
export const BRAND_FONT_CHARACTERS: readonly string[] = [
  ...Array.from({ length: 95 }, (_, index) => String.fromCodePoint(32 + index)),
  ..."áéíóúüïñçàèòÁÉÍÓÚÜÏÑÇÀÈÒ¡¿ºª«»–—‘’“”…",
];

export const BRAND_FILE_MAX_MB = 2;

/** How far from the slot's proportions a file can be: what rounding to whole pixels moves. */
const SHAPE_TOLERANCE = 0.02;

/** Why a drawing of this size does not fit its slot; null when it does. */
export function brandShapeProblem(
  slot: Pick<BrandSlot, "width" | "height">,
  file: { mimeType: BrandDrawingType; width: number; height: number },
): "proportions" | "too_small" | null {
  const ratio = file.width / file.height / (slot.width / slot.height);
  if (Math.abs(ratio - 1) > SHAPE_TOLERANCE) return "proportions";
  // Pieces draw a slot near its own size, and only an SVG grows without losing quality.
  const isSmall = file.width < Math.floor(slot.width * (1 - SHAPE_TOLERANCE));
  return file.mimeType === "image/png" && isSmall ? "too_small" : null;
}
