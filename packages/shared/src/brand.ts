/**
 * #2138: the files an edition's brand is made of. Templates ask for them by slot, so a new edition
 * only needs its own drawings; the drawings hackOS ships are part of the templates and not here.
 */

export const BRAND_GROUPS = ["logos", "characters", "illustrations", "partners"] as const;
export type BrandGroup = (typeof BRAND_GROUPS)[number];

export interface BrandSlot {
  key: string;
  group: BrandGroup;
  name: string;
  /** The file's name without its extension, in a folder of brand files and when many are uploaded. */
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

/** Drawings of one size that play in order and start over. */
export const BRAND_SEQUENCES = { emiliaBeacon: 9 } as const;

const BEACON = Object.fromEntries(
  Array.from({ length: BRAND_SEQUENCES.emiliaBeacon }, (_, index): [string, Shape] => [
    `emiliaBeacon${index + 1}`,
    [`emilia-beacon-${index + 1}`, 560, 760],
  ]),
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
    ...BEACON,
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
  },
  partners: {
    gpul: ["gpul", 414, 417],
    gpulCream: ["gpul-cream", 157.11, 150.94],
    udc: ["udc", 255, 46.5],
    amtega: ["amtega", 264, 64.5],
    mlh: ["mlh", 392.79, 688],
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

/**
 * The slot a file is for, by its name: `hackudc-2027-horizontal-navy.svg` is the horizontal navy
 * logo. The longest name wins, so `emilia-wave.png` is not taken for `emilia`.
 */
export function brandSlotOfFile(fileName: string): BrandSlot | null {
  const words = `-${fileName
    .replace(/\.[a-z]+$/i, "")
    .toLowerCase()
    .replace(/[\s_]+/g, "-")}-`;
  const named = BRAND_SLOTS.filter((slot) => words.includes(`-${slot.fileName}-`));
  return named.sort((a, b) => b.fileName.length - a.fileName.length)[0] ?? null;
}

export const BRAND_FILE_TYPES = ["image/png", "image/svg+xml"] as const;
export type BrandFileType = (typeof BRAND_FILE_TYPES)[number];

export const BRAND_FILE_MAX_MB = 2;

/** How far from the slot's proportions a file can be: what rounding to whole pixels moves. */
const SHAPE_TOLERANCE = 0.02;

/** Why a drawing of this size does not fit its slot; null when it does. */
export function brandShapeProblem(
  slot: Pick<BrandSlot, "width" | "height">,
  file: { mimeType: BrandFileType; width: number; height: number },
): "proportions" | "too_small" | null {
  const ratio = file.width / file.height / (slot.width / slot.height);
  if (Math.abs(ratio - 1) > SHAPE_TOLERANCE) return "proportions";
  // Pieces draw a slot near its own size, and only an SVG grows without losing quality.
  const isSmall = file.width < Math.floor(slot.width * (1 - SHAPE_TOLERANCE));
  return file.mimeType === "image/png" && isSmall ? "too_small" : null;
}

export interface BrandFile {
  slot: string;
  mimeType: BrandFileType;
  sizeBytes: number;
  width: number;
  height: number;
  sha256: string;
  updatedAt: string;
}

export interface BrandFileList {
  items: BrandFile[];
}
