import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import type { BrandAsset } from "../src/brand/library.js";

/** A brand folder with every file the library names, at its size and none of them the real art. */
export async function writeStandInArt(folder: string) {
  const { logos, characters, illustrations, sequences, partners } = HACKUDC_2027;
  const drawings = Object.values(sequences).flat();
  const assets = [logos, characters, illustrations, partners].flatMap(Object.values);
  for (const asset of [...assets, ...drawings] as BrandAsset[]) {
    const { source } = asset;
    if (source.from !== "brand-dir") continue;
    await mkdir(dirname(join(folder, source.path)), { recursive: true });
    await writeFile(join(folder, source.path), blank(source.path, asset));
  }
}

function blank(path: string, { width, height }: BrandAsset): string | Buffer {
  if (path.endsWith(".svg")) return `<svg viewBox="0 0 ${width} ${height}"></svg>`;
  const header = Buffer.alloc(24);
  header.write("\x89PNG\r\n\x1a\n", "latin1");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}
