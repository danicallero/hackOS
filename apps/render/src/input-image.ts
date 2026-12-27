import { open } from "node:fs/promises";
import type { BrandAsset } from "./brand/library.js";

/** The bytes a header can take before a JPEG states its size (its metadata comes first). */
const HEADER_BYTES = 1024 * 1024;

interface ImageHeader {
  type: "png" | "jpg" | "webp";
  width: number;
  height: number;
}

/**
 * #1420: an image that comes with the request (a group photo, a sponsor logo), read by its
 * bytes and not its extension, in the formats hackOS uploads take (PNG, JPEG and WebP). It
 * becomes an asset like the brand's, so the composition only links a copy in its folder.
 */
export async function inputImage(name: string, path: string): Promise<BrandAsset> {
  const header = imageHeader(await readStart(name, path));
  if (!header) throw new Error(`Image ${name} is not a PNG, JPEG or WebP file`);
  const { type, width, height } = header;
  return { source: { from: "input", name, path, type }, width, height };
}

async function readStart(name: string, path: string): Promise<Buffer> {
  const file = await open(path).catch(() => {
    throw new Error(`Image ${name} not found: ${path}`);
  });
  try {
    const buffer = Buffer.alloc(HEADER_BYTES);
    const { bytesRead } = await file.read(buffer, 0, HEADER_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

export function imageHeader(bytes: Buffer): ImageHeader | null {
  const header = pngHeader(bytes) ?? webpHeader(bytes) ?? jpegHeader(bytes);
  return header && header.width > 0 && header.height > 0 ? header : null;
}

function pngHeader(bytes: Buffer): ImageHeader | null {
  if (bytes.length < 24 || bytes.toString("latin1", 0, 8) !== "\x89PNG\r\n\x1a\n") return null;
  return { type: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function webpHeader(bytes: Buffer): ImageHeader | null {
  if (bytes.length < 30 || bytes.toString("latin1", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("latin1", 12, 16);
  if (chunk === "VP8X") {
    return {
      type: "webp",
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1,
    };
  }
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { type: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk !== "VP8 ") return null;
  return {
    type: "webp",
    width: bytes.readUInt16LE(26) & 0x3fff,
    height: bytes.readUInt16LE(28) & 0x3fff,
  };
}

/** The start-of-frame markers; C4, C8 and CC share their range and mean something else. */
const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

const ORIENTATION_TAG = 0x0112;

/** Cameras save a portrait on its side and say so in the EXIF block; Chrome draws it upright. */
function isOnItsSide(segment: Buffer): boolean {
  if (segment.toString("latin1", 0, 6) !== "Exif\0\0") return false;
  const tiff = segment.subarray(6);
  if (tiff.length < 8) return false;
  const little = tiff.toString("latin1", 0, 2) === "II";
  const short = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return false;
  const entries = short(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) return false;
    if (short(entry) === ORIENTATION_TAG) return short(entry + 8) >= 5 && short(entry + 8) <= 8;
  }
  return false;
}

function jpegHeader(bytes: Buffer): ImageHeader | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  let at = 2;
  let sideways = false;
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1] ?? 0;
    if (isFrame(marker)) {
      const [height, width] = [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7)];
      return sideways
        ? { type: "jpg", width: height, height: width }
        : { type: "jpg", width, height };
    }
    if (marker === 0xe1) {
      sideways ||= isOnItsSide(bytes.subarray(at + 4, at + 2 + bytes.readUInt16BE(at + 2)));
    }
    // 0xFF may pad a marker; every other segment states its length after it.
    at += marker === 0xff ? 1 : 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}
