import { describe, expect, it } from "vitest";
import { isMp4, Mp4Reader } from "../../src/lib/mp4.js";
import { box, ftyp, moov, mp4 } from "./files.js";

function read(bytes: Buffer, step = bytes.length) {
  const reader = new Mp4Reader();
  for (let at = 0; at < bytes.length; at += step) reader.push(bytes.subarray(at, at + step));
  return reader.finish();
}

const VIDEO = { width: 640, height: 360, durationMs: 2500 };

describe("MP4 reader (#1420)", () => {
  it("reads the same whatever the size of the chunks", () => {
    for (const step of [1, 7, 64, 100_000]) expect(read(mp4(), step)).toEqual(VIDEO);
  });

  it("reads long boxes, a video at the end of the file and a last box without a size", () => {
    expect(read(mp4({ isLong: true }))).toEqual(VIDEO);
    const media = Buffer.alloc(300, 7);
    const long = Buffer.concat([
      Buffer.from([0, 0, 0, 1]),
      Buffer.from("mdat"),
      Buffer.from([0, 0, 0, 0, 0, 0, 1, 60]),
      media,
    ]);
    expect(read(Buffer.concat([ftyp(), long, moov()]), 5)).toEqual(VIDEO);
    const open = Buffer.concat([Buffer.alloc(4), Buffer.from("mdat"), media]);
    expect(read(Buffer.concat([ftyp(), moov(), open]))).toEqual(VIDEO);
  });

  it("gives a turned video the size it is seen with", () => {
    expect(read(mp4({ isTurned: true }))).toEqual({ ...VIDEO, width: 360, height: 640 });
  });

  it.each([
    ["is cut short", mp4().subarray(0, -1)],
    ["is cut inside a box header", Buffer.concat([mp4(), Buffer.from([0, 0, 0])])],
    ["has only sound", mp4({ handler: "soun" })],
    ["has no duration", mp4({ durationMs: 0 })],
    ["has no description", Buffer.concat([ftyp(), box("mdat", Buffer.alloc(50))])],
    ["has an empty description", Buffer.concat([ftyp(), box("moov")])],
    ["has a track with nothing in it", Buffer.concat([ftyp(), box("moov", box("trak"))])],
    ["has two descriptions", Buffer.concat([mp4(), moov()])],
    ["claims a huge description", Buffer.concat([ftyp(), Buffer.from("\x7f\0\0\0moov", "latin1")])],
    ["claims a box smaller than its header", Buffer.from("\0\0\0\x03free", "latin1")],
  ])("refuses a file that %s", (_case, bytes) => {
    expect(read(bytes)).toBeNull();
  });

  it("tells MP4 from the formats that share its container", () => {
    expect(isMp4(ftyp("isom"))).toBe(true);
    expect(isMp4(ftyp("XAVC", "XAVC", "mp42"))).toBe(true);
    expect(isMp4(ftyp("qt  ", "qt  "))).toBe(false);
    expect(isMp4(ftyp("heic", "mif1", "heic"))).toBe(false);
    expect(isMp4(ftyp("avif", "mif1", "miaf"))).toBe(false);
    expect(isMp4(Buffer.from("ftyp"))).toBe(false);
  });
});
