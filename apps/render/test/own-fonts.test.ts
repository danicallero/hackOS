import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { create, type Font } from "@pdf-lib/fontkit";
import { beforeAll, describe, expect, it } from "vitest";
import { type MeasuredFont, measuredWith, textWidth } from "../src/blocks/text-fit.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { BrandStage, findWorkspaceRoot, resolveSource } from "../src/brand/library.js";
import { readOwnFonts } from "../src/brand/own-fonts.js";
import { composePiece } from "../src/render.js";
import { brandSheetTemplate } from "../src/templates/brand-sheet.js";
import { writeStandInArt } from "./stand-in-art.js";

const repo = findWorkspaceRoot(import.meta.dirname);
const ARIMO = join(repo, "apps/api/assets/fonts/Arimo_700Bold.ttf");
const ARIMO_REGULAR = join(repo, "apps/api/assets/fonts/Arimo_400Regular.ttf");
const MONO = join(repo, "apps/mobile/assets/fonts/SpaceMono-Regular.ttf");

const stageWith = (files: Record<string, string>) => new BrandStage(HACKUDC_2027, { repo, files });
const facesOf = (stage: BrandStage) =>
  stage
    .fontFaces(["display", "text", "heavy"])
    .split("\n")
    .map((face) => ({
      weight: Number(/font-weight: (\d+)/.exec(face)?.[1]),
      file: /assets\/\d+-([^"]+)/.exec(face)?.[1],
      isMoved: face.includes("ascent-override"),
    }));

const open = async (path: string): Promise<Font> => create(await readFile(path));
/** What a font really takes for a text, without kerning. */
const drawnWidth = (font: Font, text: string) =>
  [...text].reduce(
    (sum, char) => sum + font.glyphForCodePoint(char.codePointAt(0) as number).advanceWidth,
    0,
  ) / font.unitsPerEm;

describe("the typefaces of an edition (#2138)", () => {
  it("draws with the ones of hackOS when it has none", async () => {
    const faces = facesOf(stageWith({}));
    expect(faces.map(({ weight }) => weight)).toEqual([400, 700, 400, 600, 700, 800, 900]);
    expect(faces.some(({ file, isMoved }) => isMoved || !file?.endsWith(".woff2"))).toBe(false);
    expect(await readOwnFonts({})).toEqual({ hashes: {}, advances: {} });
  });

  it("uses its title font alone, and the nearest text font for each weight", () => {
    const own = stageWith({ "fonts.title": ARIMO, "fonts.textBold": MONO });
    expect(facesOf(own)).toEqual([
      ...[400, 700].map((weight) => ({ weight, file: "title-font.ttf", isMoved: true })),
      ...[400, 600, 700, 800, 900].map((weight) => ({
        ...{ weight, file: "text-bold.ttf", isMoved: true },
      })),
    ]);
    expect(own.sources()).toEqual(["brand:fonts.title", "brand:fonts.textBold"]);
    expect(
      facesOf(stageWith({ "fonts.title": ARIMO })).filter(({ isMoved }) => isMoved),
    ).toHaveLength(2);
  });

  it("measures the texts with them, and with the ones of hackOS again afterwards", async () => {
    const { advances } = await readOwnFonts({ "fonts.title": ARIMO, "fonts.textBold": MONO });
    const [arimo, mono] = [await open(ARIMO), await open(MONO)];
    const text = "Registration 2027";
    const before = textWidth("arvoBold", text);
    measuredWith(advances, () => {
      expect(textWidth("arvoBold", text)).toBeCloseTo(drawnWidth(arimo, text), 5);
      for (const font of ["interRegular", "interBlack"] as MeasuredFont[]) {
        expect(textWidth(font, text)).toBeCloseTo(drawnWidth(mono, text), 5);
      }
    });
    expect(() =>
      measuredWith(advances, () => {
        throw new Error("a template failed");
      }),
    ).toThrow("a template failed");
    expect(textWidth("arvoBold", text)).toBe(before);
  });

  it("measures an accented letter or an opening mark that is wider than the plain one", async () => {
    const { advances } = await readOwnFonts({ "fonts.title": ARIMO_REGULAR });
    const arimo = await open(ARIMO_REGULAR);
    const text = "¿Física aquí? ¡Sí!";
    const plain = "oFisica aqui? !Si!";
    expect(drawnWidth(arimo, text)).toBeGreaterThan(drawnWidth(arimo, plain));
    measuredWith(advances, () => {
      expect(textWidth("arvoBold", text)).toBeCloseTo(drawnWidth(arimo, text), 5);
      expect(textWidth("arvoBold", text.normalize("NFD"))).toBe(textWidth("arvoBold", text));
      expect(textWidth("arvoBold", "字")).toBe(1);
    });
  });

  it("puts them on the lines of the fonts they replace", async () => {
    for (const { files, ascent, descent } of Object.values(HACKUDC_2027.fonts)) {
      for (const { source } of files) {
        const font = await open(resolveSource(source, { repo, files: {} }) as string);
        expect(font.ascent / font.unitsPerEm).toBe(ascent);
        expect(-font.descent / font.unitsPerEm).toBe(descent);
      }
    }
  });

  it("names them in the brand sheet", () => {
    const sheet = (files: Record<string, string>) =>
      brandSheetTemplate.compose({
        ...{ formatId: "screen", format: CAMPAIGN_FORMATS.screen, locale: "es" },
        ...{ fields: {}, images: {}, brand: stageWith(files) },
      });
    expect(sheet({})).toContain("Arvo 700 · Inter 400");
    expect(sheet({ "fonts.title": ARIMO })).toContain("title-font 700 · Inter 400");
  });
});

describe("a piece with the typefaces of its edition (#2138)", () => {
  let files: Record<string, string>;
  let folder: string;
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "own-fonts-"));
    files = await writeStandInArt(folder);
    return () => rm(folder, { recursive: true });
  });
  const compose = (own: Record<string, string>) =>
    composePiece(
      {
        ...{ template: "notice", format: "square", locale: "es", output: "png" },
        fields: { headline: "Cambio de aula en Informática", level: "info" },
      },
      { brand: HACKUDC_2027, brandRoots: { repo, files: { ...files, ...own } } },
    );
  const headlineSize = (html: string) =>
    Number(/id="headline"[^>]*font-size: ?([\d.]+)px/.exec(html)?.[1]);

  it("fits its texts again and says which fonts it had", async () => {
    const [plain, own] = [await compose({}), await compose({ "fonts.title": MONO })];
    expect(plain.fonts).toEqual({});
    expect(plain.html).not.toContain("font-kerning: none !important");
    expect(own.fonts).toEqual({ "fonts.title": expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(own.html).toContain("* { font-kerning: none !important; }");
    // The capitals of Space Mono are narrower than those of Arvo.
    expect(headlineSize(own.html)).toBeGreaterThan(headlineSize(plain.html));
  });

  it("says which file is not a font", async () => {
    const path = join(folder, "text-bold.ttf");
    await writeFile(path, "not a font");
    await expect(compose({ "fonts.textBold": path })).rejects.toThrow(
      "Cannot read the font of fonts.textBold",
    );
  });
});
