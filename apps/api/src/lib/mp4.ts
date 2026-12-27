/**
 * Reads what a campaign needs to know about an MP4 while it streams past, without keeping it:
 * only the `moov` box, which describes the tracks, is held in memory (#1420).
 */

const MAX_MOOV_BYTES = 8 * 1024 * 1024;
const QUICKTIME = "qt  ";
const MP4_BRANDS = new Set(["mp41", "mp42", "avc1", "isom", "iso2", "iso4", "iso5", "iso6"]);

export interface Mp4Info {
  width: number;
  height: number;
  durationMs: number;
}

const typeAt = (bytes: Buffer, offset: number) => bytes.toString("latin1", offset, offset + 4);

/** Other formats share the container: QuickTime, HEIC and AVIF are not MP4. */
export function isMp4(head: Buffer): boolean {
  if (head.length < 16 || typeAt(head, 4) !== "ftyp") return false;
  if (typeAt(head, 8) === QUICKTIME) return false;
  const end = Math.min(head.readUInt32BE(0), head.length);
  const brands = [typeAt(head, 8)];
  for (let offset = 16; offset + 4 <= end; offset += 4) brands.push(typeAt(head, offset));
  return brands.some((brand) => MP4_BRANDS.has(brand));
}

interface BoxHeader {
  type: string;
  headerBytes: number;
  /** Infinity when the box runs to the end of the file. */
  bodyBytes: number;
}

/** Null until `bytes` holds the whole header. */
function readHeader(bytes: Buffer): BoxHeader | null {
  if (bytes.length < 8) return null;
  const type = typeAt(bytes, 4);
  const size = bytes.readUInt32BE(0);
  if (size === 0) return { type, headerBytes: 8, bodyBytes: Number.POSITIVE_INFINITY };
  if (size !== 1) return { type, headerBytes: 8, bodyBytes: size - 8 };
  if (bytes.length < 16) return null;
  return { type, headerBytes: 16, bodyBytes: Number(bytes.readBigUInt64BE(8)) - 16 };
}

function boxesIn(bytes: Buffer): { type: string; body: Buffer }[] {
  const boxes: { type: string; body: Buffer }[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const header = readHeader(bytes.subarray(offset));
    if (!header || header.bodyBytes < 0) break;
    const start = offset + header.headerBytes;
    const end = Math.min(start + header.bodyBytes, bytes.length);
    boxes.push({ type: header.type, body: bytes.subarray(start, end) });
    offset = end;
  }
  return boxes;
}

const childOf = (bytes: Buffer, type: string) =>
  boxesIn(bytes).find((box) => box.type === type)?.body ?? Buffer.alloc(0);

/** Version 1 of these boxes stores its dates and duration in 8 bytes instead of 4. */
const isLong = (body: Buffer) => body.readUInt8(0) === 1;

function durationOf(mvhd: Buffer): number {
  const [scale, duration] = isLong(mvhd)
    ? [mvhd.readUInt32BE(20), Number(mvhd.readBigUInt64BE(24))]
    : [mvhd.readUInt32BE(12), mvhd.readUInt32BE(16)];
  return Math.round((duration * 1000) / scale);
}

function displayedSize(tkhd: Buffer): { width: number; height: number } {
  const matrix = isLong(tkhd) ? 52 : 40;
  const width = tkhd.readUInt32BE(matrix + 36) >>> 16;
  const height = tkhd.readUInt32BE(matrix + 40) >>> 16;
  // Phones store portrait video sideways, with a quarter turn in the matrix.
  const isTurned = tkhd.readInt32BE(matrix) === 0 && tkhd.readInt32BE(matrix + 16) === 0;
  return isTurned ? { width: height, height: width } : { width, height };
}

function describe(moov: Buffer): Mp4Info | null {
  const video = boxesIn(moov).find(
    ({ type, body }) =>
      type === "trak" && typeAt(childOf(childOf(body, "mdia"), "hdlr"), 8) === "vide",
  );
  if (!video) return null;
  const durationMs = durationOf(childOf(moov, "mvhd"));
  const { width, height } = displayedSize(childOf(video.body, "tkhd"));
  const isPlayable = durationMs > 0 && durationMs < 2 ** 31 && width > 0 && height > 0;
  return isPlayable ? { width, height, durationMs } : null;
}

/** H54: how phones and cameras write where a video was taken. */
const PLACE_MARKS = ["\u00a9xyz", "loci", "com.apple.quicktime.location"];

export class Mp4Reader {
  private header = Buffer.alloc(0);
  private remaining = 0;
  private moov: Buffer[] = [];
  private isInMoov = false;
  private isBroken = false;

  push(chunk: Buffer): void {
    let rest = chunk;
    while (rest.length > 0 && !this.isBroken) {
      rest = this.remaining > 0 ? this.readBody(rest) : this.readBoxStart(rest);
    }
  }

  /** Null when the file is cut short or has no video track with a size and a duration. */
  finish(): Mp4Info | null {
    const isComplete = this.remaining === 0 || this.remaining === Number.POSITIVE_INFINITY;
    if (this.isBroken || this.header.length > 0 || !isComplete) return null;
    try {
      return describe(Buffer.concat(this.moov));
    } catch (err) {
      // Buffer's answer to a box shorter than the fields it must hold.
      if (err instanceof RangeError) return null;
      throw err;
    }
  }

  namesAPlace(): boolean {
    const moov = Buffer.concat(this.moov);
    return PLACE_MARKS.some((mark) => moov.includes(mark, 0, "latin1"));
  }

  private readBody(bytes: Buffer): Buffer {
    const body = bytes.subarray(0, Math.min(this.remaining, bytes.length));
    if (this.isInMoov) this.moov.push(body);
    this.remaining -= body.length;
    return bytes.subarray(body.length);
  }

  private readBoxStart(bytes: Buffer): Buffer {
    const known = this.header.length;
    this.header = Buffer.concat([this.header, bytes.subarray(0, 16 - known)]);
    const header = readHeader(this.header);
    if (!header) return bytes.subarray(this.header.length - known);
    this.header = Buffer.alloc(0);
    this.remaining = header.bodyBytes;
    this.isInMoov = header.type === "moov";
    const isMoovRefused =
      this.isInMoov && (this.moov.length > 0 || header.bodyBytes > MAX_MOOV_BYTES);
    this.isBroken = header.bodyBytes < 0 || isMoovRefused;
    return bytes.subarray(header.headerBytes - known);
  }
}
