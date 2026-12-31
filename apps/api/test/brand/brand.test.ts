import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND_FILE_MAX_MB, BRAND_SLOTS } from "@hackos/shared/brand";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { deploymentBrand } from "../../src/modules/brand/deployment.js";
import { png } from "../campaigns/files.js";

const HACKUDC = config.BRAND_DIR;
const NAVY = "logos/hackudc-2027-horizontal-navy.svg";
const EMILIA = "characters/emilia.png";
const svg = (body = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2004.75 306.68">${body}</svg>`;

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "hackos-brand-"));
  config.BRAND_DIR = folder;
});
afterEach(async () => {
  config.BRAND_DIR = HACKUDC;
  await rm(folder, { recursive: true, force: true });
});

/** A folder with only these files, and why it cannot be used. */
async function problemsOf(files: Record<string, string | Buffer>): Promise<string> {
  for (const [name, contents] of Object.entries(files)) {
    await writeFile(join(folder, name), contents);
  }
  return deploymentBrand().then(
    () => "",
    (error: Error) => error.message,
  );
}

describe("the brand of the deployment (#2138)", () => {
  it("is the one of HackUDC with every slot filled, unless it chooses another", async () => {
    config.BRAND_DIR = HACKUDC;
    const { files, colors } = await deploymentBrand();
    expect([...files.keys()].sort()).toEqual(BRAND_SLOTS.map(({ key }) => key).sort());
    expect(colors).toEqual({});
  });

  it("takes another folder, with its colors and only what it has", async () => {
    await cp(join(HACKUDC, NAVY), join(folder, "our-horizontal-navy.svg"));
    await cp("assets/fonts/Arimo_700Bold.ttf", join(folder, "title-font.ttf"));
    await writeFile(join(folder, "brand.json"), '{"colors":{"sky":"#bfe3d0"}}');
    await writeFile(join(folder, "LICENSE.txt"), "Ours");
    const { files, colors } = await deploymentBrand();
    expect([...files.keys()].sort()).toEqual(["fonts.title", "logos.horizontal-navy"]);
    expect(files.get("fonts.title")?.mimeType).toBe("font/ttf");
    expect(colors).toEqual({ sky: "#bfe3d0" });
  });

  it("leaves out what an editor wrote in a PNG and what an SVG could run", async () => {
    const signed = await sharp(await png(559, 1331))
      .withExif({ IFD0: { Artist: "Somebody" } })
      .png()
      .toBuffer();
    expect(
      await problemsOf({
        "emilia.png": signed,
        "horizontal-navy.svg": svg('<script>1</script><path d="M0 0h9v9z"/>'),
      }),
    ).toBe("");
    const { files } = await deploymentBrand();
    const emilia = files.get("characters.emilia")?.bytes;
    expect((await sharp(emilia).metadata()).exif).toBeUndefined();
    const logo = files.get("logos.horizontal-navy")?.bytes.toString();
    expect(logo).toContain("<path");
    expect(logo).not.toContain("script");
  });

  it("says every problem of the folder at once", async () => {
    const message = await problemsOf({
      "emilia.png": await png(1331, 1331),
      "crab.png": "hello",
      "shrimp.png": await sharp(await png(642, 359))
        .jpeg()
        .toBuffer(),
      "horizontal-navy.svg": svg("<style>@import '//example.com';</style>"),
      "horizontal-cream.svg": Buffer.alloc(BRAND_FILE_MAX_MB * 1024 * 1024 + 1),
      "title-font.ttf": "hello",
      "brand.json": '{"colors":{"dark":"#ffffff"}}',
    });
    for (const problem of [
      "emilia.png: is 1331x1331, and its slot is 559x1331",
      "crab.png: is not a readable PNG or SVG",
      "shrimp.png: is not a readable PNG or SVG",
      "horizontal-navy.svg: loads something from outside it, or could",
      `horizontal-cream.svg: is over ${BRAND_FILE_MAX_MB} MB`,
      "title-font.ttf: is not a readable TTF or OTF of one weight",
      "brand.json: dark must be darker than light, sky, highlight",
    ]) {
      expect(message).toContain(problem);
    }
  });

  it("refuses colors that leave a text hard to read, and a folder that is not there", async () => {
    expect(await problemsOf({ "brand.json": '{"colors":{"accent":"#ffffff"}}' })).toContain(
      "texts would be hard to read",
    );
    config.BRAND_DIR = join(folder, "none");
    await expect(deploymentBrand()).rejects.toThrow("ENOENT");
  });

  it("keeps the file of a slot as it is in the folder when there is nothing to clean", async () => {
    await cp(join(HACKUDC, EMILIA), join(folder, "emilia.png"));
    const { files } = await deploymentBrand();
    const original = await readFile(join(HACKUDC, EMILIA));
    expect(files.get("characters.emilia")?.bytes.equals(original)).toBe(true);
  });
});
