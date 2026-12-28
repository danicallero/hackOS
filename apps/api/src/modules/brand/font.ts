import { BRAND_FONT_CHARACTERS, type BrandFontType } from "@hackos/shared/brand";
import fontkit from "@pdf-lib/fontkit";

/** The first bytes of what a browser takes as a font without unpacking it. */
const TYPES: Record<string, BrandFontType> = {
  "\0\x01\0\0": "font/ttf",
  true: "font/ttf",
  OTTO: "font/otf",
};

/** The library's types leave out the tables. */
interface FontTables {
  directory: { tables: Record<string, unknown> };
}

/**
 * #2138: a typeface that a piece can be drawn and measured with. A variable one has a single file
 * for many weights and would be measured in only one of them.
 */
export function readFont(
  bytes: Buffer,
): { mimeType: BrandFontType } | { problem: "unsupported" } | { missing: string } {
  const mimeType = TYPES[bytes.toString("latin1", 0, 4)];
  if (!mimeType) return { problem: "unsupported" };
  try {
    const font = fontkit.create(bytes);
    if ("fvar" in (font as unknown as FontTables).directory.tables) {
      return { problem: "unsupported" };
    }
    const missing = BRAND_FONT_CHARACTERS.filter((character) => {
      const code = character.codePointAt(0) as number;
      if (!font.hasGlyphForCodePoint(code)) return true;
      const { advanceWidth, bbox } = font.glyphForCodePoint(code);
      if (!Number.isFinite(advanceWidth / font.unitsPerEm)) throw new Error("No advances");
      // Every space is empty; a letter without an outline is one the font does not draw.
      return character !== " " && !(bbox.width > 0);
    });
    return missing.length > 0 ? { missing: missing.join(" ") } : { mimeType };
  } catch {
    return { problem: "unsupported" };
  }
}
