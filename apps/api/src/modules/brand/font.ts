import { runInNewContext } from "node:vm";
import { BRAND_FONT_CHARACTERS, type BrandFontType } from "@hackos/shared/brand";
import fontkit from "@pdf-lib/fontkit";

/** The first bytes of what a browser takes as a font without unpacking it. */
const TYPES: Record<string, BrandFontType> = {
  "\0\x01\0\0": "font/ttf",
  true: "font/ttf",
  OTTO: "font/otf",
};

/** Browsers refuse a font without one of these, and the library reads some of those. */
const REQUIRED_TABLES = ["OS/2", "cmap", "head", "hhea", "hmtx", "maxp", "name", "post"];

/** Far more than a font of 2 MB takes. */
const READ_TIMEOUT_MS = 1000;

/** The library's types leave out the tables. */
interface FontTables {
  directory: { tables: Record<string, unknown> };
}

type FontReading = { mimeType: BrandFontType } | { problem: "unsupported" } | { missing: string };

/**
 * #2138: a typeface that a piece can be drawn and measured with. A variable one has a single file
 * for many weights and would be measured in only one of them. Glyphs can be nested so that a small
 * file takes hours to read, and only `vm` can stop code that is not async.
 */
export function readFont(bytes: Buffer): FontReading {
  try {
    return runInNewContext("read()", { read: () => inspect(bytes) }, { timeout: READ_TIMEOUT_MS });
  } catch {
    return { problem: "unsupported" };
  }
}

function inspect(bytes: Buffer): FontReading {
  const mimeType = TYPES[bytes.toString("latin1", 0, 4)];
  if (!mimeType) return { problem: "unsupported" };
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
  return missing.length > 0 ? { missing: missing.join(" ") } : { mimeType };
}
