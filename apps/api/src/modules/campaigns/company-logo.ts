import sharp from "sharp";
import { sniffPhoto } from "../../lib/profile-files.js";
import { cleanSvg } from "../brand/svg.js";

/** Even without compression, a logo of this side is under what the render worker takes. */
const MAX_SIDE = 1000;
/** An SVG is drawn larger, because its margins go away afterwards. */
const SVG_SIDE = 2 * MAX_SIDE;
const MAX_PIXELS = 50_000_000;
const SVG_DENSITY = 72;
/** The most `sharp` takes. */
const MAX_DENSITY = 100_000;
const WHITE = "#ffffff";
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const isGif = (bytes: Buffer) => /^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6));

/**
 * As large as its view box says: with a size in millimeters or points, twice the density gives four
 * times the width.
 */
const withoutSize = (svg: string) =>
  svg.replace(/^<svg [^>]*>/, (root) =>
    root
      .replace(/ (?:width|height)="[^"]*"/g, "")
      .replace(/(?<=[";\s])(?:width|height)\s*:[^;"]*/g, ""),
  );

function open(bytes: Buffer): sharp.Sharp | null {
  if (sniffPhoto(bytes) || isGif(bytes)) return sharp(bytes, { limitInputPixels: MAX_PIXELS });
  const svg = cleanSvg(bytes.toString("utf8"));
  if ("problem" in svg) return null;
  // The server has no fonts: the words would be missing from the logo without anybody knowing.
  if (svg.bytes.includes("<text")) return null;
  const density = (SVG_DENSITY * SVG_SIDE) / Math.max(svg.width, svg.height);
  return sharp(Buffer.from(withoutSize(svg.bytes.toString())), {
    limitInputPixels: MAX_PIXELS,
    density: Math.min(Math.max(density, 1), MAX_DENSITY),
  });
}

/**
 * #2207: a logo of Empresas as a piece can draw it, without the empty margins that would make it
 * look smaller than the others. A PNG when it has transparency and a JPEG when it does not, which
 * is how the template knows that its background has to be blended. Null when it cannot be opened
 * safely.
 */
export async function readLogo(bytes: Buffer): Promise<Buffer | null> {
  try {
    const image = open(bytes);
    if (!image) return null;
    const drawn = await image.autoOrient().png().toBuffer();
    const { isOpaque, channels } = await sharp(drawn).stats();
    if (!isOpaque && channels.at(-1)?.max === 0) return null;
    const trimmed = await sharp(drawn)
      .trim({ background: isOpaque ? WHITE : CLEAR })
      .toBuffer();
    const sized = sharp(trimmed).resize({
      ...{ width: MAX_SIDE, height: MAX_SIDE },
      ...{ fit: "inside", withoutEnlargement: true },
    });
    return await (isOpaque ? sized.jpeg({ quality: 95 }) : sized.png()).toBuffer();
  } catch {
    return null;
  }
}
