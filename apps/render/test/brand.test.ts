import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND_SLOTS } from "@hackos/shared/brand";
import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkBrandFiles, checkLibrary, intrinsicSize } from "../src/brand/check.js";
import { readBrandFolder } from "../src/brand/folder.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import {
  type BrandAsset,
  type BrandLibrary,
  BrandStage,
  findWorkspaceRoot,
} from "../src/brand/library.js";
import { brandSheetTemplate } from "../src/templates/brand-sheet.js";
import { standInFiles, writeStandInArt } from "./stand-in-art.js";

const repo = findWorkspaceRoot(process.cwd());

function pngHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

// #1420: the HackUDC 2027 library and how its files reach a composition.
describe("HACKUDC_2027", () => {
  it("names repo files and fonts that exist at the size it declares", async () => {
    expect(await checkLibrary(HACKUDC_2027, repo)).toEqual([]);
  });

  it("draws every slot an edition can fill", () => {
    const { logos, characters, illustrations, partners, sequences } = HACKUDC_2027;
    const slots = [logos, characters, illustrations, partners, sequences]
      .flatMap((group) => Object.values(group).flat() as BrandAsset[])
      .flatMap(({ source }) => (source.from === "brand" ? [source.slot] : []));
    expect(slots.sort()).toEqual(BRAND_SLOTS.map(({ key }) => key).sort());
  });

  it("keeps HackUDC art outside the repo except what it already ships", () => {
    const repoPaths = [
      HACKUDC_2027.mark,
      ...Object.values(HACKUDC_2027.characters),
      ...Object.values(HACKUDC_2027.illustrations),
      ...Object.values(HACKUDC_2027.logos),
    ]
      .map(({ source }) => source)
      .filter((source) => source.from === "repo")
      .map((source) => source.path);
    for (const path of repoPaths) expect(path).toMatch(/^apps\/(?:web\/public|render\/art)\//);
  });
});

describe("checkLibrary", () => {
  it("reports a file whose size differs from the library", async () => {
    const library: BrandLibrary = {
      ...HACKUDC_2027,
      mark: { ...HACKUDC_2027.mark, width: 100 },
    };
    expect(await checkLibrary(library, repo)).toEqual([
      "repo:apps/web/public/icons/brand-mark.svg is 431.4x378, the library says 100x378",
    ]);
  });
});

describe("a brand folder", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "hackos-folder-"));
    await writeStandInArt(folder);
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it("fills each slot with the file named after it and leaves the rest", async () => {
    await writeFile(join(folder, "registration-qr.svg"), "<svg/>");
    await writeFile(join(folder, "logos", "notes.txt"), "horizontal-navy");
    const files = await readBrandFolder(folder);
    expect(files).toEqual(standInFiles(folder));
    expect(await checkBrandFiles(files)).toEqual([]);
  });

  it("says which slots have nothing, or something that does not fit", async () => {
    await rm(join(folder, "partners", "mlh.svg"));
    await writeFile(join(folder, "characters", "crab.png"), pngHeader(100, 100));
    expect(await checkBrandFiles(await readBrandFolder(folder))).toEqual([
      "characters.crab is 100x100, its slot is 1145x554",
      "missing partners.mlh (a file named mlh)",
    ]);
  });

  it("does not choose between two files for one slot, nor take a folder that is not there", async () => {
    await writeFile(join(folder, "crab-2027.png"), pngHeader(1145, 554));
    await expect(readBrandFolder(folder)).rejects.toThrow("both for characters.crab");
    await expect(readBrandFolder(join(folder, "none"))).rejects.toThrow("Cannot read");
  });
});

describe("BrandStage", () => {
  let folder: string;
  let files: Record<string, string>;
  let projectDir: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "hackos-brand-"));
    projectDir = await mkdtemp(join(tmpdir(), "hackos-project-"));
    files = { "characters.emilia": join(folder, "whatever it was called.png") };
    await writeFile(files["characters.emilia"] as string, pngHeader(559, 1331));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
    await rm(projectDir, { recursive: true, force: true });
  });

  it("copies each file used once into the composition and hashes it", async () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, files });
    const first = stage.use(HACKUDC_2027.characters.emilia!);
    const again = stage.use(HACKUDC_2027.characters.emilia!);
    expect(first).toEqual({ src: "assets/0-emilia.png", width: 559, height: 1331 });
    expect(again.src).toBe(first.src);

    const used = await stage.copyTo(projectDir);
    const copy = await readFile(join(projectDir, first.src));
    expect(used).toEqual([
      {
        source: "brand:characters.emilia",
        sha256: createHash("sha256").update(copy).digest("hex"),
      },
    ]);
    expect(await intrinsicSize(join(projectDir, first.src))).toEqual({
      width: 559,
      height: 1331,
    });
  });

  it("keeps the drawings of a sequence at one size", () => {
    const { emiliaBeacon } = HACKUDC_2027.sequences;
    expect(emiliaBeacon).toHaveLength(9);
    for (const { width, height } of emiliaBeacon!) expect([width, height]).toEqual([560, 760]);
  });

  it("names every slot the edition has no file in", () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, files });
    const { crab, emilia, shrimp } = HACKUDC_2027.characters;
    for (const asset of [crab, emilia, shrimp, crab]) stage.use(asset!);
    expect(stage.missingSlots()).toEqual(["characters.crab", "characters.shrimp"]);
  });

  it("does not start without a file that has gone", async () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, files });
    stage.use(HACKUDC_2027.characters.emilia!);
    await rm(files["characters.emilia"] as string);
    await expect(stage.copyTo(projectDir)).rejects.toThrow(
      "Brand file missing: brand:characters.emilia",
    );
  });

  it("declares the edition's typefaces from files inside the composition", () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, files });
    const css = stage.fontFaces();
    expect(css).toContain('font-family: "Arvo"; font-weight: 700; src: url("assets/');
    expect(css).toContain('font-family: "Inter"; font-weight: 400; src: url("assets/');
    expect(css).not.toContain(repo);
    expect(css).not.toContain("font-weight: 900");
    expect(stage.fontFaces(["heavy"])).toContain('font-family: "Inter"; font-weight: 900;');
  });
});

describe("brandSheetTemplate", () => {
  it("links every logo, character and illustration from the composition folder", () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, files: standInFiles("/brand") });
    const html = brandSheetTemplate.compose({
      formatId: "screen",
      format: CAMPAIGN_FORMATS.screen,
      locale: "en",
      fields: {},
      images: {},
      brand: stage,
    });
    const images = html.match(/<img src="assets\/[^"]+"/g) ?? [];
    const { logos, characters, illustrations, sequences } = HACKUDC_2027;
    expect(images).toHaveLength(
      1 +
        Object.keys(logos).length +
        Object.keys(characters).length +
        Object.keys(illustrations).length +
        Object.keys(sequences).length,
    );
    expect(html).not.toContain("/brand/");
  });
});
