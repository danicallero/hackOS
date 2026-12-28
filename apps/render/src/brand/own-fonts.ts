import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { BRAND_FONTS, BRAND_TITLE_FONT, brandFontUsed } from "@hackos/shared/brand";
import fontkit from "@pdf-lib/fontkit";
import { type FontWidths, MEASURED_CHARACTERS, type MeasuredFont } from "../blocks/text-fit.js";
import type { BrandRoots } from "./library.js";

const TEXT_WEIGHTS: Record<Exclude<MeasuredFont, "arvoBold">, number> = {
  interRegular: 400,
  interSemibold: 600,
  interBold: 700,
  interExtrabold: 800,
  interBlack: 900,
};

/** The slot of the file the edition has for a font of the templates; null for hackOS's own. */
export function ownFontSlot(
  files: BrandRoots["files"],
  family: "title" | "text",
  weight: number,
): string | null {
  const wanted =
    family === "title"
      ? BRAND_TITLE_FONT
      : BRAND_FONTS.find((font) => font !== BRAND_TITLE_FONT && font.weight === weight);
  return (wanted && brandFontUsed(wanted, (key) => key in files)?.key) ?? null;
}

export interface OwnFonts {
  /** The SHA-256 of each file, by its slot. */
  hashes: Record<string, string>;
  widths: Partial<FontWidths>;
}

/** The advances of a font, in thousandths of its size. */
function widthsOf(slot: string, bytes: Uint8Array): number[] {
  try {
    const font = fontkit.create(bytes);
    return MEASURED_CHARACTERS.map((character) => {
      const { advanceWidth } = font.glyphForCodePoint(character.codePointAt(0) as number);
      return (advanceWidth / font.unitsPerEm) * 1000;
    });
  } catch (error) {
    throw new Error(`Cannot read the font of ${slot}`, { cause: error });
  }
}

/** #2138: the templates fit their texts by measuring them, so a font of the edition is measured too. */
export async function readOwnFonts(files: BrandRoots["files"]): Promise<OwnFonts> {
  const hashes: Record<string, string> = {};
  const read = new Map<string, number[]>();
  for (const { key } of BRAND_FONTS) {
    const path = files[key];
    if (!path) continue;
    const bytes = await readFile(path);
    hashes[key] = createHash("sha256").update(bytes).digest("hex");
    read.set(key, widthsOf(key, bytes));
  }
  const slots: [MeasuredFont, string | null][] = [
    ["arvoBold", ownFontSlot(files, "title", BRAND_TITLE_FONT.weight)],
    ...Object.entries(TEXT_WEIGHTS).map(([font, weight]): [MeasuredFont, string | null] => [
      font as MeasuredFont,
      ownFontSlot(files, "text", weight),
    ]),
  ];
  const widths = slots.flatMap(([font, slot]) => {
    const own = slot && read.get(slot);
    return own ? [[font, own]] : [];
  });
  return { hashes, widths: Object.fromEntries(widths) };
}
