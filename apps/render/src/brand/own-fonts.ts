import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { BRAND_FONTS, BRAND_TITLE_FONT, brandFontUsed } from "@hackos/shared/brand";
import fontkit from "@pdf-lib/fontkit";
import type { Advances, FontAdvances, MeasuredFont } from "../blocks/text-fit.js";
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
  advances: Partial<FontAdvances>;
}

/** The library's types leave out the tables. The last width is for every glyph after it. */
interface FontWidths {
  hmtx: { metrics: { length: number; get(index: number): { advance: number } } };
}

function advancesOf(slot: string, bytes: Uint8Array): Advances {
  const reading = <T>(read: () => T): T => {
    try {
      return read();
    } catch (error) {
      throw new Error(`Cannot read the font of ${slot}`, { cause: error });
    }
  };
  const font = reading(() => fontkit.create(bytes));
  const { metrics } = reading(() => (font as unknown as FontWidths).hmtx);
  return (char) =>
    reading(() => {
      const code = char.codePointAt(0) as number;
      if (!font.hasGlyphForCodePoint(code)) return null;
      const { id } = font.glyphForCodePoint(code);
      // `advanceWidth` draws the glyph of an OTF, which can take all the memory.
      return metrics.get(Math.min(id, metrics.length - 1)).advance / font.unitsPerEm;
    });
}

/** #2138: the templates fit their texts by measuring them, so a font of the edition is measured too. */
export async function readOwnFonts(files: BrandRoots["files"]): Promise<OwnFonts> {
  const hashes: Record<string, string> = {};
  const read = new Map<string, Advances>();
  for (const { key } of BRAND_FONTS) {
    const path = files[key];
    if (!path) continue;
    const bytes = await readFile(path);
    hashes[key] = createHash("sha256").update(bytes).digest("hex");
    read.set(key, advancesOf(key, bytes));
  }
  const slots: [MeasuredFont, string | null][] = [
    ["arvoBold", ownFontSlot(files, "title", BRAND_TITLE_FONT.weight)],
    ...Object.entries(TEXT_WEIGHTS).map(([font, weight]): [MeasuredFont, string | null] => [
      font as MeasuredFont,
      ownFontSlot(files, "text", weight),
    ]),
  ];
  const advances = slots.flatMap(([font, slot]) => {
    const own = slot && read.get(slot);
    return own ? [[font, own]] : [];
  });
  return { hashes, advances: Object.fromEntries(advances) };
}
