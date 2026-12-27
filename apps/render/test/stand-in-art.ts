import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";

/** A brand folder with every file the library names, none of them the real art. */
export async function writeStandInArt(folder: string) {
  const { logos, characters, illustrations, sequences, partners } = HACKUDC_2027;
  const drawings = Object.values(sequences).flat();
  const assets = [logos, characters, illustrations, partners].flatMap(Object.values);
  for (const { source } of [...assets, ...drawings]) {
    if (source.from !== "brand-dir") continue;
    await mkdir(dirname(join(folder, source.path)), { recursive: true });
    await writeFile(join(folder, source.path), "art");
  }
}
