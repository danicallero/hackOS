import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";

/** A brand folder with every file the library names, none of them the real art. */
export async function writeStandInArt(folder: string) {
  const { logos, characters, illustrations, partners } = HACKUDC_2027;
  for (const { source } of [logos, characters, illustrations, partners].flatMap(Object.values)) {
    if (source.from !== "brand-dir") continue;
    await mkdir(dirname(join(folder, source.path)), { recursive: true });
    await writeFile(join(folder, source.path), "art");
  }
}
