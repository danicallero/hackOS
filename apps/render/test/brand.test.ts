import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkLibrary, intrinsicSize } from "../src/brand/check.js";
import { HACKUDC_2027, LOGO_COLORS } from "../src/brand/hackudc-2027.js";
import { type BrandLibrary, BrandStage, findWorkspaceRoot } from "../src/brand/library.js";
import { brandSheetTemplate } from "../src/templates/brand-sheet.js";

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
    expect(await checkLibrary(HACKUDC_2027, { repo, brandDir: null })).toEqual([]);
  });

  it("offers the three official layouts in the five official colors", () => {
    const keys = ["horizontal", "compact", "vertical"].flatMap((layout) =>
      LOGO_COLORS.map((color) => `${layout}-${color}`),
    );
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(HACKUDC_2027.logos).sort(byName)).toEqual(keys.sort(byName));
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
    expect(await checkLibrary(library, { repo, brandDir: null })).toEqual([
      "repo:apps/web/public/icons/brand-mark.svg is 431.4x378, the library says 100x378",
    ]);
  });
});

describe("BrandStage", () => {
  let brandDir: string;
  let projectDir: string;

  beforeEach(async () => {
    brandDir = await mkdtemp(join(tmpdir(), "hackos-brand-"));
    projectDir = await mkdtemp(join(tmpdir(), "hackos-project-"));
    await mkdir(join(brandDir, "characters"));
    await writeFile(join(brandDir, "characters", "emilia.png"), pngHeader(559, 1331));
  });
  afterEach(async () => {
    await rm(brandDir, { recursive: true, force: true });
    await rm(projectDir, { recursive: true, force: true });
  });

  it("copies each file used once into the composition and hashes it", async () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, brandDir });
    const first = stage.use(HACKUDC_2027.characters.emilia!);
    const again = stage.use(HACKUDC_2027.characters.emilia!);
    expect(first).toEqual({ src: "assets/0-emilia.png", width: 559, height: 1331 });
    expect(again.src).toBe(first.src);

    const used = await stage.copyTo(projectDir);
    const copy = await readFile(join(projectDir, first.src));
    expect(used).toEqual([
      {
        source: "brand-dir:characters/emilia.png",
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

  it("asks for the brand folder when a template uses art kept out of git", () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, brandDir: null });
    expect(() => stage.use(HACKUDC_2027.characters.emilia!)).toThrow("HACKOS_BRAND_DIR");
  });

  it("names the file that is missing from the brand folder", async () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, brandDir });
    stage.use(HACKUDC_2027.characters.crab!);
    await expect(stage.copyTo(projectDir)).rejects.toThrow(
      "Brand file missing: brand-dir:characters/crab.png",
    );
  });

  it("declares the edition's typefaces from files inside the composition", () => {
    const stage = new BrandStage(HACKUDC_2027, { repo, brandDir });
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
    const stage = new BrandStage(HACKUDC_2027, { repo, brandDir: "/brand" });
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
