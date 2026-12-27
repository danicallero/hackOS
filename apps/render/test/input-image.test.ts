import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage } from "../src/brand/library.js";
import { imageHeader, inputImage } from "../src/input-image.js";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

/** A metadata segment first, as cameras write it, then the frame with the size. */
const jpeg = Buffer.from(
  "ffd8 ffe1 0006 45786966 ffff c2 0011 08 0438 0780 03 01 22 00 02 11 01 03 11 01".replace(
    / /g,
    "",
  ),
  "hex",
);

function webp(chunk: string, body: string): Buffer {
  return Buffer.concat([
    Buffer.from(`RIFF\0\0\0\0WEBP${chunk}\0\0\0\0`, "latin1"),
    Buffer.from(body, "hex"),
    Buffer.alloc(8),
  ]);
}

// #1420: images that come with the request, read by their bytes.
describe("input images", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "hackos-image-test-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("reads the size of PNG, JPEG and the three kinds of WebP", () => {
    expect(imageHeader(png(1600, 900))).toEqual({ type: "png", width: 1600, height: 900 });
    expect(imageHeader(jpeg)).toEqual({ type: "jpg", width: 1920, height: 1080 });
    const size = { type: "webp", width: 800, height: 600 };
    expect(imageHeader(webp("VP8X", "000000001f0300570200"))).toEqual(size);
    expect(imageHeader(webp("VP8L", "2f1fc39500"))).toEqual(size);
    expect(imageHeader(webp("VP8 ", "0000009d012a20035802"))).toEqual(size);
  });

  it.each([
    [1, 1920, 1080],
    [3, 1920, 1080],
    [6, 1080, 1920],
    [8, 1080, 1920],
  ])("reads a photo with EXIF orientation %i as it is seen", (orientation, width, height) => {
    for (const little of [true, false]) {
      const tiff = Buffer.alloc(26);
      tiff.write(little ? "II" : "MM", 0, "latin1");
      const short = (value: number, at: number) =>
        little ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at);
      const long = (value: number, at: number) =>
        little ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at);
      short(42, 2);
      long(8, 4);
      short(1, 8);
      short(0x0112, 10);
      short(3, 12);
      long(1, 14);
      short(orientation, 18);
      const exif = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
      const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2]);
      const photo = Buffer.concat([
        head,
        exif,
        jpeg.subarray(jpeg.indexOf(Buffer.from("ffc2", "hex"))),
      ]);
      expect(imageHeader(photo)).toEqual({ type: "jpg", width, height });
    }
  });

  it.each([
    ["an SVG", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")],
    ["an empty file", Buffer.alloc(0)],
    ["a cut JPEG", jpeg.subarray(0, 12)],
    ["a PNG with no size", png(0, 0)],
  ])("does not take %s", (_, bytes) => {
    expect(imageHeader(bytes)).toBeNull();
  });

  it("copies the image under its own name and reports no path", async () => {
    const path = join(dir, "IMG private.jpeg");
    await writeFile(path, png(10, 20));
    const stage = new BrandStage(HACKUDC_2027, { repo: dir, brandDir: null });
    const placed = stage.use(await inputImage("photo", path));
    expect(placed).toEqual({ src: "assets/0-photo.png", width: 10, height: 20 });
    const [used] = await stage.copyTo(join(dir, "composition"));
    expect(used?.source).toBe("input:photo");
    expect(await readdir(join(dir, "composition", "assets"))).toEqual(["0-photo.png"]);
  });

  it("names the image that is missing or of another type", async () => {
    await expect(inputImage("logo", join(dir, "none.png"))).rejects.toThrow("Image logo not found");
    await writeFile(join(dir, "logo.png"), "<svg/>");
    await expect(inputImage("logo", join(dir, "logo.png"))).rejects.toThrow("not a PNG, JPEG or");
  });
});
