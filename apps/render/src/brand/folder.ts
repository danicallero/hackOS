import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { brandFilesByPlace } from "@hackos/shared/brand";

/** #2138: the brand of HackUDC, which the API draws with unless its deployment has another. */
const DEFAULT_BRAND_FOLDER = "apps/api/assets/brand/hackudc-2027";

/** #2138: the files of a brand folder by slot: what the commands and the lab draw with. */
export async function readBrandFolder(folder: string): Promise<Record<string, string>> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => {
    throw new Error(`Cannot read the brand folder ${folder}`);
  });
  return brandFilesByPlace(
    entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name)),
  );
}

/** The folder as it was typed, or the one of HackUDC. */
export const brandFolderFrom = (repo: string, typed: string | undefined): string =>
  typed ? resolve(process.env.INIT_CWD ?? process.cwd(), typed) : join(repo, DEFAULT_BRAND_FOLDER);
