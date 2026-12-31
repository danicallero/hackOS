import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { config } from "../../src/config.js";
import { deploymentBrand } from "../../src/modules/brand/deployment.js";

const HACKUDC = config.BRAND_DIR;
const made: string[] = [];

/** Takes the brand of HackUDC back after a test that changed it. */
export async function restoreBrand(): Promise<void> {
  config.BRAND_DIR = HACKUDC;
  for (const folder of made.splice(0)) await rm(folder, { recursive: true, force: true });
}

/** The brand as it is now with one change, as another deployment would have it. */
export async function changeBrand(change: (folder: string) => Promise<unknown>): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "hackos-brand-"));
  made.push(folder);
  await cp(config.BRAND_DIR, folder, { recursive: true });
  await change(folder);
  config.BRAND_DIR = folder;
}

const fileOf = async (slot: string) => (await deploymentBrand()).files.get(slot);

/** What the brand has in a slot, as it reaches the render worker. */
export async function drawingOf(slot: string): Promise<Buffer> {
  const file = await fileOf(slot);
  if (!file) throw new Error(`The brand has no ${slot}`);
  return file.bytes;
}

/** What a piece without images asks the render worker to draw with. */
export async function brandOf(...[template, piece]: Parameters<typeof campaignBrandSlots>) {
  const drawings = campaignBrandSlots(template, piece).map(
    async (slot) => [slot, (await drawingOf(slot)).toString("base64")] as const,
  );
  return Object.fromEntries(await Promise.all(drawings));
}

export const writeInBrand = (path: string, contents: string | Buffer) =>
  changeBrand((folder) => writeFile(join(folder, path), contents));

export const emptySlot = (path: string) => changeBrand((folder) => rm(join(folder, path)));

export const chooseColors = (colors: Record<string, string>) =>
  writeInBrand("brand.json", JSON.stringify({ colors }));
