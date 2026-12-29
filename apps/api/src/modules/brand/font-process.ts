import { buffer } from "node:stream/consumers";
import { BRAND_FONT_CHARACTERS, type BrandFontType } from "@hackos/shared/brand";
import fontkit from "@pdf-lib/fontkit";
import { FONT_LOADED, type FontReading } from "./font-reading.js";

/** The first bytes of what a browser takes as a font without unpacking it. */
const TYPES: Record<string, BrandFontType> = {
  "\0\x01\0\0": "font/ttf",
  true: "font/ttf",
  OTTO: "font/otf",
};

/** Browsers refuse a font without one of these, and the library reads some of those. */
const REQUIRED_TABLES = ["OS/2", "cmap", "head", "hhea", "hmtx", "maxp", "name", "post"];

/** The library's types leave out the tables. */
interface FontTables {
  directory: { tables: Record<string, unknown> };
}

function inspect(bytes: Buffer): FontReading {
  const mimeType = TYPES[bytes.toString("latin1", 0, 4)];
  if (!mimeType) return { problem: "unsupported" };
  try {
    const font = fontkit.create(bytes);
    const { tables } = (font as unknown as FontTables).directory;
    if ("fvar" in tables || REQUIRED_TABLES.some((tag) => !(tag in tables))) {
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
    // Browsers read every glyph of an OTF to load it, and a text can have any character.
    for (let id = 0; id < font.numGlyphs; id++) void font.getGlyph(id).bbox;
    return missing.length > 0 ? { missing: missing.join(" ") } : { mimeType };
  } catch {
    return { problem: "unsupported" };
  }
}

const bytes = await buffer(process.stdin);
process.stdout.write(FONT_LOADED);
process.stdout.write(JSON.stringify(inspect(bytes)));
