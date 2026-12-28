import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import { shadesCss } from "../src/brand/shades.js";
import { composePiece } from "../src/render.js";
import { writeStandInArt } from "./stand-in-art.js";

/** The gold of a medal is the color of a metal, whatever the edition's yellow is. */
const MEDAL_GOLD = ["#f7d06a", "#dba53a"];

const shadeIn = (css: string, name: string) => css.match(`--brand-${name}: ([^;]+);`)?.[1];

describe("the shades of the edition's colors (#2138)", () => {
  it("keeps the published ones until the edition chooses a color", () => {
    const css = shadesCss({});
    expect(["ink", "skyTop", "redFold"].map((name) => shadeIn(css, name))).toEqual([
      ...["#141244", "#d9edfb", "#7d1600"],
    ]);
  });

  it("makes the shades of a color of its own and leaves the others", () => {
    const css = shadesCss({ sky: "#80c0a0" });
    expect(
      ["sky", "skyPlain", "skyTop", "seaBack", "ink"].map((name) => shadeIn(css, name)),
    ).toEqual(["#80c0a0", "#80c0a0", "#c7e3d5", "#73ad90", "#141244"]);
  });

  it("gives them to the page of a piece", async () => {
    const dir = await mkdtemp(join(tmpdir(), "shades-"));
    try {
      const { html } = await composePiece(
        {
          ...{ template: "notice", format: "square", locale: "gl", output: "png" },
          fields: { headline: "Cambio de aula", level: "urgent" },
        },
        {
          ...{ brand: HACKUDC_2027, colors: { accent: "#5b2a86" } },
          brandRoots: { repo: findWorkspaceRoot(process.cwd()), files: await writeStandInArt(dir) },
        },
      );
      expect(html).toContain("--brand-red: #5b2a86;");
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("is where every template takes them from", async () => {
    const values = [...shadesCss({}).matchAll(/#[0-9a-f]{6}/g)].map(([value]) => value);
    const channels = (hex: string) =>
      [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
    for (const folder of ["src/templates", "src/blocks"]) {
      for (const file of await readdir(folder)) {
        const source = await readFile(join(folder, file), "utf8");
        const written = values.filter(
          (value) =>
            source.includes(value) || source.match(new RegExp(channels(value).join("[, ]+"))),
        );
        expect(written, file).toEqual(file === "winners.ts" ? MEDAL_GOLD : []);
      }
    }
  });
});
