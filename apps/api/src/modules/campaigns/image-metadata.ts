import sharp from "sharp";

const RE_ENCODED_QUALITY = 90;
/** Decoding is only for the images that carry metadata; 48-megapixel phone photos fit. */
const MAX_PIXELS = 50_000_000;

/** Starts a comment in a JPEG. `sharp` cannot tell that there is one. */
const JPEG_COMMENT = Buffer.from([0xff, 0xfe]);

export interface CleanImage {
  bytes: Buffer;
  /** As it is seen. */
  width: number;
  height: number;
}

/**
 * H54, #1420: an image without what its camera or editor wrote in it (EXIF with the place, XMP,
 * IPTC, comments). One without any comes back byte for byte. The turn of a photo is in its EXIF,
 * so the pixels are turned first; the color profile stays. Throws when it cannot be read.
 */
export async function withoutMetadata(bytes: Buffer): Promise<CleanImage> {
  const { autoOrient, exif, xmp, iptc, tifftagPhotoshop, comments, format, pages } =
    await sharp(bytes).metadata();
  // Anywhere, as there can be one between scans: at worst an image without any is encoded again.
  const hasComment = comments?.length || (format === "jpeg" && bytes.includes(JPEG_COMMENT));
  if (!exif && !xmp && !iptc && !tifftagPhotoshop && !hasComment) {
    return { bytes, ...autoOrient };
  }
  const image = sharp(bytes, { limitInputPixels: MAX_PIXELS, animated: (pages ?? 1) > 1 })
    .autoOrient()
    .keepIccProfile();
  const cleaned =
    format === "png" ? image.png() : image.toFormat(format, { quality: RE_ENCODED_QUALITY });
  return { bytes: await cleaned.toBuffer(), ...autoOrient };
}
