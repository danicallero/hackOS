import type { BrandFontType } from "@hackos/shared/brand";

export type FontReading =
  | { mimeType: BrandFontType }
  | { problem: "unsupported" }
  | { missing: string };

/** What the process writes before it reads the font: what fails after it is the font's fault. */
export const FONT_LOADED = "loaded\n";
