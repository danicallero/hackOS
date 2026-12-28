import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { brandPlaceOfFile } from "@hackos/shared/brand";

/**
 * #2138: the files of a brand folder by slot, matched by name as the Brand tab does when many are
 * uploaded. It is what the commands and the lab draw with, since they have no edition.
 */
export async function readBrandFolder(folder: string): Promise<Record<string, string>> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => {
    throw new Error(`Cannot read the brand folder ${folder}`);
  });
  const files: Record<string, string> = {};
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(png|svg|ttf|otf)$/i.test(entry.name)) continue;
    const slot = brandPlaceOfFile(entry.name)?.key;
    if (!slot) continue;
    const path = join(entry.parentPath, entry.name);
    if (files[slot]) throw new Error(`${files[slot]} and ${path} are both for ${slot}`);
    files[slot] = path;
  }
  return files;
}
